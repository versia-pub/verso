<script lang="ts">
import { announce } from "../../ui/announce.svelte.ts";
import PopoverMenu from "../../ui/popover-menu.svelte";
import { characterCount, descriptionHint } from "./alt-text.ts";
import CountRing from "./count-ring.svelte";

type Props = {
    /** The id of the hint, which describes the field. */
    hintId: string;
    /** The tips for this kind of media. */
    tips: readonly string[];
    /** The description, which the count is of. */
    value: string;
    /** The most characters a description can have, if the instance says. */
    limit?: number;
};

let { hintId, tips, value, limit }: Props = $props();

const id = $props.id();
const anchor = `--alt-help-${id}`;

const count = $derived(characterCount(value));
const full = $derived(limit !== undefined && count >= limit);
const hint = $derived(descriptionHint(count, limit));

$effect(() => {
    if (full) announce(hint);
});
</script>

<div class="alt-help">
    <p class="alt-help__hint" class:alt-help__hint--full={full} id={hintId}>{hint}</p>
    {#if limit !== undefined}
        <CountRing remaining={limit - count} max={limit} />
    {/if}
    <button
        type="button"
        class="alt-help__tips"
        popovertarget="{id}-tips"
        style="anchor-name: {anchor}"
    >
        Tips
    </button>
    <PopoverMenu
        id="{id}-tips"
        {anchor}
        placement="below"
        align="end"
        anchored
        role="group"
        aria-label="Tips"
    >
        <ul class="alt-help__list">
            {#each tips as tip (tip)}
                <li>{tip}</li>
            {/each}
        </ul>
    </PopoverMenu>
</div>

<style>
@layer components {
    .alt-help {
        --popover-width: 19.5rem;

        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        font-size: var(--text-sm);
        line-height: 1.25rem;

        @media (width < 43.75em) {
            --popover-width: 100vw;
        }
    }

    .alt-help__hint {
        flex: 1 1 10rem;
        min-inline-size: 0;
        margin: 0;
        color: var(--muted);

        &.alt-help__hint--full {
            color: var(--text);
        }
    }

    .alt-help__tips {
        position: relative;
        flex: none;
        margin-inline-start: auto;
        font-weight: 600;
        line-height: inherit;
        text-decoration: underline;
        text-underline-offset: 0.15em;

        /* A 44px target that leaves the row as tall as its text. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 100%) / -2);
        }
    }

    .alt-help__list {
        display: grid;
        gap: var(--space-1);
        padding-block: var(--space-1);
        padding-inline: var(--space-5) var(--space-2);
        font-size: var(--text-meta);
        line-height: var(--leading);
        list-style: disc;
    }
}
</style>
