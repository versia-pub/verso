<script lang="ts">
import ListIcon from "@lucide/svelte/icons/list";
import type { Snippet } from "svelte";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import CheckFailed from "../../ui/check-failed.svelte";
import ErrorState from "../../ui/error-state.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import LoginPrompt from "../../ui/login-prompt.svelte";
import NotFound from "../../ui/not-found.svelte";
import PagePanel from "../../ui/page-panel.svelte";
import TimelineSkeleton from "../timeline/timeline-skeleton.svelte";
import type { ListPhase } from "./access.ts";
import type { ListsState } from "./lists-state.svelte.ts";
import MembersLine from "./members-line.svelte";

type Props = {
    /** Why the page isn't shown. */
    phase: Exclude<ListPhase, "ready">;
    /** The viewer's lists, if any, which Retry loads again when their load is what failed. */
    lists?: ListsState;
    /** What a missing page is called. */
    missing?: string;
    /** What shows while loading; a list's timeline by default. */
    skeleton?: Snippet;
    /** What takes focus from Retry once the lists have loaded; the main content by default. */
    next?: () => HTMLElement | null | undefined;
};

let { phase, lists, missing = "List not found", skeleton, next }: Props = $props();

const retry = $derived.by(() => {
    const failed = lists;
    if (failed?.task.status !== "failed") return undefined;

    return () => void failed.task.run();
});

let loading = $state<HTMLElement>();
let failed = $state<HTMLElement>();

/** Where focus goes from Retry and from the skeleton, to the part that takes their place. */
const focusTarget = (): HTMLElement | undefined =>
    loading ?? failed?.querySelector("button") ?? next?.() ?? document.getElementById("main") ??
        undefined;

const NAME = "Lists";

// The menu button, as on the list's timeline, unless this page leads nowhere. A visitor has no
// menu, and then gets Back to Home.
usePageTopBar(() => ({ title: NAME, back: phase === "missing" ? undefined : null }));
</script>

<PagePanel
    title={phase === "missing" ? missing : NAME}
    barTitle={phase === "missing" ? NAME : undefined}
    back={phase === "missing" ? { href: "/", label: "Back", history: true } : undefined}
>
    {#if phase === "login"}
        <LoginPrompt title="Log in to see your lists" />
    {:else if phase === "missing"}
        <NotFound icon={ListIcon} title={missing} />
    {:else if phase === "failed"}
        {#if retry === undefined}
            <CheckFailed message="Couldn’t load your lists." />
        {:else}
            <ErrorState
                bind:element={failed}
                message="Couldn’t load your lists."
                onretry={retry}
                {@attach keepFocus(focusTarget)}
            />
        {/if}
    {:else}
        <div
            class="list-unready__loading"
            tabindex="-1"
            bind:this={loading}
            {@attach keepFocus(focusTarget)}
        >
            {#if skeleton !== undefined}
                {@render skeleton()}
            {:else}
                <MembersLine />
                <TimelineSkeleton />
            {/if}
        </div>
    {/if}
</PagePanel>

<style>
@layer components {
    /* Inset, as the panel would clip the ring. */
    .list-unready__loading {
        outline-offset: calc(-1 * var(--focus-width));
    }

    /* Posts under the members' line need their first line. */
    .list-unready__loading:has(:global(.members-line)) {
        --first-divider: initial;
    }
}
</style>
