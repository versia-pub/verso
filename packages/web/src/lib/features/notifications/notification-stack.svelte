<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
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

const shown = $derived(stackOf(people));
const hidden = $derived(hiddenCount(count - 1, shown.length));
</script>

<button
    type="button"
    class="notification-stack"
    aria-expanded={expanded}
    aria-controls={controls}
    onclick={ontoggle}
>
    <AvatarStack people={shown} size={20} more={hidden} />
    <ChevronDown size={16} aria-hidden="true" />
    <span class="visually-hidden">{expandLabel(count)}</span>
</button>

<style>
@layer components {
    .notification-stack {
        /* Above the row's link to its post. */
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-self: start;
        gap: var(--space-1);
        margin-block-start: var(--space-1);
        margin-inline-start: calc(-1 * var(--space-1));
        padding: var(--space-0) var(--space-1);
        border-radius: var(--radius-md);
        color: var(--muted);

        /* At least a target tall, without taking the room in the layout. */
        &::after {
            content: "";
            position: absolute;
            inset: min(0px, calc((100% - var(--size-target)) / 2)) 0;
        }

        @media (hover: hover) {
            &:hover {
                --stack-tint: var(--hover);
                background: var(--hover);
            }
        }

        /* In step with the pictures, which enlarged text doesn't grow. */
        & :global(.avatar-stack__item + .avatar-stack__item) {
            margin-inline-start: calc(var(--stack-avatar) * -0.4);
        }

        & :global(.avatar-stack__more) {
            min-width: 0;
            height: auto;
            min-height: var(--stack-avatar);
            padding-inline: var(--space-1);
        }

        & :global(.lucide) {
            transition: rotate var(--duration-fast) var(--ease-out);
        }

        &[aria-expanded="true"] :global(.lucide) {
            rotate: 180deg;
        }
    }
}
</style>
