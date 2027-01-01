<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../api/mod.ts";
import { brandIcon } from "./brand.ts";

type Props = HTMLAttributes<HTMLElement> & {
    instance: Instance | undefined;
    /** `large` is for where the mark opens a page. */
    size?: "large";
};

let { instance, size, class: className, ...rest }: Props = $props();

// The instance, not the URL, so its next load tries the icon again.
let failed = $state.raw<Instance>();

const icon = $derived(
    instance === undefined || instance === failed ? undefined : brandIcon(instance.icon),
);
const initial = $derived(Array.from(instance?.title ?? "Verso")[0]?.toUpperCase());
const classes = $derived(["brand-mark", size === "large" && "brand-mark--large", className]);
</script>

{#if icon !== undefined}
    <img {...rest} class={classes} src={icon} alt="" onerror={() => failed = instance} />
{:else}
    <span {...rest} class={[classes, "brand-mark--letter"]} aria-hidden="true">{initial}</span>
{/if}

<style>
@layer components {
    .brand-mark {
        display: flex;
        flex: none;
        width: var(--size-avatar);
        height: var(--size-avatar);
        border-radius: var(--radius-md);
        object-fit: cover;

        &.brand-mark--large {
            width: 56px;
            height: 56px;
            border-radius: var(--radius-lg);
        }
    }

    .brand-mark--letter {
        align-items: center;
        justify-content: center;
        /* Forced colors draw it, as they drop the fill. */
        border: var(--line) solid transparent;
        background: var(--here);
        color: var(--on-here);
    }
}
</style>
