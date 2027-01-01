<script lang="ts">
import type { Person } from "../../ui/person.ts";
import NotificationRow from "./notification-row.svelte";
import RequestAnswers from "./request-answers.svelte";
import type { FollowRequests } from "./requests.svelte.ts";
import type { IconKey } from "./summary.ts";

type Props = {
    /** The account asking to follow. */
    who: Person;
    /** What they did, like "Wants to follow you". */
    what: string;
    icon?: IconKey;
    /** Whether the row is unread, which a screen reader is told. */
    unread: boolean;
    requests: FollowRequests;
    /** Called after a successful answer, in place of focusing the outcome. */
    onanswered?: () => void;
    /** When it arrived, as an ISO time. No time is shown without it. */
    at?: string;
};

let { who, what, icon = "user-plus", unread, requests, onanswered, at }: Props = $props();
</script>

{#snippet line()}{what}{/snippet}

<NotificationRow class="notification-request" lead={who} {unread} {icon} {at} what={line}>
    <RequestAnswers {who} {requests} {onanswered} />
</NotificationRow>
