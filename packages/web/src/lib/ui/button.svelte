<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLButtonAttributes } from "svelte/elements";

type Props = HTMLButtonAttributes & {
    /** `icon` and `icon-soft` are a square with just an icon, which needs an `aria-label`. */
    variant?: "accent" | "strong" | "soft" | "ghost" | "danger" | "icon" | "icon-soft";
    /** Makes it a link, for something that goes to a page. */
    href?: string;
    /** Added to its own; to override a property set here, style it as `.parent :global(.class)`. */
    class?: HTMLButtonAttributes["class"];
    children: Snippet;
};

let { variant = "accent", href, children, class: className, ...rest }: Props = $props();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    {...rest}
    {href}
    type={href === undefined ? "button" : undefined}
    class={["button", `button--${variant}`, className]}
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

        &:is(:disabled, [aria-disabled="true"]) {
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

    .button--icon,
    .button--icon-soft {
        box-sizing: border-box;
        flex: none;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
    }

    .button--icon {
        border: 1px solid transparent;
        color: var(--muted);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &[aria-pressed="true"],
        &[aria-expanded="true"] {
            background: var(--accent-soft);
            color: var(--text);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }
    }

    .button--icon-soft {
        border: 1px solid var(--border);
        background: var(--soft);
        color: var(--text);

        &[aria-expanded="true"] {
            background: var(--accent-soft);

            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }
    }

    @media (hover: hover) {
        .button:not(.button--ghost, .button--strong, .button--icon, .button--icon-soft, [aria-disabled="true"]):hover {
            filter: brightness(0.96);
        }

        .button--icon:not([aria-disabled="true"], [aria-pressed="true"], [aria-expanded="true"]):hover {
            background: var(--soft);
            color: var(--text);
        }

        .button--icon-soft:not([aria-disabled="true"], [aria-expanded="true"]):hover {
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
