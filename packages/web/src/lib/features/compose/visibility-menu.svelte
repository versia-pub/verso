<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import type { Visibility } from "../../api/mod.ts";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";
import Button from "../../ui/button.svelte";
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
        <Button
            {...trigger}
            variant="ghost"
            pill
            class="visibility-menu__button"
            aria-label="Visibility: {current}"
        >
            <VisibilityIcon visibility={value} size={16} />
            <span class="visually-hidden-narrow">{current}</span>
            <ChevronDown class="visibility-menu__chevron" size={16} aria-hidden="true" />
        </Button>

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
    /* Three classes beat the button's own rules. */
    :global(.button.button--ghost.visibility-menu__button) {
        --edge: var(--border);

        position: relative;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
    }

    :global(.button.button--ghost.visibility-menu__button[aria-expanded="true"]:not(:active)) {
        background: var(--hover);
    }

    :global(.visibility-menu__button .visibility-menu__chevron) {
        display: none;
    }

    @media (width >= 43.75em) {
        :global(.button.button--ghost.visibility-menu__button) {
            padding-inline-end: var(--space-4);
        }
    }

    @media (width < 43.75em) {
        :global(.visibility-menu__button .visibility-menu__chevron) {
            display: block;
        }
    }

    /* Leaves the count's number, up to "-2000", its room in a 320px footer. */
    @media (width < 22.5em) {
        :global(.button.button--ghost.visibility-menu__button) {
            --button-padding: var(--space-2);

            gap: var(--space-1);
        }
    }
}
</style>
