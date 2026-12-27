<script lang="ts">
import AvatarStack from "../../ui/avatar-stack.svelte";
import type { Person } from "../../ui/person.ts";
import { expandLabel, hiddenCount, stackOf } from "./row.ts";

type Props = {
    /** The known accounts of the group other than the newest, which has the avatar beside the row. */
    people: readonly Person[];
    /** How many accounts caused the group, the newest included. */
    count: number;
    expanded: boolean;
    /** The id of the list the stack opens, when there is one. */
    controls?: string;
    /** Called when the viewer opens or closes the list. */
    ontoggle: () => void;
};

let { people, count, expanded, controls, ontoggle }: Props = $props();

const avatarSize = 32;
const shown = $derived(stackOf(people));
const hidden = $derived(hiddenCount(count - 1, shown.length));
</script>

<button
    type="button"
    class="notification-stack"
    style:--stack-avatar="{avatarSize}px"
    aria-expanded={expanded}
    aria-controls={controls}
    onclick={ontoggle}
>
    <AvatarStack people={shown} size={avatarSize} more={hidden} />
    <span class="visually-hidden">{expandLabel(count)}</span>
</button>

<style>
@layer components {
    .notification-stack {
        --stack-border: var(--line-strong);
        --stack-tint: color-mix(in srgb, var(--accent-tint) 24%, var(--surface));

        position: relative;
        display: flex;
        align-items: center;
        align-self: flex-start;
        min-height: var(--size-target);
        /* Keeps the target's height but takes only the avatars' height in the layout. */
        margin-block: calc((var(--stack-avatar) + 2 * var(--stack-border) - var(--size-target)) /
            2);
        /* The first picture is on the text's edge, and its ring outside it. */
        margin-inline-start: calc(-1 * var(--stack-border));
        border-radius: var(--radius-md);

        /* Inside the box, so the ring stays off the names below. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }

        /* Tinted while the list is open, so the stack shows it will close it. */
        &[aria-expanded="true"] {
            --stack-ring: var(--stack-tint);
            --stack-more-bg: var(--stack-tint);
        }

        @media (hover: hover) {
            &:hover {
                --stack-ring: var(--stack-tint);
                --stack-more-bg: var(--stack-tint);
            }
        }
    }
}
</style>
