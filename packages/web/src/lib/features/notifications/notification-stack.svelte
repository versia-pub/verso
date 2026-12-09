<script lang="ts">
import Avatar from "../../ui/avatar.svelte";
import { expandLabel, type Person, stackOf } from "./row.ts";

type Props = {
    /** The accounts of the group that are known, newest first. */
    people: readonly Person[];
    /** How many accounts caused the group. */
    count: number;
    expanded: boolean;
    /** The id of the list the stack opens, when there is one. */
    controls?: string;
    /** Called when the viewer opens or closes the list. */
    ontoggle: () => void;
};

let { people, count, expanded, controls, ontoggle }: Props = $props();

const avatarSize = 30;
const shown = $derived(stackOf(people));
</script>

{#snippet avatars()}
    {#each shown as person (person.id)}
        <span class="notification-stack__item">
    <Avatar name={person.name} src={person.avatar} size={avatarSize} />
</span>
    {/each}
{/snippet}

{#if count > 1}
    <button
    type="button"
    class="notification-stack"
    style:--stack-avatar="{avatarSize}px"
    aria-expanded={expanded}
    aria-controls={controls}
    aria-label={expandLabel(count)}
    onclick={ontoggle}
>
        {@render avatars()}
    </button>
{:else}
    <span class="notification-stack"
    style:--stack-avatar="{avatarSize}px">{@render avatars()}</span>
{/if}

<style>
@layer components {
    .notification-stack {
        --stack-border: 2px;

        position: relative;
        display: flex;
        align-items: center;
        align-self: flex-start;
        min-height: var(--size-target);
        /* Keeps the target's height but takes only the avatars' height in the layout. */
        margin-block: calc((var(--stack-avatar) + 2 * var(--stack-border) - var(--size-target)) /
            2);
        padding: 0;
        border: 0;
        background: none;
        color: inherit;
    }

    button.notification-stack {
        cursor: pointer;
    }

    .notification-stack__item {
        display: inline-flex;
        border: var(--stack-border) solid var(--surface);
        border-radius: calc(var(--radius-md) + var(--stack-border));
        background: var(--surface);

        &:not(:first-child) {
            margin-inline-start: -0.5rem;
        }
    }
}
</style>
