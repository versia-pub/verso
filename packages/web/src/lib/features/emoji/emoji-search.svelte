<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import X from "@lucide/svelte/icons/x";
import Button from "../../ui/button.svelte";

type Props = {
    value: string;
    /** The id of the grid the field moves through. */
    controls: string;
    /** The id of the cell with the cursor. */
    activeId: string | undefined;
    field?: HTMLInputElement;
    onInput: (value: string) => void;
    onKeyDown: (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => void;
};

let { value, controls, activeId, field = $bindable(), onInput, onKeyDown }: Props = $props();
</script>

<div class="emoji-search">
    <Search class="emoji-search__icon" size={20} aria-hidden="true" />
    <input
        bind:this={field}
        class="input emoji-search__field"
        type="search"
        dir="auto"
        placeholder="Search emoji"
        aria-label="Search emoji"
        aria-controls={controls}
        aria-activedescendant={activeId}
        autocomplete="off"
        spellcheck="false"
        {value}
        oninput={(event) => onInput(event.currentTarget.value)}
        onkeydown={onKeyDown}
    />
    {#if value !== ""}
        <Button
            variant="icon"
            class="emoji-search__clear"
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
    .emoji-search {
        position: relative;
        flex: none;
        padding: var(--space-2) var(--emoji-box-inset);
    }

    .emoji-search > :global(.emoji-search__icon) {
        position: absolute;
        inset-block: 0;
        inset-inline-start: calc(var(--emoji-box-inset) + var(--space-2));
        margin-block: auto;
        color: var(--muted);
        pointer-events: none;
    }

    .emoji-search__field {
        padding-inline: calc(var(--space-3) + 20px + var(--space-2)) var(--size-target);
    }

    .emoji-search > :global(.emoji-search__clear) {
        position: absolute;
        inset-block: 0;
        inset-inline-end: var(--emoji-box-inset);
        margin-block: auto;

        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }
}
</style>
