<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import UserX from "@lucide/svelte/icons/user-x";
import { goto } from "$app/navigation";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { messageOf } from "../../errors.ts";
import { PageLoad } from "../../load/page-load.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Backdrop from "../../ui/backdrop.svelte";
import CheckFailed from "../../ui/check-failed.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import LinkTabs from "../../ui/link-tabs.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import LoginPrompt from "../../ui/login-prompt.svelte";
import NotFound from "../../ui/not-found.svelte";
import PagePanel from "../../ui/page-panel.svelte";
import PageStatus from "../../ui/page-status.svelte";
import "../../ui/tab.css";
import { statusHtml } from "../../ui/status/html.ts";
import "../../ui/status/status-html.css";
import { plainNameOf } from "../../ui/status/name.ts";
import { domainOf } from "../status/app-status.ts";
import { readState } from "../timeline/access.ts";
import { backdropOf } from "./backdrop.ts";
import { SUSPENDED } from "./empty.ts";
import { acctOf, loadProfile, phaseOf, shownIdOf, showsEarly } from "./profile.ts";
import ProfileBackground from "./profile-background.svelte";
import ProfileChips from "./profile-chips.svelte";
import ProfileCounts from "./profile-counts.svelte";
import ProfileFeed from "./profile-feed.svelte";
import ProfileFields from "./profile-fields.svelte";
import ProfileHeader from "./profile-header.svelte";
import ProfileMoved from "./profile-moved.svelte";
import ProfileNote from "./profile-note.svelte";
import ProfilePeople from "./profile-people.svelte";
import ProfileSkeleton from "./profile-skeleton.svelte";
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

const wanted = $derived(acctOf(param));
const access = $derived(readState(app));
let body = $state<HTMLElement>();
// Whether the viewer chose "Add note" for an account that has none.
let adding = $state(false);
// The account whose limited profile the viewer chose to show anyway.
let revealedId = $state<string>();

/** Puts the account at `acct` in the store, and gives its id if it exists. */
const fetchAccount = async (acct: string, signal?: AbortSignal): Promise<string | undefined> => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    const found = await loadProfile(client, store.store, acct, app.session.signedIn, signal);
    if (found === undefined) return undefined;

    // The first run reports how this request failed, and a Retry asks again.
    let asked: Promise<void> | undefined = found.relationships;
    const relate = async (): Promise<void> => {
        const pending = asked ??
            loadProfile(client, store.store, acct, true).then((again) => again?.relationships);
        asked = undefined;
        await pending;
    };
    // The account shows without the relationship, which leaves its buttons off.
    found.relationships.catch(() => {
        if (signal?.aborted === true) return;

        const what = "load your relationship with this account";
        void app.toasts.act(relate, { what, id: found.id });
    });

    return found.id;
};

// Loads the account when the page opens, and again for another account or after a retry.
const load = new PageLoad({
    key: () =>
        access === "ready" && app.client !== undefined && app.store !== undefined
            ? wanted
            : undefined,
    scope: () => app.store,
    load: fetchAccount,
});

const refreshAccount = async (): Promise<string | undefined> => {
    try {
        // The page's own load says that an account is gone.
        if (await fetchAccount(wanted) === undefined) load.retry();

        return undefined;
    } catch (error) {
        return messageOf(error);
    }
};

// The account in the store, which shows while the lookup refreshes it.
const cachedId = $derived.by(() => {
    const found = app.store?.accountByAcct(wanted);
    if (found === undefined || app.store === undefined) return undefined;

    return showsEarly(found, app.store.relationship(found.id) !== undefined) ? found.id : undefined;
});
const shownId = $derived(shownIdOf(wanted, load.loaded, cachedId));
const phase = $derived(phaseOf(wanted, load.loaded, load.problem, cachedId !== undefined));
const shows = $derived(access === "ready" ? phase : access);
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
const hidden = $derived(app.preferences.get("hideBackgrounds"));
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
// From the route, so the Back button doesn't change while the profile loads.
const atOwn = $derived(wanted === app.session.current?.acct);
usePageTopBar(() => ({ title: plainName, back: atOwn ? null : undefined }));

const message = $derived(shows === "loading" ? "Loading profile…" : undefined);
const missing = $derived(shows === "missing");
const pageTitle = $derived(
    missing
        ? "Account not found"
        : account === undefined
        ? "Profile"
        : `${plainName} (@${account.acct})`,
);
const loading = $derived(account === undefined && shows === "loading");

const toggleBackgrounds = (): void => {
    try {
        app.preferences.set("hideBackgrounds", !hidden);
    } catch {
        app.toasts.show("Couldn’t keep your choice on this device.", "error");
    }
};

const reveal = (id: string): void => {
    revealedId = id;
};

// Keyed on the id, since the account object changes with every update to it.
$effect(() => {
    if (accountId !== revealedId) revealedId = undefined;
    adding = false;
});

// An account that hides its media has no media tab, so its address shows the posts.
$effect(() => {
    if (account !== undefined && view === "shown" && !tabs.includes(tab)) {
        void goto(tabHref(param, "posts"), { replaceState: true });
    }
});
</script>

{#if backdrop !== undefined}
    <!-- A new image fades in after it loads, so another account's replaces it instead of reusing it. -->
    {#key backdrop}
        <Backdrop src={backdrop} />
    {/key}
{/if}

<PagePanel
    class="profile-page"
    title={missing ? pageTitle : plainName}
    barTitle={missing ? plainName : undefined}
    tabTitle={pageTitle}
    back={atOwn ? undefined : { href: "/", label: "Back", history: true }}
>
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
        {#if view === "limited"}
            <ListNotice
                message="This profile has been hidden by the moderators of {domainOf(app)}."
                action="Show anyway"
                onaction={() => reveal(account.id)}
                inset
                {@attach keepFocus(() => body)}
            />
        {:else if view !== "suspended"}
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
                <ProfileChips {account} />
                <ProfileFields {account} />
                <ProfileCounts {account} {own} />
                <ProfileBackground {account} {hidden} ontoggle={toggleBackgrounds} />
                {#if side === undefined}
                    <LinkTabs label="Profile sections" tabs={links} current={tabHref(param, tab)} />
                {:else}
                    <div class="profile-page__lists">
                        <a class="tab" href={tabHref(param, "posts")}>
                            <ArrowLeft size={20} aria-hidden="true" />Posts
                        </a>
                        <LinkTabs label="Follow lists" tabs={sides} current={sideHref(param, side)} />
                    </div>
                {/if}
            </div>
            {#if side !== undefined}
                <ProfilePeople {account} {side} />
            {:else if tabs.includes(tab)}
                <ProfileFeed {account} {tab} onrefresh={refreshAccount} />
            {/if}
        {/if}
    {/if}
    {#if loading}
        <ProfileSkeleton posts={side === undefined} />
    {/if}
    <PageStatus
        {message}
        quiet={loading}
        failed={shows === "account-failed" ? "Couldn’t load the profile." : undefined}
        onretry={() => load.retry()}
        next={() => document.getElementById("main")}
    >
        {#if shows === "login"}
            <LoginPrompt
                title="Log in to see profiles"
                hint="This server only shows profiles to people who are logged in."
            />
        {:else if shows === "failed"}
            <CheckFailed message="Couldn’t load the profile." alert={false} />
        {:else if missing}
            <NotFound icon={UserX} title={pageTitle} restricted />
        {:else if view === "suspended"}
            <EmptyState {...SUSPENDED} />
        {/if}
    </PageStatus>
</PagePanel>

<style>
@layer components {
    /* The rows follow the tabs and not the bar, so the first one draws their line. */
    :global(.profile-page > .page-panel__body) {
        --first-divider: initial;
    }

    /* The panel has no side padding, so what the header doesn't cover brings its own. */
    .profile-page__body {
        display: grid;
        gap: var(--space-4);
        margin-block-start: var(--space-3);
        padding-inline: var(--post-inset);
    }

    .profile-page__body:focus {
        outline: none;
    }

    /* Edge to edge, with the labels on the body's edge and the first row's top line on the lower one. */
    .profile-page__body > :global(.link-tabs),
    .profile-page__lists {
        margin-block-end: calc(-1 * var(--line));
        margin-inline: calc(-1 * var(--post-inset));
        padding-inline: calc(var(--post-inset) - var(--tab-pad));
        border-block: var(--line) solid var(--border);
    }

    .profile-page__bio {
        max-inline-size: 65ch;
        overflow-wrap: anywhere;
    }

    /* The way back to the posts, beside the follow list tabs, which wrap under it when narrow. */
    .profile-page__lists {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        column-gap: var(--space-1);
    }
}
</style>
