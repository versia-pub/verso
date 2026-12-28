<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import { untrack } from "svelte";
import type { HTMLButtonAttributes } from "svelte/elements";
import { viewerLists } from "../features/lists/access.ts";
import { listHref, timelineName } from "../features/lists/names.ts";
import { timelineLabel, visibleTimelines } from "../routes/timelines.ts";
import { useApp } from "./app-context.ts";
import { Menu, MenuContent, MenuItem, MenuSeparator } from "./menu/mod.ts";
import { hasModifier } from "./modifiers.ts";
import NavIcon from "./nav-icon.svelte";
import ScrollFade from "./scroll-fade.svelte";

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
const myLists = $derived(viewerLists(app));
const lists = $derived(myLists?.lists ?? []);

let button = $state<HTMLButtonElement>();

// The dialog gives focus back to what had it, which the menu's item can't take.
const newList = (): void => {
    button?.focus({ preventScroll: true });
    app.listEditor.open({});
};

// A link to the timeline on screen only closes the menu, as `/` shows Local to a signed-out visitor.
const stay = (event: MouseEvent): void => {
    if (hasModifier(event)) return;

    event.preventDefault();
};

// Again as the menu opens, so lists made elsewhere show.
const load = (): void => void myLists?.task.run();

$effect(() => {
    if (myLists !== undefined) untrack(load);
});
</script>

<Menu>
    {#snippet children(trigger)}
        <button
            bind:this={button}
            {...rest}
            {...trigger}
            type="button"
            class={["title", "timeline-switcher", cut && "timeline-switcher--cut", className]}
            aria-label="Timeline: {label}"
        >
            <span class={{ truncate: cut }} dir="auto">{label}</span>
            <NavIcon icon="chevron-down" />
        </button>

        <MenuContent
            placement="below"
            pinned
            aria-label="Timelines"
            ontoggle={(event) => {
                if (event.newState === "open") load();
            }}
        >
            {#each entries as entry (entry.href)}
                <MenuItem
                    href={entry.href}
                    checked={entry.href === current}
                    description={entry.description}
                    onclick={entry.href === current ? stay : undefined}
                >
                    {#snippet icon()}
                        <NavIcon icon={entry.icon} size={16} />
                    {/snippet}
                    {entry.label}
                </MenuItem>
            {/each}
            {#if lists.length > 0}
                <MenuSeparator />
                <ScrollFade
                    class="timeline-switcher__lists"
                    role="group"
                    aria-label="Lists"
                >
                    {#each lists as list (list.id)}
                        {@const href = listHref(list.id)}
                        <MenuItem
                            {href}
                            checked={href === current}
                            onclick={href === current ? stay : undefined}
                        >
                            {#snippet icon()}
                                <NavIcon icon="list" size={16} />
                            {/snippet}
                            <bdi>{list.title}</bdi>
                        </MenuItem>
                    {/each}
                </ScrollFade>
            {/if}
            {#if myLists !== undefined}
                <MenuSeparator />
                <MenuItem onclick={newList}>
                    {#snippet icon()}
                        <Plus size={16} aria-hidden="true" />
                    {/snippet}
                    New list
                </MenuItem>
            {/if}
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
        }
    }

    /* Leaves the timelines room, and shows part of a list where there are more. */
    :global(.timeline-switcher__lists) {
        max-block-size: max(6rem, min(25.5rem, 100dvh - 22rem));
    }

    /* Inset, as the scroller clips a ring outside the item. */
    :global(.timeline-switcher__lists > .menu-item:focus-visible) {
        outline-offset: calc(-1 * var(--focus-width));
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
