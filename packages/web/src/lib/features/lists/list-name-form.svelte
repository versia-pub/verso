<!--
@component
The field for a new list's name, with Cancel and the button that makes it.
-->
<script lang="ts">
import { listTitleLimit } from "../../api/mod.ts";
import Button from "../../ui/button.svelte";
import ErrorText from "../../ui/error-text.svelte";

type Props = {
    value: string;
    /** What the button that sends says. */
    action: string;
    sending: boolean;
    /** Gets the name, without the spaces around it. */
    onSubmit: (name: string) => void;
    onCancel: () => void;
};

let {
    value = $bindable(),
    action,
    sending,
    onSubmit,
    onCancel,
}: Props = $props();

const id = $props.id();

let field = $state<HTMLInputElement>();
/** Whether a blank name was sent. */
let tried = $state(false);

const blank = $derived(value.trim() === "");
const problem = $derived(tried && blank);

export const focus = (): void => field?.focus();

const submit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (sending) return;

    if (blank) {
        tried = true;
        focus();

        return;
    }

    onSubmit(value.trim());
};
</script>

<form class="list-name-form" novalidate
    onsubmit={submit}>
    <div class="field">
        <label class="field__label" for="{id}-name">Name</label>
        <input
            bind:this={field}
            bind:value
            id="{id}-name"
            class="input"
            dir="auto"
            autocomplete="off"
            maxlength={listTitleLimit}
            aria-invalid={problem}
            aria-describedby={problem ? `${id}-problem` : undefined}
        />
        {#if problem}
            <ErrorText id="{id}-problem" text="Enter a name" />
        {/if}
    </div>
    <div class="list-name-form__actions">
        <Button variant="ghost" onclick={onCancel}>Cancel</Button>
        <Button
            variant="strong"
            type="submit"
            aria-disabled={sending}
        >
            {action}
        </Button>
    </div>
</form>

<style>
@layer components {
    .list-name-form {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
    }

    .list-name-form__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
        /* With the form's gap, clear of the field's focus ring. */
        margin-block-start: var(--space-2);
    }
}
</style>
