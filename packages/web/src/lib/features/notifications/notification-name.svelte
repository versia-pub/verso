<script lang="ts">
import type { Person } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";

type Props = {
    who: Person;
};

let { who }: Props = $props();
</script>

<svelte:element this={who.href === undefined ? "b" : "a"} class="notification-name" href={who.href}>
    <EmojiText text={who.name} emojis={who.emojis} />
</svelte:element>

<style>
@layer components {
    /* A name in a sentence reads as text; the underline shows it is a link on hover. */
    .notification-name {
        font-weight: 600;

        &:any-link {
            /* Above the time's hit area, which reaches into the line over it. */
            position: relative;
            z-index: 1;
            color: var(--notification-name-color, var(--text));
            text-decoration: none;
        }

        &:any-link:hover,
        &:focus-visible {
            text-decoration: underline;
        }
    }
}
</style>
