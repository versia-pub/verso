<script lang="ts">
import type { ComponentProps } from "svelte";
import Button from "../button.svelte";
import { useMenu } from "./menu-context.ts";

type Props = Omit<ComponentProps<typeof Button>, "variant" | "style"> & {
    variant?: "icon" | "icon-soft";
};

let { variant = "icon-soft", children, ...rest }: Props = $props();

const menu = useMenu();
</script>

<Button
    {...menu.trigger}
    {...rest}
    {variant}
    popovertarget={menu.trigger.popovertarget}
>
    {@render children()}
</Button>
