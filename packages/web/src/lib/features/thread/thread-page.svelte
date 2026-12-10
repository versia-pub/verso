<script lang="ts">
import { tick, untrack } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import { everyMinute } from "../../ui/every-minute.ts";
import ListNotice from "../../ui/list-notice.svelte";
import Sheet from "../../ui/sheet.svelte";
import { joinsAbove } from "../../ui/status/thread.ts";
import { readState } from "../timeline/access.ts";
import ThreadStatus from "../status/thread-status.svelte";
import { loadThread, type Thread, threadIds } from "./thread.ts";

type Props = {
    /** The id of the status the page is about. */
    id: string;
};

type Load = "loading" | "ready" | "missing" | "failed";

let { id }: Props = $props();

const app = useApp();

const access = $derived(readState(app));
let thread = $state.raw<Thread>();
let load = $state<Load>("loading");
let attempt = $state(0);
let now = $state(new Date());
let list = $state<HTMLElement>();
// The status the page last scrolled to, so a reload doesn't scroll again.
let scrolledTo: string | undefined;

const statuses = $derived(
    (thread === undefined ? [] : threadIds(thread)).flatMap((each) =>
        app.store?.status(each) ?? []
    ),
);
// The post the page is about has no line down to its first reply, which sits under its larger body.
const joins = $derived(
    joinsAbove(statuses).map((joined, i) => joined && statuses[i - 1]?.id !== id),
);
const focal = $derived(statuses.find((status) => status.id === id));
const title = $derived(
    focal === undefined
        ? "Post"
        : `Post by ${focal.account.display_name || focal.account.username}`,
);

$effect(() => everyMinute((time) => (now = time)));

// Loads the thread when the page opens and again each time the composer closes, which may have
// added a reply.
$effect(() => {
    const { client, store } = app;
    void app.composer.closes;
    void attempt;
    if (access !== "ready" || client === undefined || store === undefined) return;

    const controller = new AbortController();
    const first = untrack(() => thread?.focal !== id);
    if (first) {
        load = "loading";
        thread = undefined;
    }

    loadThread(client, store.store, id, controller.signal).then(async (result) => {
        if (result === undefined) {
            thread = undefined;
            load = "missing";

            return;
        }

        thread = result;
        load = "ready";

        if (scrolledTo === id) return;

        scrolledTo = id;
        await tick();
        list?.querySelector("[data-focal]")?.scrollIntoView({ block: "start" });
    }).catch(() => {
        if (controller.signal.aborted) return;

        if (first) load = "failed";
        else app.toasts.show("Couldn't refresh the thread.", "error");
    });

    return () => controller.abort();
});
</script>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet title="Thread" hideTitle flush aria-busy={access === "waiting" || load === "loading"}>
    {#if access === "waiting"}
        <p class="thread__message">Loading post…</p>
    {:else if access === "failed"}
        <p class="thread__message">Couldn't load the post.</p>
    {:else if access === "login"}
        <p class="thread__message">Log in to see posts.</p>
    {:else if load === "missing"}
        <p class="thread__message">This post doesn't exist, or you can't see it.</p>
    {:else if load === "failed"}
        <div class="thread__notice">
            <ListNotice message="Couldn't load the post." action="Retry" onaction={() => attempt++} alert />
        </div>
    {:else if load === "loading"}
        <p class="thread__message">Loading post…</p>
    {:else}
        <ol class="thread__list" bind:this={list}>
            {#each statuses as status, i (status.id)}
                <li
                    class="thread__item"
                    class:thread__item--joined={joins[i]}
                    data-focal={status.id === id ? "" : undefined}
                >
                    <ThreadStatus
                        {status}
                        joinAbove={joins[i]}
                        joinBelow={joins[i + 1] ?? false}
                        showParent={false}
                        focal={status.id === id}
                        {now}
                    />
                </li>
            {/each}
        </ol>
    {/if}
</Sheet>

<style>
@layer components {
    .thread__list {
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .thread__item {
        border-top: 1px solid var(--border);

        /* The line between the two avatars takes the place of the divider. */
        &.thread__item--joined {
            border-top: 0;
        }

        /* Nothing above the first one to divide it from. */
        &:first-child {
            border-top: 0;
        }
    }

    /* The sheet has no side padding, so what isn't a row brings its own. */
    .thread__message,
    .thread__notice {
        margin: 0;
        padding-inline: var(--space-5);
        color: var(--muted);
    }

    @media (width < 43.75em) {
        .thread__message,
        .thread__notice {
            padding-inline: var(--space-4);
        }
    }
}
</style>
