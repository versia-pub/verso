<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import type { Visibility } from "../../api/mod.ts";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";
import { visibilityLabel } from "../../ui/status/focal.ts";
import VisibilityIcon from "../../ui/status/visibility-icon.svelte";

type Props = {
    value: Visibility;
    onChange: (value: Visibility) => void;
};

let { value, onChange }: Props = $props();

const options: readonly { value: Visibility; description: string }[] = [
    { value: "public", description: "Everyone, in public timelines" },
    { value: "unlisted", description: "Everyone, but not in public timelines" },
    { value: "private", description: "Only your followers" },
    { value: "direct", description: "Only people you mention" },
];

const current = $derived(visibilityLabel(value));
</script>

<Menu>
    {#snippet children(trigger)}
        <button
            {...trigger}
            type="button"
            class="visibility-menu__button"
            aria-label="Visibility: {current}"
        >
            <VisibilityIcon visibility={value} size={20} />
            <span class="visually-hidden-narrow">{current}</span>
            <ChevronDown class="visibility-menu__chevron" size={16} aria-hidden="true" />
        </button>

        <MenuContent placement="below" aria-label="Visibility">
            {#each options as option (option.value)}
                <MenuItem
                    checked={option.value === value}
                    description={option.description}
                    onclick={() => onChange(option.value)}
                >
                    {#snippet icon()}
                        <VisibilityIcon visibility={option.value} size={20} />
                    {/snippet}
                    {visibilityLabel(option.value)}
                </MenuItem>
            {/each}
        </MenuContent>
    {/snippet}
</Menu>

<style>
@layer components {
    .visibility-menu__button {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        padding: 0 var(--space-4) 0 var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--text);
        font-weight: 600;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);
    }

    .visibility-menu__button :global(.visibility-menu__chevron) {
        display: none;
    }

    @media (width < 43.75em) {
        .visibility-menu__button {
            padding-inline: var(--space-3);
        }

        .visibility-menu__button :global(.visibility-menu__chevron) {
            display: block;
        }
    }

    /* Leaves the count's number, up to "-2000", its room in a 320px footer. */
    @media (width < 22.5em) {
        .visibility-menu__button {
            gap: var(--space-1);
            padding-inline: var(--space-2);
        }
    }

    .visibility-menu__button[aria-expanded="true"] {
        background-color: var(--hover);
    }

    @media (hover: hover) {
        .visibility-menu__button:hover {
            background-color: var(--hover);
        }
    }

    .visibility-menu__button:active {
        background-color: var(--press);
        scale: var(--scale-press);
    }
}
</style>
