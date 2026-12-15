<script lang="ts">
import type { ComponentProps } from "svelte";
import PopoverMenu from "../popover-menu.svelte";
import { useMenu } from "./menu-context.ts";
import { nextIndex, type Orientation } from "../roving.ts";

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
    const { target, currentTarget } = event;

    // Safari doesn't focus a clicked button, so closing a popover can't be trusted to restore focus.
    if (menu.role === "menu" && event.key === "Tab") {
        menu.focusTrigger();
        currentTarget.hidePopover();
    } else if (menu.role === "menu" && event.key === "Escape") {
        menu.focusTrigger();
    }

    if (target instanceof HTMLElement && target.matches("[data-menu-item]")) {
        const all = items(currentTarget);
        const next = nextIndex(all.indexOf(target), all.length, event.key, orientation);

        if (next !== undefined) {
            event.preventDefault();
            all[next].focus();
        }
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
>
    {@render children()}
</PopoverMenu>
