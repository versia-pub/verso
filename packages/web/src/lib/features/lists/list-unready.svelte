<script lang="ts">
import ListIcon from "@lucide/svelte/icons/list";
import type { Snippet } from "svelte";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import CheckFailed from "../../ui/check-failed.svelte";
import ErrorState from "../../ui/error-state.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import LoginPrompt from "../../ui/login-prompt.svelte";
import NotFound from "../../ui/not-found.svelte";
import TimelineName from "../timeline/timeline-name.svelte";
import TimelineSheet from "../timeline/timeline-sheet.svelte";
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
};

let { phase, lists, missing = "List not found", skeleton }: Props = $props();

const retry = $derived.by(() => {
    const failed = lists;
    if (failed?.task.status !== "failed") return undefined;

    return () => void failed.task.run();
});

const NAME = "Lists";

// The menu button, as on the list's timeline, unless this page leads nowhere. A visitor has no
// menu, and then gets Back to Home.
usePageTopBar(() => ({ title: NAME, back: phase === "missing" ? undefined : null }));
</script>

<TimelineSheet title={phase === "missing" ? missing : NAME}>
    {#snippet header()}
        <TimelineName name={NAME} />
    {/snippet}

    {#if phase === "login"}
        <LoginPrompt title="Log in to see your lists" />
    {:else if phase === "missing"}
        <NotFound icon={ListIcon} title={missing} />
    {:else if phase === "failed"}
        {#if retry === undefined}
            <CheckFailed message="Couldn't load your lists." />
        {:else}
            <ErrorState
                message="Couldn't load your lists."
                onretry={retry}
                {@attach keepFocus(() => document.getElementById("main") ?? undefined)}
            />
        {/if}
    {:else if skeleton !== undefined}
        {@render skeleton()}
    {:else}
        <MembersLine />
        <TimelineSkeleton />
    {/if}
</TimelineSheet>
