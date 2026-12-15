<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { StoredState } from "../../session/stored.svelte.ts";
import { deviceStore } from "../../session/stored.ts";
import { useApp } from "../../ui/app-context.ts";
import Backdrop from "../../ui/backdrop.svelte";
import { everyMinute } from "../../ui/every-minute.ts";
import { keepFocus } from "../../ui/keep-focus.ts";
import LinkTabs from "../../ui/link-tabs.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import Sheet from "../../ui/sheet.svelte";
import { statusHtml } from "../../ui/status/html.ts";
import "../../ui/status/status-html.css";
import { plainNameOf } from "../../ui/status/name.ts";
import { domainOf } from "../status/app-status.ts";
import { readState } from "../timeline/access.ts";
import { backdropOf, hiddenBackdrops } from "./backdrop.ts";
import {
    acctOf,
    loadProfile,
    phaseMessage,
    phaseOf,
    type Problem,
    shownIdOf,
    showsEarly,
} from "./profile.ts";
import ProfileBackground from "./profile-background.svelte";
import ProfileChips from "./profile-chips.svelte";
import ProfileCounts from "./profile-counts.svelte";
import ProfileFeed from "./profile-feed.svelte";
import ProfileFields from "./profile-fields.svelte";
import ProfileHeader from "./profile-header.svelte";
import ProfileMoved from "./profile-moved.svelte";
import ProfileNote from "./profile-note.svelte";
import ProfilePeople from "./profile-people.svelte";
import { movedTo, profileState } from "./profile-state.ts";
import { type ProfileTab, profileTabs } from "./sources.ts";
import { type FollowSide, SIDE_LABELS, sideHref, SIDES, TAB_LABELS, tabHref } from "./tabs.ts";

type Props = {
    /** The route's account, like `@alice` or `@bob@b.example`. */
    acct: string;
    /** The tab to show. */
    tab: ProfileTab;
    /** The follow list to show in place of the tab's statuses. */
    side?: FollowSide;
};

let { acct: param, tab, side }: Props = $props();

const app = useApp();

const hiddenBackgrounds = new StoredState(hiddenBackdrops(deviceStore()));

const wanted = $derived(acctOf(param));
const access = $derived(readState(app));
let loaded = $state.raw<{ acct: string; id: string }>();
let problem = $state.raw<Problem>();
let attempt = $state(0);
let now = $state(new Date());
let notice = $state<HTMLElement>();
let body = $state<HTMLElement>();
// Whether the viewer chose "Add note" for an account that has none.
let adding = $state(false);
// The account whose limited profile the viewer chose to show anyway.
let revealedId = $state<string>();
// The store the account is in, which changes with the viewer's account.
let source: typeof app.store;

// The account in the store, which shows while the lookup refreshes it.
const cachedId = $derived.by(() => {
    const found = app.store?.accountByAcct(wanted);
    if (found === undefined || app.store === undefined) return undefined;

    return showsEarly(found, app.store.relationship(found.id) !== undefined) ? found.id : undefined;
});
const shownId = $derived(shownIdOf(wanted, loaded, cachedId));
const phase = $derived(phaseOf(wanted, loaded, problem, cachedId !== undefined));
const account = $derived(
    phase === "ready" && shownId !== undefined ? app.store?.account(shownId) : undefined,
);
const accountId = $derived(account?.id);
const relationship = $derived(account && app.store?.relationship(account.id));
const own = $derived(account !== undefined && account.id === app.session.currentId);
const view = $derived(
    account === undefined ? "shown" : profileState(account, {
        own,
        following: relationship?.following === true,
        revealed: revealedId === account.id,
    }),
);
// With storage blocked, deviceStore throws on every call, so the flag reads as not hidden.
const hidden = $derived.by(() => {
    try {
        return hiddenBackgrounds.current;
    } catch {
        return false;
    }
});
const backdrop = $derived(
    account && backdropOf(account, { hidden, shown: view === "shown" }),
);
const moved = $derived(account && movedTo(account));
const noteShown = $derived(
    view === "shown" && account !== undefined && !own &&
        relationship !== undefined && app.relationships !== undefined &&
        (adding || relationship.note !== ""),
);
const tabs = $derived(account === undefined ? [] : profileTabs(account));
const links = $derived(
    tabs.map((name) => ({ href: tabHref(param, name), label: TAB_LABELS[name] })),
);
const sides = $derived(
    SIDES.map((name) => ({ href: sideHref(param, name), label: SIDE_LABELS[name] })),
);
const plainName = $derived(account === undefined ? "Profile" : plainNameOf(account));

const message = $derived.by(() => {
    if (access === "waiting") return "Loading profile…";
    if (access === "failed") return "Couldn't load the profile.";
    if (access === "login") return "Log in to see profiles.";

    return phaseMessage(phase);
});

const toggleBackgrounds = (): void => {
    try {
        hiddenBackgrounds.current = !hidden;
    } catch {
        app.toasts.show("Couldn't keep your choice on this device.", "error");
    }
};

const reveal = (id: string): void => {
    revealedId = id;
};

// The button goes away with the problem, so focus moves to what says it is loading.
const retry = (): void => {
    attempt++;
    notice?.focus();
};

// Keyed on the id, since the account object changes with every update to it.
$effect(() => {
    if (accountId !== revealedId) revealedId = undefined;
    adding = false;
});

$effect(() => everyMinute((time) => (now = time)));

// An account that hides its media has no media tab, so its address shows the posts.
$effect(() => {
    if (account !== undefined && view === "shown" && !tabs.includes(tab)) {
        void goto(tabHref(param, "posts"), { replaceState: true });
    }
});

// Loads the account when the page opens, and again for another account or after a retry.
$effect(() => {
    const { client, store } = app;
    const acct = wanted;
    void attempt;
    if (access !== "ready" || client === undefined || store === undefined) return;

    const controller = new AbortController();
    if (source !== store || untrack(() => loaded?.acct) !== acct) {
        source = store;
        loaded = undefined;
        problem = undefined;
    }

    loadProfile(client, store.store, acct, untrack(() => app.session.signedIn), controller.signal)
        .then((found) => {
            // The account shows without the relationship, which leaves its buttons off.
            found?.relationships.catch(() => {
                if (!controller.signal.aborted) {
                    app.toasts.show("Couldn't load your relationship with this account.", "error");
                }
            });
            if (controller.signal.aborted) return;

            if (found === undefined) problem = { acct, kind: "missing" };
            else {
                loaded = { acct, id: found.id };
                problem = undefined;
            }
        })
        .catch(() => {
            if (!controller.signal.aborted) problem = { acct, kind: "failed" };
        });

    return () => controller.abort();
});
</script>

<svelte:head>
    <title>{account === undefined ? "Profile" : `${plainName} (@${account.acct})`} - Verso</title>
</svelte:head>

{#if backdrop !== undefined}
    <!-- A new image fades in after it loads, so another account's replaces it instead of reusing it. -->
    {#key backdrop}
        <Backdrop src={backdrop} />
    {/key}
{/if}

<Sheet title={plainName} hideTitle flush>
    {#if account !== undefined}
        <ProfileHeader
            {account}
            {relationship}
            canAddNote={view === "shown" && !noteShown}
            onaddnote={() => (adding = true)}
            canFollow={view !== "suspended"}
            dimmed={moved !== undefined}
            background={backdrop}
        />
        {#if moved !== undefined}
            <ProfileMoved {account} {moved} />
        {/if}
        {#if view === "suspended"}
            <p class="profile-page__suspended">This account is suspended.</p>
        {:else if view === "limited"}
            <div class="profile-page__notice" {@attach keepFocus(() => body)}>
                <ListNotice
                    message="This profile has been hidden by the moderators of {domainOf(app)}."
                    action="Show anyway"
                    onaction={() => reveal(account.id)}
                />
            </div>
        {:else}
            <div class="profile-page__body" role="region" aria-label="Profile" tabindex="-1"
                bind:this={body}>
                {#if account.note.trim() !== ""}
                    <div class="profile-page__bio status-html" dir="auto">
                        {@html statusHtml({ content: account.note, emojis: account.emojis })}
                    </div>
                {/if}
                {#if noteShown && relationship !== undefined}
                    {#key account.id}
                        <ProfileNote
                            {account}
                            {relationship}
                            autofocus={adding}
                            onempty={() => (adding = false)}
                        />
                    {/key}
                {/if}
                <ProfileChips {account} {now} />
                <ProfileFields {account} />
                <ProfileCounts {account} {own} />
                <ProfileBackground {account} {hidden} ontoggle={toggleBackgrounds} />
                {#if side === undefined}
                    <LinkTabs label="Profile sections" tabs={links} current={tabHref(param, tab)} />
                {:else}
                    <div class="profile-page__lists">
                        <a class="profile-page__back" href={tabHref(param, "posts")}>
                            <ArrowLeft size={18} aria-hidden="true" />Posts
                        </a>
                        <LinkTabs label="Follow lists" tabs={sides} current={sideHref(param, side)} />
                    </div>
                {/if}
            </div>
            {#if side !== undefined}
                <ProfilePeople {account} {side} />
            {:else if tabs.includes(tab)}
                <ProfileFeed {account} {tab} />
            {/if}
        {/if}
    {/if}
    <div class="profile-page__status" role="status" tabindex="-1" bind:this={notice}>
        {#if message !== undefined}
            <p class="profile-page__message">{message}</p>
        {:else if access === "ready" && phase === "failed"}
            <div class="profile-page__notice">
                <ListNotice message="Couldn't load the profile." action="Retry" onaction={retry} />
            </div>
        {/if}
    </div>
</Sheet>

<style>
@layer components {
    /* The sheet has no side padding, so what the header doesn't cover brings its own. */
    .profile-page__body {
        display: grid;
        gap: var(--space-4);
        margin-block-start: var(--space-3);
        padding-inline: var(--post-inset);
    }

    .profile-page__body:focus {
        outline: none;
    }

    .profile-page__bio {
        max-inline-size: 65ch;
        font-size: var(--text-base);
        overflow-wrap: anywhere;
    }

    /* The way back to the posts, beside the follow list tabs, which wrap under it when narrow. */
    .profile-page__lists {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        column-gap: var(--space-3);
    }

    .profile-page__back {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: 2.75rem;
        padding-inline: 0.875rem;
        border-radius: var(--radius-md);
        color: var(--muted);
        font-weight: 600;
        text-decoration: none;

        &:hover {
            color: var(--text);
        }
    }

    /* Focused only from script, after Retry, to say it is loading. */
    .profile-page__status:focus {
        outline: none;
    }

    .profile-page__message,
    .profile-page__notice {
        margin: 0;
        padding-inline: var(--post-inset);
        color: var(--muted);
    }

    .profile-page__message {
        padding-block: var(--space-4);
    }

    .profile-page__suspended {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--text);
        font-size: var(--text-lg);
    }
}
</style>
