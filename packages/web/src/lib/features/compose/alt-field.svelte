<script lang="ts">
import { characterCount, clippedTo } from "./alt-text.ts";

type Props = {
    /** The id of the textarea. */
    id: string;
    /** Names the textarea, like "Description of image 2". */
    label: string;
    /** The description. */
    value: string;
    /** The most characters a description can have, if the instance says. */
    limit?: number;
    /** Called with the text after each change. */
    onChange: (value: string) => void;
};

let { id, label, value, limit, onChange }: Props = $props();

let input = $state<HTMLTextAreaElement>();

/** Puts the cursor at the end of the text. */
export const focus = (): void => {
    input?.focus();
    input?.setSelectionRange(value.length, value.length);
};
</script>

<div class="alt-field">
    <textarea
        {id}
        bind:this={input}
        class="alt-field__input"
        rows="4"
        aria-label={label}
        {value}
        oninput={(event) => {
            const typed = event.currentTarget.value;
            const text = limit === undefined ? typed : clippedTo(typed, limit);
            // When text is cut the value may stay as it was, so nothing else would redraw the field.
            event.currentTarget.value = text;
            onChange(text);
        }}
    ></textarea>
    {#if limit !== undefined}
        <p class="alt-field__count">{characterCount(value)} / {limit}</p>
    {/if}
</div>

<style>
@layer components {
    .alt-field {
        display: grid;
        gap: var(--space-1);
    }

    .alt-field__input {
        --alt-field-rows: 4;

        box-sizing: border-box;
        width: 100%;
        min-height: calc(var(--alt-field-rows) * 1lh + 2 * var(--space-2));
        padding: var(--space-2) var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--soft);
        color: var(--text);
        font: inherit;
        field-sizing: content;
        resize: none;

        @media (width >= 43.75em) {
            --alt-field-rows: 8;
        }
    }

    .alt-field__count {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
        text-align: end;
    }
}
</style>
