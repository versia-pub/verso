<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import X from "@lucide/svelte/icons/x";
import type { HTMLInputAttributes } from "svelte/elements";
import Button from "./button.svelte";

type Props = Omit<HTMLInputAttributes, "class" | "type" | "value" | "oninput" | "placeholder"> & {
    value: string;
    /** Names the field, and shows in it while it is empty. */
    label: string;
    field?: HTMLInputElement;
    onInput: (value: string) => void;
};

let { value, label, field = $bindable(), onInput, ...rest }: Props = $props();
</script>

<div class="search-box">
    <Search class="search-box__icon" size={20} aria-hidden="true" />
    <input
        dir="auto"
        autocomplete="off"
        spellcheck="false"
        {...rest}
        bind:this={field}
        class="input search-box__field"
        type="search"
        placeholder={label}
        aria-label={label}
        {value}
        oninput={(event) => onInput(event.currentTarget.value)}
    />
    {#if value !== ""}
        <Button
            variant="icon"
            class="search-box__clear"
            aria-label="Clear"
            onmousedown={(event) => event.preventDefault()}
            onclick={() => {
                onInput("");
                // A keyboard press would otherwise lose focus with the button.
                field?.focus();
            }}
        >
            <X size={20} aria-hidden="true" />
        </Button>
    {/if}
</div>

<style>
@layer components {
    .search-box {
        position: relative;
    }

    .search-box > :global(.search-box__icon) {
        position: absolute;
        inset-block: 0;
        inset-inline-start: var(--space-2);
        margin-block: auto;
        color: var(--muted);
        pointer-events: none;
    }

    .search-box__field {
        padding-inline-start: calc(var(--space-3) + 20px + var(--space-2));
        text-overflow: ellipsis;

        &:not(:placeholder-shown) {
            padding-inline-end: var(--size-target);
        }
    }

    .search-box > :global(.search-box__clear) {
        --button-size: var(--size-target);

        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        margin-block: auto;

        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }
}
</style>
