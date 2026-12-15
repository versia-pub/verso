<script lang="ts">
import type { ComponentProps } from "svelte";
import PopoverMenu from "../popover-menu.svelte";
import { useMenu } from "./menu-context.ts";
import { nextIndex } from "../roving.ts";

type Props = Omit<ComponentProps<typeof PopoverMenu>, "id" | "anchor" | "role">;

let { ontoggle, onkeydown, children, ...rest }: Props = $props();

const menu = useMenu();

const items = (content: HTMLElement): HTMLElement[] => [
    ...content.querySelectorAll<HTMLElement>("[data-menu-item]"),
];

const onToggle: typeof ontoggle = (event) => {
    const open = event.newState === "open";
    menu.setOpen(open);
    if (open) items(event.currentTarget)[0]?.focus();
    ontoggle?.(event);
};

const onKeyDown: typeof onkeydown = (event) => {
    const { target, currentTarget } = event;

    if (target instanceof HTMLElement && target.matches("[data-menu-item]")) {
        const all = items(currentTarget);
        const next = nextIndex(all.indexOf(target), all.length, event.key, "vertical");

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
    ontoggle={onToggle}
    onkeydown={onKeyDown}
>
    {@render children()}
</PopoverMenu>
