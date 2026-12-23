<script lang="ts">
import { flushSync, type Snippet } from "svelte";
import { type Attachment, createAttachmentKey } from "svelte/attachments";
import { type MenuRole, type MenuTriggerProps, setMenu } from "./menu-context.ts";

type Props = {
    /** `dialog` for content that holds more than items, like a form. */
    role?: MenuRole;
    /** Receives the props to spread on the button that opens the menu. */
    children: Snippet<[MenuTriggerProps]>;
};

let { role = "menu", children }: Props = $props();

const uid = $props.id();
const id = `${uid}-menu`;
const anchor = `--menu-${uid.replaceAll(/[^a-z0-9]/gi, "")}`;

let open = $state(false);
let atPoint = $state(false);
let pointElement = $state<HTMLSpanElement>();
let triggerElement: HTMLElement | undefined;

const track: Attachment<HTMLElement> = (element) => {
    triggerElement = element;
    // It runs before `popovertarget` opens the content, which goes back to the button. An open one
    // stays where it is while it closes.
    const toButton = (): void => {
        if (!open) atPoint = false;
    };
    element.addEventListener("click", toButton);

    return () => {
        element.removeEventListener("click", toButton);
        if (triggerElement === element) triggerElement = undefined;
    };
};

/** Opens the content at a point of the viewport, or moves it there, scrolling with the menu. */
export const openAt = (x: number, y: number): void => {
    const content = document.getElementById(id);
    if (content === null) return;

    if (content.matches(":popover-open")) content.hidePopover();
    // The popover gives focus back to what had it, so it goes to the button.
    triggerElement?.focus({ preventScroll: true });
    flushSync(() => atPoint = true);
    if (pointElement === undefined) return;

    // Measured at the offset parent's corner, to place it relative to that.
    pointElement.style.left = "0";
    pointElement.style.top = "0";
    const corner = pointElement.getBoundingClientRect();
    pointElement.style.left = `${x - corner.left}px`;
    pointElement.style.top = `${y - corner.top}px`;
    content.showPopover();
};

const trigger: MenuTriggerProps = {
    popovertarget: id,
    get "aria-haspopup"() {
        return role;
    },
    get "aria-expanded"() {
        return open;
    },
    style: `anchor-name: ${anchor}`,
    [createAttachmentKey()]: track,
};

setMenu({
    id,
    get anchor() {
        return atPoint ? `${anchor}-point` : anchor;
    },
    get atPoint() {
        return atPoint;
    },
    get role() {
        return role;
    },
    trigger,
    setOpen: (value) => {
        open = value;
    },
    focusTrigger: () => triggerElement?.focus(),
});
</script>

{@render children(trigger)}
{#if atPoint}
    <span class="menu__point" style="anchor-name: {anchor}-point" bind:this={pointElement}></span>
{/if}

<style>
@layer components {
    .menu__point {
        position: absolute;
    }
}
</style>
