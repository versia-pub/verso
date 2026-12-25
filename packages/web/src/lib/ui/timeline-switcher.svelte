<script lang="ts">
import type { HTMLButtonAttributes } from "svelte/elements";
import { timelineName } from "../features/lists/names.ts";
import { timelineLabel, visibleTimelines } from "../routes/timelines.ts";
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
const label = $derived(timelineName(current, app.lists));
// A list's title can be any length, unlike a timeline's label, which large text may widen instead.
const cut = $derived(timelineLabel(current) === undefined);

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
            class={["timeline-switcher", cut && "timeline-switcher--cut", className]}
            aria-label="Timeline: {label}"
        >
            <span class="timeline-switcher__label" dir="auto">{label}</span>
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

        /* One line, so a long title leaves the bar's other buttons their room. */
        &.timeline-switcher--cut {
            min-inline-size: 0;
            max-inline-size: 100%;

            & .timeline-switcher__label {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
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
