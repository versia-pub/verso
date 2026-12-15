<script lang="ts">
import type { ComponentProps } from "svelte";
import Button from "../button.svelte";
import { useMenu } from "./menu-context.ts";

type Props = Omit<ComponentProps<typeof Button>, "variant"> & {
    variant?: "icon" | "icon-soft";
};

let { variant = "icon-soft", children, ...rest }: Props = $props();

const menu = useMenu();
</script>

<Button
    aria-haspopup={menu.role}
    aria-expanded={menu.open}
    {...rest}
    {variant}
    popovertarget={menu.id}
    style="anchor-name: {menu.anchor}"
>
    {@render children()}
</Button>
