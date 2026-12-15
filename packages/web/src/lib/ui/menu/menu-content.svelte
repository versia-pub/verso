<script lang="ts">
import type { ComponentProps } from "svelte";
import PopoverMenu from "../popover-menu.svelte";
import { useMenu } from "./menu-context.ts";
import { type Orientation, rove } from "../roving.ts";

type Props = Omit<ComponentProps<typeof PopoverMenu>, "id" | "anchor" | "role"> & {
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
        (all.find((item) => item.getAttribute("aria-checked") === "true") ?? all[0])?.focus();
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
        menu.focusTrigger();
    }

    onkeydown?.(event);
};
</script>

<PopoverMenu
    {...rest}
    id={menu.id}
    anchor={menu.anchor}
    role={menu.role}
    aria-orientation={orientation === "horizontal" && menu.role === "menu" ? "horizontal" : undefined}
    ontoggle={onToggle}
    onkeydown={onKeyDown}
    {@attach rove("[data-menu-item]", orientation)}
>
    {@render children()}
</PopoverMenu>
