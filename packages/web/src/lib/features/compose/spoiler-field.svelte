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
    .spoiler-field__input {
        box-sizing: border-box;
        width: 100%;
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--soft);
        color: var(--text);

        &::placeholder {
            color: var(--muted);
        }
    }
}
</style>
