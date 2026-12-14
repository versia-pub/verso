<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { useApp } from "../../ui/app-context.ts";
import { everyMinute } from "../../ui/every-minute.ts";
import LinkTabs from "../../ui/link-tabs.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import Sheet from "../../ui/sheet.svelte";
import { statusHtml } from "../../ui/status/html.ts";
import "../../ui/status/status-html.css";
import { readState } from "../timeline/access.ts";
import { plainNameOf } from "./account-text.ts";
import { acctOf, loadProfile, phaseMessage, phaseOf, type Problem } from "./profile.ts";
import ProfileChips from "./profile-chips.svelte";
import ProfileCounts from "./profile-counts.svelte";
import ProfileFeed from "./profile-feed.svelte";
import ProfileFields from "./profile-fields.svelte";
import ProfileHeader from "./profile-header.svelte";
import ProfileNote from "./profile-note.svelte";
import ProfilePeople from "./profile-people.svelte";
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
let loaded = $state.raw<{ acct: string; id: string }>();
let problem = $state.raw<Problem>();
let attempt = $state(0);
let now = $state(new Date());
let notice = $state<HTMLElement>();
// Whether the viewer chose "Add note" for an account that has none.
let adding = $state(false);
// The store the account is in, which changes with the viewer's account.
let source: typeof app.store;

const phase = $derived(phaseOf(wanted, loaded, problem));
const account = $derived(
    phase === "ready" && loaded !== undefined ? app.store?.account(loaded.id) : undefined,
);
const accountId = $derived(account?.id);
const relationship = $derived(account && app.store?.relationship(account.id));
const noteShown = $derived(
    account !== undefined && account.id !== app.session.currentId &&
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

// The button goes away with the problem, so focus moves to what says it is loading.
const retry = (): void => {
    attempt++;
    notice?.focus();
};

// Keyed on the id, since the account object changes with every update to it.
$effect(() => {
    void accountId;
    adding = false;
});

$effect(() => everyMinute((time) => (now = time)));

// An account that hides its media has no media tab, so its address shows the posts.
$effect(() => {
    if (account !== undefined && !tabs.includes(tab)) {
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
        .then((id) => {
            if (controller.signal.aborted) return;

            if (id === undefined) problem = { acct, kind: "missing" };
            else {
                loaded = { acct, id };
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

<Sheet title={plainName} hideTitle flush>
    {#if account !== undefined}
        <ProfileHeader
            {account}
            {relationship}
            canAddNote={!noteShown}
            onaddnote={() => (adding = true)}
        />
        <div class="profile-page__body">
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
            <ProfileCounts {account} own={account.id === app.session.currentId} />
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

    .profile-page__bio {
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
}
</style>
