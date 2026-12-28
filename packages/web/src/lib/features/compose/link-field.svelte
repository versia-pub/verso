<script lang="ts">
import ErrorText from "../../ui/error-text.svelte";

type Props = {
    /** The address typed. */
    value: string;
    /** Whether the address was refused. */
    invalid: boolean;
    /** Called when the address is typed. */
    onInput: () => void;
    /** Called when Enter is pressed. */
    apply: () => void;
    /** Called when Escape or Shift+Tab is pressed. */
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
        class="input"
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
            } else if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey)) {
                event.preventDefault();
                cancel();
            } else if (event.key === "k" && (event.ctrlKey || event.metaKey)) {
                // The browser's own shortcut would move focus away and lose the address.
                event.preventDefault();
            }
        }}
    />
    <ErrorText
        id="{id}-error"
        class="link-field__error"
        role="status"
        text={invalid ? "Start with https://, http:// or mailto:" : undefined}
    />
</div>

<style>
@layer components {
    .link-field {
        padding: var(--space-1);
    }

    .link-field :global(.link-field__error) {
        padding-inline: var(--space-3);

        &:not(:empty) {
            margin-block-start: var(--space-1);
        }
    }
}
</style>
