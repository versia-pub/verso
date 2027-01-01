<!--
@component
The button in the notifications' bar that marks all of them read.
-->
<script lang="ts">
import CheckCheck from "@lucide/svelte/icons/check-check";
import { announce } from "../../ui/announce.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import type { NotificationsState } from "./notifications.svelte.ts";

type Props = {
    /** What the account has unread. */
    notifications: NotificationsState;
};

let { notifications }: Props = $props();

const app = useApp();

const markAllRead = (): void => {
    // A Retry is for this account's notifications, whatever the prop holds by then.
    const state = notifications;
    void app.toasts.act(async () => {
        await state.markAllRead();
        announce("Marked all as read");
    }, "mark notifications as read");
};
</script>

<Button
    variant="icon"
    class="mark-read-button"
    aria-label="Mark all as read"
    onclick={markAllRead}
>
    <CheckCheck size={20} />
</Button>

<style>
@layer components {
    :global(.mark-read-button) {
        margin-inline-start: auto;
    }
}
</style>
