<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../../api/mod.ts";
import BrandMark from "../brand-mark.svelte";
import { brandPicture } from "../brand.ts";
import { iconTitle } from "../icon-column.ts";
import NavIcon from "../nav-icon.svelte";
import ServerAbout from "./server-about.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** Left out while it loads, when there's nothing to open. */
    instance: Instance | undefined;
};

let { instance, class: className, ...rest }: Props = $props();

const uid = $props.id();
const id = `${uid}-server`;
const anchor = `--server-${uid.replaceAll(/[^a-z0-9]/gi, "")}`;

let button = $state<HTMLButtonElement>();
let expanded = $state(false);
// The instance, not the URL, so its next load tries the picture again.
let failed = $state.raw<Instance>();

const title = $derived(instance?.title ?? "Verso");
const picture = $derived(
    instance === undefined || instance === failed ? undefined : brandPicture(instance),
);

const ontoggle = ({ newState }: ToggleEvent): void => {
    expanded = newState === "open";
    // A press outside that isn't on a control leaves the focus on the page or a list around it.
    if (!expanded && document.activeElement?.matches('body, [tabindex="-1"]')) {
        button?.focus({ preventScroll: true });
    }
};
</script>

{#snippet row()}
    <BrandMark {instance} />
    <span class="server-card__names visually-hidden-icons">
        <span class="server-card__title" {title}>{title}</span>
        {#if instance !== undefined && instance.domain !== title}
            <span class="server-card__domain" title={instance.domain}>{instance.domain}</span>
        {/if}
    </span>
{/snippet}

{#if instance === undefined}
    <div {...rest} class={["server-card", className]}>
        {@render row()}
    </div>
{:else}
    <button
    {...rest}
    bind:this={button}
    type="button"
    title={iconTitle(title)}
    class={["server-card", picture !== undefined && "server-card--cover", className]}
    style:anchor-name={anchor}
    popovertarget={id}
    aria-haspopup="dialog"
    aria-expanded={expanded}
>
        {#if picture !== undefined}
            <img class="server-card__cover" src={picture} alt="" onerror={() => failed = instance} />
        {/if}
        {@render row()}
        <NavIcon icon="chevron-down" size={16} />
    </button>
    <ServerAbout {id} {anchor} {instance} {picture} {ontoggle} />
{/if}

<style>
@layer components {
    .server-card {
        --server-card-inset: var(--side-nav-inset);
        display: grid;
        flex: none;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        column-gap: var(--space-2);
        width: 100%;
        min-height: var(--size-row);
        margin: 0;
        padding: var(--space-1) var(--server-card-inset);
        border: 0;
        border-radius: var(--side-nav-round);
        background: none;
        color: var(--text);
        text-align: start;
        transition: background-color var(--duration-fast) var(--ease-out);

        &:is(button) {
            cursor: pointer;
        }

        &[aria-expanded="true"] {
            background: var(--hover);
        }

        /* Forced colors drop fills, so a border says it can be pressed. It counts towards the inset. */
        @media (forced-colors: active) {
            &:is(button) {
                --edge: ButtonBorder;
                --server-card-inset: calc(var(--side-nav-inset) - var(--line));

                border: var(--line) solid var(--edge);
                box-shadow: var(--edge-ring);
            }
        }
    }

    .server-card--cover {
        padding-block-start: 0;
    }

    .server-card__cover {
        grid-column: 1 / -1;
        width: calc(100% + 2 * var(--server-card-inset));
        max-width: none;
        height: var(--size-avatar-lg);
        margin: 0 calc(-1 * var(--server-card-inset)) var(--space-2);
        border-radius: var(--side-nav-round);
        outline: var(--line) solid var(--image-outline);
        outline-offset: calc(-1 * var(--line));
        object-fit: cover;
    }

    .server-card :global(.brand-mark) {
        width: var(--side-nav-lead);
        height: var(--side-nav-lead);
    }

    .server-card__names {
        min-width: 0;
    }

    .server-card__title {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow: hidden;
        overflow-wrap: anywhere;
    }

    .server-card__domain {
        display: block;
        overflow: hidden;
        color: var(--muted);
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .server-card > :global(.lucide) {
        margin-inline-end: var(--space-1);
        color: var(--muted);

        /* An icon with a colour of its own would keep it. */
        @media (forced-colors: active) {
            color: inherit;
        }
    }

    /* Short windows keep the links, not the picture. */
    @media (height < 40rem) {
        .server-card--cover {
            padding-block-start: var(--space-1);
        }

        .server-card__cover {
            display: none;
        }
    }

    @media (43.75em <= width < 61.25em) {
        .server-card {
            position: relative;
            display: block;
            width: var(--size-touch);
            height: var(--size-touch);
            min-height: 0;
            margin-inline: auto;
            padding: 0;
            border-radius: var(--radius-md);
        }

        .server-card :global(.brand-mark) {
            width: 100%;
            height: 100%;
        }

        /* The icon covers the button's own background, so its states lie over it. */
        button.server-card::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: inherit;
            background: var(--server-card-tint, transparent);
            transition: background-color var(--duration-fast) var(--ease-out);
        }

        button.server-card[aria-expanded="true"] {
            --server-card-tint: var(--hover);
        }

        .server-card__cover,
        .server-card > :global(.lucide) {
            display: none;
        }
    }

    @media (hover: hover) {
        button.server-card:hover {
            --server-card-tint: var(--hover);

            background: var(--hover);
        }
    }

    button.server-card:active {
        --server-card-tint: var(--press);

        background: var(--press);
    }
}
</style>
