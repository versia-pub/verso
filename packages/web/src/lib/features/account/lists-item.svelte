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
</script>

<MenuItem
    {...rest}
    aria-disabled={choice.enabled ? undefined : "true"}
    description={choice.hint}
    data-keep-open={choice.enabled ? "" : undefined}
    onclick={() => {
        if (choice.enabled) onopen();
    }}
>
    {#snippet icon()}
        <ListPlus size={20} aria-hidden="true" />
    {/snippet}
    {choice.label}
</MenuItem>
