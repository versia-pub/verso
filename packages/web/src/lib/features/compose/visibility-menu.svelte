<script lang="ts">
import AtSign from "@lucide/svelte/icons/at-sign";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import Globe from "@lucide/svelte/icons/globe";
import Lock from "@lucide/svelte/icons/lock";
import LockOpen from "@lucide/svelte/icons/lock-open";
import type { Component } from "svelte";
import type { Visibility } from "../../api/mod.ts";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";

type Props = {
    value: Visibility;
    onChange: (value: Visibility) => void;
};

let { value, onChange }: Props = $props();

const options: readonly {
    value: Visibility;
    label: string;
    description: string;
    icon: Component<{ size?: number; class?: string; "aria-hidden"?: "true" }>;
}[] = [
    { value: "public", label: "Public", description: "Everyone, in public timelines", icon: Globe },
    {
        value: "unlisted",
        label: "Unlisted",
        description: "Everyone, but not in public timelines",
        icon: LockOpen,
    },
    { value: "private", label: "Followers only", description: "Only your followers", icon: Lock },
    {
        value: "direct",
        label: "Mentioned people only",
        description: "Only people you mention",
        icon: AtSign,
    },
];

const current = $derived(options.find((option) => option.value === value) ?? options[0]);
</script>

<Menu>
    {#snippet children(trigger)}
        <button
            {...trigger}
            type="button"
            class="visibility-menu__button"
            aria-label="Visibility: {current.label}"
        >
            <current.icon size={18} aria-hidden="true" />
            <span class="visually-hidden-narrow">{current.label}</span>
            <ChevronDown class="visibility-menu__chevron" size={16} aria-hidden="true" />
        </button>

        <MenuContent placement="below" aria-label="Visibility">
            {#each options as option (option.value)}
                <MenuItem checked={option.value === value} onclick={() => onChange(option.value)}>
                    <option.icon size={20} aria-hidden="true" />
                    <span class="visibility-menu__text">
                        <span class="visibility-menu__label">{option.label}</span>
                        <span class="visibility-menu__description">{option.description}</span>
                    </span>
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

        &:active {
            scale: var(--scale-press);
        }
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

    .visibility-menu__text {
        display: grid;
        flex: 1;
        font-weight: 400;
        text-wrap: pretty;
    }

    .visibility-menu__label {
        font-weight: 600;
    }

    .visibility-menu__description {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .visibility-menu__button[aria-expanded="true"] {
        background-color: var(--soft);
    }

    @media (hover: hover) {
        .visibility-menu__button:hover {
            background-color: var(--soft);
        }
    }
}
</style>
