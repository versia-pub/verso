<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLButtonAttributes } from "svelte/elements";
import { useMenu } from "./menu-context.ts";

type Props = HTMLButtonAttributes & {
    /** What is in the button, like an icon. */
    children: Snippet;
};

let { children, class: className, ...rest }: Props = $props();

const menu = useMenu();
</script>

<button
    type="button"
    aria-haspopup={menu.role}
    aria-expanded={menu.open}
    {...rest}
    class={["menu-trigger", className]}
    popovertarget={menu.id}
    style:anchor-name={menu.anchor}
>
    {@render children()}
</button>

<style>
@layer components {
    .menu-trigger {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--soft);
        color: var(--text);
        cursor: pointer;
        transition: scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background: var(--accent-soft);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }
    }

    @media (hover: hover) {
        .menu-trigger:not([aria-expanded="true"]):hover {
            filter: brightness(0.96);
        }
    }
}
</style>
