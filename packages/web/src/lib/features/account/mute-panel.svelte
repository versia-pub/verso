<script lang="ts">
import type { AccountMute } from "../../api/mod.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import MenuPanel from "../../ui/menu/menu-panel.svelte";
import Select from "../../ui/select.svelte";
import { MUTE_DURATIONS } from "../profile/profile-menu.ts";

type Props = {
    /** Like `@bob`. */
    handle: string;
    /** The "Mute…" item. */
    opener: () => HTMLElement | undefined;
    oncancel: () => void;
    onmute: (mute: AccountMute) => void;
};

let { handle, opener, oncancel, onmute }: Props = $props();

const id = $props.id();

let notifications = $state(true);
// 0 lasts until it is undone.
let seconds = $state(0);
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
        <Button variant="strong" onclick={() => onmute({ notifications, duration: seconds })}>
            Mute
        </Button>
    {/snippet}
</MenuPanel>
