<script lang="ts">
import { clippedTo } from "./alt-text.ts";

type Props = {
    /** The description. */
    value: string;
    /** An example of one, shown while the field is empty. */
    placeholder: string;
    /** The id of the text that says more about the field. */
    describedBy: string;
    /** The most characters a description can have, if the instance says. */
    limit?: number;
    /** Called with the text after each change. */
    onChange: (value: string) => void;
};

let { value, placeholder, describedBy, limit, onChange }: Props = $props();

const id = $props.id();

let input = $state<HTMLTextAreaElement>();

/** Puts the cursor at the end of the text. */
export const focus = (): void => {
    input?.focus();
    input?.setSelectionRange(value.length, value.length);
};
</script>

<div class="alt-field">
    <label class="alt-field__label" for={id}>Description</label>
    <textarea
        {id}
        bind:this={input}
        class="input alt-field__input"
        rows="4"
        {placeholder}
        aria-describedby={describedBy}
        {value}
        oninput={(event) => {
            const typed = event.currentTarget.value;
            const text = limit === undefined ? typed : clippedTo(typed, limit);
            // When text is cut the value may stay as it was, so nothing else would redraw the field.
            event.currentTarget.value = text;
            onChange(text);
        }}
    ></textarea>
</div>

<style>
@layer components {
    .alt-field {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
        gap: var(--space-2);
    }

    .alt-field__label {
        font-size: var(--text-meta);
        font-weight: 600;
        line-height: 1.25rem;
    }

    .alt-field__input {
        --alt-field-frame: calc(2 * var(--space-3) + 2px);

        min-block-size: calc(var(--alt-field-rows, 4) * 1lh + var(--alt-field-frame));
        max-block-size: calc(var(--alt-field-max-rows, 8) * 1lh + var(--alt-field-frame));
        padding: var(--space-3) var(--space-4);
        field-sizing: content;
        resize: none;
        overscroll-behavior: contain;

        /* One ring, in place of the border. */
        &:focus-visible {
            border-color: transparent;
            outline: 2px solid var(--focus-ring);
            outline-offset: -2px;
        }

        /* It takes the column's free height, and its text scrolls inside. */
        @media (width >= 43.75em) {
            flex: 1 1 0;
            min-block-size: calc(var(--alt-field-rows, 3) * 1lh + var(--alt-field-frame));
            max-block-size: none;
            field-sizing: fixed;
        }
    }
}
</style>
