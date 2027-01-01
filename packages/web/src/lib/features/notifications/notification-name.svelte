<script lang="ts">
import type { Person } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";

type Props = {
    who: Person;
};

let { who }: Props = $props();
</script>

<svelte:element
    this={who.href === undefined ? "b" : "a"}
    class="notification-name"
    href={who.href}
    dir="auto"
>
    <EmojiText text={who.name} emojis={who.emojis} />
</svelte:element>

<style>
@layer components {
    /* A name in a line reads as text; the underline shows it is a link on hover. */
    .notification-name {
        &:any-link {
            color: var(--notification-name-color, var(--text));
            text-decoration: none;
        }

        &:focus-visible {
            text-decoration: underline;
        }

        @media (hover: hover) {
            &:any-link:hover {
                text-decoration: underline;
            }
        }
    }
}
</style>
