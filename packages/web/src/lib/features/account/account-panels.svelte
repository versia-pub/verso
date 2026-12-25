<script lang="ts">
import type { ComponentProps } from "svelte";
import { ConfirmPanel } from "../../ui/menu/mod.ts";
import ListsPanel from "./lists-panel.svelte";
import MutePanel from "./mute-panel.svelte";

type Panel = "lists" | "mute" | "block";

type Props = {
    /** The one that shows. */
    panel: Panel;
    /** From `listsOf`. The lists panel is empty without it. */
    membership: ComponentProps<typeof ListsPanel>["membership"] | undefined;
    /** Like `@bob`. */
    handle: string;
    /** The menu item that opens each panel. */
    rows: Readonly<Partial<Record<Panel, HTMLElement>>>;
    onback: () => void;
    onmute: ComponentProps<typeof MutePanel>["onmute"];
    onblock: () => void;
};

let { panel, membership, handle, rows, onback, onmute, onblock }: Props = $props();
</script>

{#if panel === "lists"}
    {#if membership !== undefined}
        <ListsPanel {membership} {handle} opener={() => rows.lists} {onback} />
    {/if}
{:else if panel === "mute"}
    <MutePanel {handle} opener={() => rows.mute} oncancel={onback} {onmute} />
{:else}
    <ConfirmPanel
    title="Block {handle}?"
    description="They won't be able to follow you or see your posts, and you'll stop following each other."
    label="Block"
    opener={() => rows.block}
    oncancel={onback}
    onconfirm={onblock}
/>
{/if}
