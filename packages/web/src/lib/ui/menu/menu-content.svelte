<script lang="ts">
import type { ComponentProps } from "svelte";
import PopoverMenu from "../popover-menu.svelte";
import { useMenu } from "./menu-context.ts";
import { type Orientation, rove } from "../roving.ts";

type Props = Omit<ComponentProps<typeof PopoverMenu>, "id" | "anchor" | "atPoint" | "role"> & {
    /** Which arrow keys move between the items. */
    orientation?: Orientation;
};

let { orientation = "vertical", ontoggle, onkeydown, children, ...rest }: Props = $props();

const menu = useMenu();

const items = (content: HTMLElement): HTMLElement[] => [
    ...content.querySelectorAll<HTMLElement>("[data-menu-item]"),
];

const onToggle: typeof ontoggle = (event) => {
    const open = event.newState === "open";
    menu.setOpen(open);
    if (open) {
        const all = items(event.currentTarget);
        const first = all.find((item) => item.getAttribute("aria-checked") === "true") ?? all[0];
        // With no items the panel takes it, so Tab starts at its first control.
        (first ?? event.currentTarget).focus();
    }
    ontoggle?.(event);
};

const onKeyDown: typeof onkeydown = (event) => {
    const { currentTarget } = event;

    // Safari doesn't focus a clicked button, so closing a popover can't be trusted to restore focus.
    if (menu.role === "menu" && event.key === "Tab") {
        menu.focusTrigger();
        currentTarget.hidePopover();
    } else if (menu.role === "menu" && event.key === "Escape") {
        // Moving focus closes a sheet, so the browser would give this Escape to the dialog under it.
        event.preventDefault();
        menu.focusTrigger();
        currentTarget.hidePopover();
    }

    onkeydown?.(event);
};
</script>

<PopoverMenu
    {...rest}
    id={menu.id}
    anchor={menu.anchor}
    atPoint={menu.atPoint}
    role={menu.role}
    tabindex={-1}
    aria-orientation={orientation === "horizontal" && menu.role === "menu" ? "horizontal" : undefined}
    ontoggle={onToggle}
    onkeydown={onKeyDown}
    {@attach rove("[data-menu-item]", orientation)}
>
    {@render children()}
</PopoverMenu>

<style>
@layer components {
    /* The panel is focused only to start the Tab order: it isn't a control. */
    :global(.popover-menu:focus) {
        outline: none;
    }
}
</style>
