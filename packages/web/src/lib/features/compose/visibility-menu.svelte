<script lang="ts">
import AtSign from "@lucide/svelte/icons/at-sign";
import Check from "@lucide/svelte/icons/check";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import Globe from "@lucide/svelte/icons/globe";
import Lock from "@lucide/svelte/icons/lock";
import LockOpen from "@lucide/svelte/icons/lock-open";
import type { Component } from "svelte";
import type { Visibility } from "../../api/mod.ts";
import PopoverMenu from "../../ui/popover-menu.svelte";
import { nextIndex } from "./roving.ts";

type Props = {
    value: Visibility;
    onChange: (value: Visibility) => void;
};

let { value, onChange }: Props = $props();

const id = $props.id();
const menuId = `${id}-menu`;
const anchor = `--visibility-${id.replaceAll(/[^a-z0-9]/gi, "")}`;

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

const items = (menu: HTMLElement): HTMLElement[] => [
    ...menu.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
];

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }): void => {
    const menu = event.currentTarget;
    const buttons = items(menu);
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const next = nextIndex(index, buttons.length, event.key, "vertical");

    if (event.key === "Tab") {
        menu.hidePopover();
    } else if (next !== undefined) {
        event.preventDefault();
        buttons[next].focus();
    }
};
</script>

<button
    type="button"
    class="visibility-menu__button"
    popovertarget={menuId}
    aria-haspopup="menu"
    aria-label="Visibility: {current.label}"
    style:anchor-name={anchor}
>
    <current.icon size={18} aria-hidden="true" />
    <span class="visibility-menu__name">{current.label}</span>
    <ChevronDown class="visibility-menu__chevron" size={16} aria-hidden="true" />
</button>

<PopoverMenu
    id={menuId}
    {anchor}
    placement="below"
    role="menu"
    aria-label="Visibility"
    onkeydown={onKeyDown}
    ontoggle={(event) => {
            if (event.newState === "open") {
                items(event.currentTarget).find((item) => item.ariaChecked === "true")?.focus();
            }
        }}
>
        {#each options as option (option.value)}
            <button
                type="button"
                class="visibility-menu__item"
                role="menuitemradio"
                aria-checked={option.value === value}
                tabindex={option.value === value ? 0 : -1}
                onclick={() => onChange(option.value)}
            >
                <option.icon class="visibility-menu__icon" size={20} aria-hidden="true" />
                <span class="visibility-menu__text">
                    <span class="visibility-menu__label">{option.label}</span>
                    <span class="visibility-menu__description">{option.description}</span>
                </span>
                {#if option.value === value}
                    <Check class="visibility-menu__icon" size={20} aria-hidden="true" />
                {/if}
            </button>
        {/each}
    </PopoverMenu>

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
        background: var(--soft);
        color: var(--text);
        font-weight: 600;
        cursor: pointer;
        transition:
            filter var(--duration-fast) var(--ease-out),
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

        .visibility-menu__name {
            position: absolute;
            width: 1px;
            height: 1px;
            margin: -1px;
            padding: 0;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
            border: 0;
        }
    }

    /* Leaves the count's number, up to "-2000", its room in a 320px footer. */
    @media (width < 22.5em) {
        .visibility-menu__button {
            gap: var(--space-1);
            padding-inline: var(--space-2);
        }
    }

    .visibility-menu__item {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        width: 100%;
        min-height: var(--size-target);
        padding: var(--space-2) var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        text-align: start;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        & + & {
            margin-block-start: var(--space-1);
        }

        &[aria-checked="true"] {
            background: var(--accent-soft);
        }
    }

    /* Lines the icons up with the label's first line. */
    .visibility-menu__item :global(.visibility-menu__icon) {
        flex: none;
        margin-block-start: 2px;
    }

    .visibility-menu__text {
        display: grid;
        flex: 1;
        text-wrap: pretty;
    }

    .visibility-menu__label {
        font-weight: 600;
    }

    .visibility-menu__description {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    @media (hover: hover) {
        .visibility-menu__button:hover {
            filter: brightness(0.96);
        }

        .visibility-menu__item:not([aria-checked="true"]):hover {
            background: var(--soft);
        }
    }
}
</style>
