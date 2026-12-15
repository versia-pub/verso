<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    variant?: "accent" | "strong" | "soft" | "ghost" | "danger";
    /** Makes it a link, for something that goes to a page. */
    href?: string;
    children: Snippet;
};

let { variant = "accent", href, children, ...rest }: Props = $props();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    {...rest}
    {href}
    type={href === undefined ? "button" : undefined}
    class="button button--{variant}"
>
    {@render children()}
</svelte:element>

<style>
@layer components {
    .button {
        --button-padding: 1.125rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        padding: 0 var(--button-padding);
        border: 0;
        border-radius: var(--radius-md);
        font-weight: 700;
        text-decoration: none;
        cursor: pointer;
        transition:
            filter var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not(:disabled, [aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            opacity: 0.55;
            cursor: default;
        }
    }

    .button--accent {
        background: var(--accent);
        color: var(--on-accent);
    }

    /* The main action where the accent would be off-brand: the accent marks only a few things. */
    .button--strong {
        background: var(--text);
        color: var(--surface);
    }

    .button--soft {
        border: 1px solid var(--border);
        background: var(--soft);
        color: var(--text);
    }

    /* `--surface` is the light end of the danger colour in dark mode and the dark end in light mode. */
    .button--danger {
        background: var(--danger);
        color: var(--surface);
    }

    .button--ghost {
        --button-padding: var(--space-3);

        background: transparent;
        color: var(--text);

        &:not([aria-disabled="true"]):active {
            background: var(--soft);
        }
    }

    @media (hover: hover) {
        .button:not(.button--ghost, .button--strong, [aria-disabled="true"]):hover {
            filter: brightness(0.96);
        }

        /* Darkening a fill this dark shows nothing, so it moves toward the page instead. */
        .button--strong:not([aria-disabled="true"]):hover {
            background: color-mix(in oklab, var(--text) 85%, var(--surface));
        }

        .button--ghost:not([aria-disabled="true"]):hover {
            background: var(--soft);
        }
    }
}
</style>
