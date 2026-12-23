<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Poll } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";

type Props = {
    poll: Poll;
    /** The indexes of the chosen options. */
    chosen: readonly number[];
    /** Whether a vote is being sent, so the choice can't change. */
    busy: boolean;
    onChange: (chosen: number[]) => void;
};

let { poll, chosen, busy, onChange }: Props = $props();

// One poll can be on a page twice, and its radios mustn't share a group.
const id = $props.id();

const choose = (index: number, checked: boolean): void => {
    if (!poll.multiple) onChange([index]);
    else onChange(checked ? [...chosen, index] : chosen.filter((other) => other !== index));
};
</script>

<fieldset class="poll-choices">
    <legend class="visually-hidden">Poll, choose {poll.multiple ? "any number" : "one"}</legend>
    <!-- A checked checkbox that turns into a radio unchecks the others, so each kind gets new inputs. -->
    {#key poll.multiple}
    {#each poll.options as option, index}
        <label class="poll-choices__option">
            <span class="poll-choices__box">
                <!-- `disabled` would drop focus, so a busy input cancels the click instead. -->
                <input
                    class="poll-choices__input"
                    type={poll.multiple ? "checkbox" : "radio"}
                    name="{id}-choice"
                    checked={chosen.includes(index)}
                    aria-disabled={busy || undefined}
                    onclick={(event) => {
                        if (busy) event.preventDefault();
                    }}
                    onchange={(event) => choose(index, event.currentTarget.checked)}
                />
                <span class="poll-choices__mark">
                    {#if poll.multiple}
                        <Check size={14} strokeWidth={3} aria-hidden="true" />
                    {:else}
                        <span class="poll-choices__dot"></span>
                    {/if}
                </span>
            </span>
            <span class="poll-choices__title">
                <EmojiText text={option.title} emojis={poll.emojis} />
            </span>
        </label>
    {/each}
    {/key}
</fieldset>

<style>
@layer components {
    .poll-choices {
        display: grid;
        gap: 0.375rem;
        min-inline-size: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }

    .poll-choices__option {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-block-size: var(--size-target);
        padding: var(--space-2) var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &:has(:focus-visible) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }

        &:has([aria-disabled="true"]) {
            cursor: default;
        }

        @media (hover: hover) {
            &:not(:has([aria-disabled="true"])):hover {
                background: var(--hover);
            }
        }

        &:not(:has([aria-disabled="true"])):active {
            background: var(--press);
        }
    }

    .poll-choices__box {
        position: relative;
        display: inline-grid;
        flex: none;
    }

    /* The look of `checkbox.svelte`, which a radio shares. */
    .poll-choices__input {
        box-sizing: border-box;
        inline-size: 20px;
        block-size: 20px;
        margin: 0;
        border: 2px solid var(--muted);
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--surface);
        cursor: inherit;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out);

        &[type="checkbox"] {
            border-radius: var(--radius-xs);
        }

        &:checked {
            border-color: transparent;
            background: var(--accent);
        }

        /* The row has the ring. */
        &:focus-visible {
            outline: none;
        }
    }

    .poll-choices__mark {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: var(--on-accent);
        opacity: 0;
        clip-path: inset(0 100% 0 0);
        pointer-events: none;
        transition:
            opacity var(--duration-exit) var(--ease-out),
            clip-path 0s linear var(--duration-exit);
    }

    .poll-choices__input:checked + .poll-choices__mark {
        opacity: 1;
        clip-path: inset(0);
        transition:
            opacity var(--duration-fast) var(--ease-out),
            clip-path var(--duration-base) var(--ease-out);
    }

    .poll-choices__dot {
        inline-size: 8px;
        block-size: 8px;
        border-radius: var(--radius-pill);
        background: currentColor;
    }

    .poll-choices__title {
        min-inline-size: 0;
        overflow-wrap: anywhere;
    }

    /* Forced colors drop the fill and the dot, so the system draws the controls. */
    @media (forced-colors: active) {
        .poll-choices__input {
            appearance: auto;
        }

        .poll-choices__mark {
            display: none;
        }
    }
}
</style>
