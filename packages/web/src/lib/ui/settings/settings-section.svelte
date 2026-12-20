<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import NavIcon, { type IconName } from "../nav-icon.svelte";

type Props = Omit<HTMLAttributes<HTMLElement>, "children" | "title"> & {
    /** The section's heading. */
    title: string;
    icon: IconName;
    /** The rows, which the section separates with dividers. */
    children: Snippet;
};

let { title, icon, children, ...rest }: Props = $props();

const headingId = $props.id();
</script>

<section {...rest} class="settings-section" aria-labelledby={headingId}>
    <header class="settings-section__head">
        <span class="settings-section__tile"><NavIcon {icon} size={20} /></span>
        <h2 class="settings-section__title" id={headingId}>{title}</h2>
    </header>
    <div class="settings-section__rows">
        {@render children()}
    </div>
</section>

<style>
@layer components {
    .settings-section {
        padding: var(--space-5);
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        /* Clear of the window's edge when the page scrolls the section into view. */
        scroll-margin-block-start: var(--space-5);
    }

    .settings-section__head {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        margin-block-end: var(--space-2);
    }

    .settings-section__tile {
        display: flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 2.25rem;
        height: 2.25rem;
        border-radius: var(--radius-sm);
        background: var(--accent-soft);
        color: var(--text);
    }

    .settings-section__title {
        min-width: 0;
        margin: 0;
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .settings-section__rows > :global(* + *) {
        border-block-start: 1px solid var(--border);
    }

    /* The page header names the section, and its title would repeat it. */
    @media (width < 43.75em) {
        .settings-section {
            padding: 0 var(--space-4);
        }

        .settings-section__head {
            display: none;
        }
    }
}
</style>
