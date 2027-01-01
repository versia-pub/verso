<!-- The React button's popover: the emoji picker, loaded when first opened. -->
<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { failedToLoad } from "../../ui/failed-to-load.ts";
import { useMenu } from "../../ui/menu/menu-context.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import EmojiPanel from "../emoji/emoji-panel.svelte";
import type EmojiPicker from "../emoji/emoji-picker.svelte";
import { reactOf } from "./app-status.ts";
import { reactionEmojiOf } from "./reaction-emoji.ts";

type Props = {
    /** The post reacted to, or a boost of it. */
    status: Status;
};

let { status }: Props = $props();

const app = useApp();
const menu = useMenu();

let panel = $state<ReturnType<typeof EmojiPanel>>();
let Picker = $state.raw<typeof EmojiPicker>();
let open = $state(false);
let loading = false;

const load = async (): Promise<void> => {
    Picker = (await import("../emoji/emoji-picker.svelte")).default;
};

const loadFirst = async (): Promise<void> => {
    if (loading) return;

    loading = true;
    try {
        await load();
    } catch {
        if (open) close();
        failedToLoad({
            failure: "Couldn’t open the emoji picker",
            load,
            toasts: app.toasts,
            opener: null,
            again: () => {
                if (!open) panel?.show();
            },
        });
    } finally {
        loading = false;
    }
};

const setOpen = (value: boolean): void => {
    open = value;
    menu.setOpen(value);
    if (!value || Picker !== undefined) return;

    panel?.focus();
    void loadFirst();
};

const pick = (picked: Emoji): void => {
    app.emoji.use(picked);
    reactOf(app)?.(status, reactionEmojiOf(picked), true);
};

// Safari doesn't focus a clicked button, so closing the popover can't be trusted to restore focus.
const close = (): void => {
    menu.focusTrigger();
    panel?.hide();
};

const onKeyDown = (event: KeyboardEvent): void => {
    // The search field and the skin tone menu handle their own.
    if (event.key !== "Escape" || event.defaultPrevented) return;

    event.preventDefault();
    close();
};
</script>

<EmojiPanel
    bind:this={panel}
    id={menu.id}
    anchor={menu.anchor}
    label="Add a reaction"
    bind:open={() => open, setOpen}
    onkeydown={onKeyDown}
>
    {#if Picker === undefined}
        <p class="reaction-picker__loading">Loading emoji…</p>
    {:else}
        <Picker
            emoji={app.emoji}
            id={menu.id}
            {open}
            onPick={pick}
            onClose={close}
            focusPanel={() => panel?.focus()}
        />
    {/if}
</EmojiPanel>

<style>
@layer components {
    .reaction-picker__loading {
        display: grid;
        flex: 1;
        place-content: center;
        margin: 0;
        padding: var(--space-4);
        color: var(--muted);
        text-align: center;
    }
}
</style>
