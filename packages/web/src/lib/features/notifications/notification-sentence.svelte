<script lang="ts">
import Avatar from "../../ui/avatar.svelte";
import type { Person } from "../../ui/person.ts";
import NotificationName from "./notification-name.svelte";

type Props = {
    /** Who did it. */
    who: Person | undefined;
    /** What they did, like "mentioned you". */
    action: string;
    /** Whether the row is unread, which a screen reader is told. */
    unread: boolean;
};

let { who, action, unread }: Props = $props();
</script>

<p class="notification-sentence">
    {#if unread}<span class="visually-hidden">Unread: </span>{/if}
    {#if who !== undefined}
        <span class="notification-sentence__face">
            <Avatar name={who.name} src={who.avatar} size={20} />
        </span>
        <NotificationName {who} />
    {/if}
    {action}
</p>

<style>
@layer components {
    /* The line over a post. It lines up with the post's avatar, like its boost line. */
    .notification-sentence {
        /* Names take the line's colour. */
        --notification-name-color: currentColor;

        margin: 0;
        padding: var(--space-3) var(--post-inset) 0;
        color: var(--muted);
        overflow-wrap: anywhere;
    }

    .notification-sentence__face {
        display: inline-flex;
        margin-inline-end: var(--space-1);
        vertical-align: -0.3em;
    }
}
</style>
