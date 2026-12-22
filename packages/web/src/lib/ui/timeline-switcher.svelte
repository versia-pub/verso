<script lang="ts">
import type { HTMLButtonAttributes } from "svelte/elements";
import { timelineEntries, visibleTimelines } from "../routes/timelines.ts";
import { useApp } from "./app-context.ts";
import { Menu, MenuContent, MenuItem } from "./menu/mod.ts";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLButtonAttributes & {
    /** The href of the current timeline. */
    current: string;
};

let { current, class: className, ...rest }: Props = $props();

const app = useApp();

const entries = $derived(visibleTimelines(app.session.expectsSignedIn));
const label = $derived(timelineEntries.find(({ href }) => href === current)?.label);

// A link to the timeline on screen only closes the menu, as `/` shows Local to a signed-out visitor.
const stay = (event: MouseEvent): void => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
};
</script>

<Menu>
    {#snippet children(trigger)}
        <button
            {...rest}
            {...trigger}
            type="button"
            class={["timeline-switcher", className]}
            aria-label="Timeline: {label}"
        >
            <span>{label}</span>
            <NavIcon icon="chevron-down" />
        </button>

        <MenuContent placement="below" aria-label="Timelines">
            {#each entries as entry (entry.href)}
                <MenuItem
                    href={entry.href}
                    checked={entry.href === current}
                    description={entry.description}
                    onclick={entry.href === current ? stay : undefined}
                >
                    {#snippet icon()}
                        <NavIcon icon={entry.icon} />
                    {/snippet}
                    {entry.label}
                </MenuItem>
            {/each}
        </MenuContent>
    {/snippet}
</Menu>

<style>
@layer components {
    .timeline-switcher {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        line-height: var(--leading-tight);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background-color: var(--hover);
        }

        & :global(svg) {
            flex: none;
        }
    }

    @media (hover: hover) {
        .timeline-switcher:hover {
            background-color: var(--hover);
        }
    }

    .timeline-switcher:active {
        background-color: var(--press);
    }
}
</style>
