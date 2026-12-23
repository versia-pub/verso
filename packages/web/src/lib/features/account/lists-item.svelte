<script lang="ts">
import ListPlus from "@lucide/svelte/icons/list-plus";
import type { ComponentProps } from "svelte";
import { MenuItem } from "../../ui/menu/mod.ts";
import type { ListsChoice } from "../profile/profile-menu.ts";

type Props = Omit<ComponentProps<typeof MenuItem>, "children" | "onclick"> & {
    choice: ListsChoice;
    /** Called when it is picked while enabled. */
    onopen: () => void;
};

let { choice, onopen, ...rest }: Props = $props();

const id = $props.id();
</script>

<MenuItem
    {...rest}
    aria-disabled={choice.enabled ? undefined : "true"}
    aria-describedby={choice.hint === undefined ? undefined : `${id}-hint`}
    data-keep-open={choice.enabled ? "" : undefined}
    onclick={() => {
        if (choice.enabled) onopen();
    }}
>
    <ListPlus size={20} aria-hidden="true" />
    <span class="lists-item__text">
        {choice.label}
        {#if choice.hint !== undefined}
            <span class="lists-item__hint" id="{id}-hint" aria-hidden="true">{choice.hint}</span>
        {/if}
    </span>
</MenuItem>

<style>
@layer components {
    .lists-item__text {
        display: grid;
        min-inline-size: 0;
    }

    .lists-item__hint {
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 400;
    }
}
</style>
