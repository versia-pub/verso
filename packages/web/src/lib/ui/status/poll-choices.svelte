<script lang="ts">
import type { Poll } from "../../api/mod.ts";
import ChoiceMark from "../choice-mark.svelte";
import EmojiText from "./emoji-text.svelte";
import "./poll-option.css";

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
        <label class="poll-option poll-choices__option">
            <!-- `disabled` would drop focus, so a busy input cancels the click instead. -->
            <ChoiceMark
                type={poll.multiple ? "checkbox" : "radio"}
                name="{id}-choice"
                checked={chosen.includes(index)}
                aria-disabled={busy || undefined}
                onclick={(event) => {
                    if (busy) event.preventDefault();
                }}
                onchange={(event) => choose(index, event.currentTarget.checked)}
            />
            <span class="poll-option__text">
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
        gap: var(--space-1);
        min-inline-size: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }

    .poll-choices__option {
        --edge: var(--control-border);

        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out),
            box-shadow var(--duration-fast) var(--ease-out);

        &:has(:global(:focus-visible)) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }

        &:has(:global([aria-disabled="true"])) {
            cursor: default;
        }

        @media (hover: hover) {
            &:not(:has(:global([aria-disabled="true"])), :has(:global(:checked))):hover {
                --edge: var(--muted);
            }
        }

        &:not(:has(:global([aria-disabled="true"])), :has(:global(:checked))):active {
            background: var(--press);
        }

        &:has(:global(:checked)) {
            --edge: var(--accent-line);
            background: var(--accent-soft);
        }
    }

    /* The row has the ring. */
    .poll-choices__option :global(.choice-mark__input:focus-visible) {
        outline: none;
    }
}
</style>
