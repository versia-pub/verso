<script lang="ts">
import SearchBox from "../../ui/search-box.svelte";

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
    <SearchBox
        bind:field
        {value}
        label="Search emoji"
        aria-controls={controls}
        aria-activedescendant={activeId}
        {onInput}
        onkeydown={onKeyDown}
    />
</div>

<style>
@layer components {
    .emoji-search {
        flex: none;
        padding: var(--space-2) var(--emoji-box-inset);
    }
}
</style>
