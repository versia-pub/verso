<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import type { Person } from "../../ui/person.ts";
import type { FollowRequests } from "./requests.svelte.ts";

type Props = {
    /** The account asking to follow. */
    who: Person;
    requests: FollowRequests;
    /** Called after a successful answer, in place of focusing the outcome. */
    onanswered?: () => void;
};

let { who, requests, onanswered }: Props = $props();

const app = useApp();

let outcomeText = $state<HTMLElement>();

const outcome = $derived(requests.outcome(who.id));
const announcement = $derived(
    outcome === undefined
        ? ""
        : `${outcome === "accepted" ? "Accepted" : "Declined"} the request from ${who.name}`,
);

const answer = (accept: boolean): void => {
    if (requests.pending(who.id)) return;

    // Read now, as a Retry can come once this row has gone.
    const held = requests;
    const { id } = who;
    const answered = onanswered;
    const send = async (): Promise<void> => {
        // A Retry of one answer, after the other one went through.
        if (held.outcome(id) !== undefined) return;

        await (accept ? held.accept(id) : held.decline(id));
        answered?.();
    };
    const what = accept ? "accept the request" : "decline the request";

    void app.toasts.act(send, { what, id });
};
</script>

{#if outcome === undefined}
    <div
    class="notification-request__actions"
    {@attach onanswered === undefined ? keepFocus(() => outcomeText) : undefined}
>
    <Button
        variant="soft"
        size="small"
        aria-label="Accept follow request from {who.name}"
        aria-disabled={requests.pending(who.id)}
        onclick={() => answer(true)}
    >Accept</Button>
    <Button
        variant="ghost"
        size="small"
        aria-label="Decline follow request from {who.name}"
        aria-disabled={requests.pending(who.id)}
        onclick={() => answer(false)}
    >Decline</Button>
</div>
{:else}
    <p class="notification-request__outcome" tabindex="-1" bind:this={outcomeText}>
        {outcome === "accepted" ? "Accepted" : "Declined"}
    </p>
{/if}
<span class="visually-hidden" role="status">{announcement}</span>

<style>
@layer components {
    .notification-request__actions {
        display: flex;
        flex-wrap: wrap;
        /* Wrapped buttons keep their press areas apart. */
        gap: var(--space-3) var(--space-2);
        margin-block-start: var(--space-2);
    }

    /* As tall as the buttons it replaces. */
    .notification-request__outcome {
        display: flex;
        align-items: center;
        justify-self: start;
        min-height: var(--size-control-sm);
        margin: var(--space-2) 0 0;
        border-radius: var(--radius-md);
        color: var(--muted);
    }
}
</style>
