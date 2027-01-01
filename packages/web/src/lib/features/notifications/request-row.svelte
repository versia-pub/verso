<script lang="ts">
import type { Person } from "../../ui/person.ts";
import AccountHandle from "../../ui/status/account-handle.svelte";
import NotificationRow from "./notification-row.svelte";
import RequestAnswers from "./request-answers.svelte";
import type { FollowRequests } from "./requests.svelte.ts";

type Props = {
    /** The account asking to follow. */
    who: Person;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    requests: FollowRequests;
    /** Called after a successful answer, in place of focusing the outcome. */
    onanswered?: () => void;
};

let { who, domain, requests, onanswered }: Props = $props();
</script>

{#snippet handle()}
    <AccountHandle acct={who.acct} {domain} />
{/snippet}

<div class="request-row">
    <NotificationRow
        class="notification-request"
        lead={who}
        unread={false}
        what={who.acct === "" ? undefined : handle}
    >
        <RequestAnswers {who} {requests} {onanswered} />
    </NotificationRow>
</div>

<style>
@layer components {
    .request-row {
        container-type: inline-size;
    }

    /* Where the row is wide, not the viewport, the answers stand at its end. */
    @container (inline-size >= 30rem) {
        .request-row :global(.notification-row__main) {
            grid-template-columns: minmax(0, 1fr) auto;
            column-gap: var(--space-3);
        }

        .request-row :global(:is(.notification-row__top, .notification-row__what)) {
            grid-column: 1;
        }

        .request-row :global(:is(.notification-request__actions, .notification-request__outcome)) {
            grid-column: 2;
            grid-row: 1 / span 2;
            align-self: center;
            justify-self: end;
            flex-wrap: nowrap;
            margin: 0;
        }
    }
}
</style>
