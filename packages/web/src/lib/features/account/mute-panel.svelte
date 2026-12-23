<script lang="ts">
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import MenuPanel from "../../ui/menu/menu-panel.svelte";
import Select from "../../ui/select.svelte";
import { MUTE_DURATIONS } from "../profile/profile-menu.ts";

type Props = {
    /** Like `@bob`. */
    handle: string;
    /** Whether to hide their notifications too. */
    notifications: boolean;
    /** How long it lasts, where 0 is until it is undone. */
    seconds: number;
    /** The "Mute…" item. */
    opener: () => HTMLElement | undefined;
    oncancel: () => void;
    onmute: () => void;
};

let {
    handle,
    notifications = $bindable(),
    seconds = $bindable(),
    opener,
    oncancel,
    onmute,
}: Props = $props();

const id = $props.id();
</script>

<MenuPanel title="Mute {handle}?" description="You won't see their posts. They won't know."
    {opener}>
    <Checkbox checked={notifications} onChange={(value) => notifications = value}>
        Hide notifications too
    </Checkbox>
    <div class="field">
        <label class="field__label" for="{id}-duration">Duration</label>
        <Select
            id="{id}-duration"
            value={seconds}
            onchange={(event) => seconds = Number(event.currentTarget.value)}
        >
            {#each MUTE_DURATIONS as duration (duration.seconds)}
                <option value={duration.seconds}>{duration.label}</option>
            {/each}
        </Select>
    </div>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={oncancel}>Cancel</Button>
        <Button variant="strong" onclick={onmute}>Mute</Button>
    {/snippet}
</MenuPanel>
