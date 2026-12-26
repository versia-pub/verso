<script lang="ts">
type Props = {
    /** The address typed. */
    value: string;
    /** Whether the address was refused. */
    invalid: boolean;
    /** Called when the address is typed. */
    onInput: () => void;
    /** Called when Enter is pressed. */
    apply: () => void;
    /** Called when Escape is pressed. */
    cancel: () => void;
};

let { value = $bindable(), invalid, onInput, apply, cancel }: Props = $props();

const id = $props.id();
let field = $state<HTMLInputElement>();

$effect(() => field?.focus());
</script>

<div class="link-field">
    <input
        bind:this={field}
        bind:value
        class="link-field__input"
        type="url"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        placeholder="https://"
        aria-label="Link address"
        aria-invalid={invalid}
        aria-describedby="{id}-error"
        oninput={onInput}
        onkeydown={(event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                apply();
            } else if (event.key === "Escape") {
                event.preventDefault();
                cancel();
            }
        }}
    />
    <p id="{id}-error" class="link-field__error" role="status">
        {#if invalid}Use an address that starts with https://, http:// or mailto:{/if}
    </p>
</div>

<style>
@layer components {
    .link-field {
        padding: var(--space-1);
    }

    .link-field__input {
        --edge: var(--on-inverse);

        box-sizing: border-box;
        width: min(20rem, calc(100vw - 2 * var(--space-5)));
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-md);
        background: transparent;
        color: inherit;

        &::placeholder {
            color: inherit;
            opacity: 0.7;
        }

        &[aria-invalid="true"] {
            --edge: var(--accent);
        }

        &:focus-visible {
            outline-color: var(--on-inverse);
        }
    }

    .link-field__error {
        margin: var(--space-1) 0 0;
        font-size: var(--text-sm);

        &:empty {
            display: none;
        }
    }
}
</style>
