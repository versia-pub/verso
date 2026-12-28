<!--
@component
The form for a new list's name. The button that sends it is in the dialog's foot.
-->
<script lang="ts">
import { listTitleLimit } from "../../api/mod.ts";
import ErrorText from "../../ui/error-text.svelte";

type Props = {
    /** The form's, for its button's `form`. */
    id: string;
    value: string;
    sending: boolean;
    /** Gets the name, without the spaces around it. */
    onSubmit: (name: string) => void;
};

let { id, value = $bindable(), sending, onSubmit }: Props = $props();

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

<form {id} novalidate onsubmit={submit}>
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
</form>
