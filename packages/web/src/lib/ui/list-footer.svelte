<script lang="ts">
import type { Snippet } from "svelte";
import ListEnd from "./list-end.svelte";
import ListMore from "./list-more.svelte";
import ListNotice from "./list-notice.svelte";
import { keepFocus } from "./keep-focus.ts";

type Props = {
    /** Says a page couldn't be loaded, or is `undefined` when none failed. */
    error: string | undefined;
    /** Tries the failed page again. */
    onretry: () => void;
    /** Whether the list has ended. */
    done: boolean;
    loading: boolean;
    /** Gets the next page. */
    onload: () => void;
    /** The label of the Load more button. */
    label: string;
    /** Whether coming near the end loads the next page by itself. */
    watch: boolean;
    /** Replaces "You're all caught up.". */
    end?: Snippet;
    /** The end text, which code can focus. */
    endElement?: HTMLElement;
};

let {
    error,
    onretry,
    done,
    loading,
    onload,
    label,
    watch,
    end,
    endElement = $bindable(),
}: Props = $props();

let footer = $state<HTMLElement>();

// Focus follows whichever part shows now.
const target = (): HTMLElement | undefined =>
    footer?.querySelector<HTMLElement>("button, a, .list-end") ?? undefined;
</script>

<div bind:this={footer}>
    {#if error !== undefined}
        <div class="list-footer__error" {@attach keepFocus(target)}>
            <ListNotice message={error} action="Retry" onaction={onretry} alert />
        </div>
    {:else if done}
        <div {@attach keepFocus(target)}>
            <ListEnd bind:element={endElement} children={end} />
        </div>
    {:else}
        <div {@attach keepFocus(target)}>
            <ListMore {onload} {loading} {label} {watch} />
        </div>
    {/if}
</div>

<style>
@layer components {
    .list-footer__error {
        padding-inline: var(--post-inset);
    }
}
</style>
