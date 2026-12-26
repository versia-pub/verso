<script lang="ts">
type Props = {
    /** The content warning. */
    value: string;
    /** Called with the text after each change. */
    onChange: (value: string) => void;
};

let { value, onChange }: Props = $props();

const id = $props.id();
let field = $state<HTMLInputElement>();

/** Puts the cursor in the field. */
export const focus = (): void => field?.focus();
</script>

<div class="spoiler-field">
    <label class="visually-hidden" for="{id}-input">Content warning</label>
    <input
        bind:this={field}
        id="{id}-input"
        class="spoiler-field__input"
        type="text"
        autocomplete="off"
        placeholder="What's this post about?"
        {value}
        oninput={(event) => onChange(event.currentTarget.value)}
    />
</div>

<style>
@layer components {
    .spoiler-field {
        display: flex;
        align-items: center;
        border-block-end: var(--line) solid var(--border);
        color: var(--muted);

        &:focus-within {
            border-block-end-color: var(--muted);
        }
    }

    .spoiler-field__input {
        box-sizing: border-box;
        flex: 1;
        min-width: 0;
        min-height: var(--size-target);
        padding: 0;
        border: 0;
        outline: none;
        background: transparent;
        color: var(--text);
        font: inherit;

        @media (width >= 43.75em) {
            font-size: var(--text-md);
            line-height: 1.5;
        }

        /* Below 16px iOS zooms the page on focus. */
        @media (width < 43.75em) {
            font-size: var(--text-md);
        }

        &::placeholder {
            color: var(--muted);
        }
    }
}
</style>
