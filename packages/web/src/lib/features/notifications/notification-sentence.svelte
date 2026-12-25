<script lang="ts">
import type { Snippet } from "svelte";
import Avatar from "../../ui/avatar.svelte";
import type { Person } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { sentence } from "./row.ts";
import type { Summary } from "./summary.ts";

type Props = {
    said: Summary;
    /** Looks up an account that `said` names. */
    person: (accountId: string) => Person;
    /** Whether the row is unread, which a screen reader is told. */
    unread: boolean;
    /** The line over a post, with its actors' faces, rather than the one beside a row's avatar. */
    above?: boolean;
    /** What follows the sentence on its line. */
    children?: Snippet;
};

let { said, person, unread, above = false, children }: Props = $props();
</script>

<p class="notification-sentence" class:notification-sentence--above={above}>
    {#if unread}<span class="visually-hidden">Unread: </span>{/if}
    {#each sentence(said) as piece}
        {#if piece.type === "actor"}
            {@const who = person(piece.id)}
            {#if above}
                <span class="notification-sentence__face">
                    <Avatar name={who.name} src={who.avatar} size={20} />
                </span>
            {/if}
            {#if who.href === undefined}
                <b><EmojiText text={who.name} emojis={who.emojis} /></b>
            {:else}
                <a href={who.href}><EmojiText text={who.name} emojis={who.emojis} /></a>
            {/if}
        {:else if piece.type === "others"}
            <b>{piece.text}</b>
        {:else}
            {piece.text}
        {/if}
    {/each}
    {@render children?.()}
</p>

<style>
@layer components {
    .notification-sentence {
        margin: 0;
        overflow-wrap: anywhere;

        /* Names read as text; the underline shows they are links on hover. */
        a {
            color: var(--text);
            text-decoration: none;

            &:hover,
            &:focus-visible {
                text-decoration: underline;
            }
        }

        b {
            font-weight: 600;
        }

        /* Above the time's hit area, which reaches into the line over it. */
        &:not(.notification-sentence--above) a {
            position: relative;
            z-index: 1;
        }

        /* Lines up with the status's text, like its boost line. */
        &.notification-sentence--above {
            padding: var(--space-3) var(--post-inset) 0;
            padding-inline-start: calc(var(--post-inset) + var(--post-avatar) +
                var(--post-gap));
            color: var(--muted);
            font-size: var(--text-sm);
            font-weight: 600;

            a {
                color: inherit;
            }
        }
    }

    .notification-sentence__face {
        display: inline-flex;
        margin-inline-end: var(--space-1);
        vertical-align: -0.3em;
    }
}
</style>
