<script lang="ts">
import ListIcon from "@lucide/svelte/icons/list";
import type { Snippet } from "svelte";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { failedEmpty } from "../../ui/empty.ts";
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

    {#if phase === "signed-out"}
        <LoginPrompt title="Log in to see your lists" />
    {:else if phase === "missing"}
        <NotFound icon={ListIcon} title={missing} />
    {:else if phase === "failed"}
        <EmptyState
            {...failedEmpty("Couldn't load your lists")}
            {@attach keepFocus(() => document.getElementById("main") ?? undefined)}
        >
            {#if retry !== undefined}
                <Button variant="soft" onclick={retry}>Retry</Button>
            {/if}
        </EmptyState>
    {:else if skeleton !== undefined}
        {@render skeleton()}
    {:else}
        <MembersLine />
        <TimelineSkeleton />
    {/if}
</TimelineSheet>
