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
    type={href === undefined ? rest.type ?? "button" : undefined}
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
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:is(:disabled, [aria-disabled="true"]) {
            cursor: default;
        }
    }

    .button--accent {
        --button-fill: var(--accent);
        --button-label: var(--on-accent);
    }

    /* The main action where the accent would be off-brand: the accent marks only a few things. */
    .button--strong {
        --button-fill: var(--text);
        --button-label: var(--surface);
        --button-hover-mix: 85%;
        --button-press-mix: 75%;
    }

    .button--soft,
    .button--icon-soft {
        --button-fill: var(--soft);
        --button-label: var(--text);

        border: 1px solid var(--border);
    }

    /* `--surface` is the light end of the danger colour in dark mode and the dark end in light mode. */
    .button--danger {
        --button-fill: var(--danger);
        --button-label: var(--surface);
    }

    .button--accent,
    .button--strong,
    .button--soft,
    .button--danger,
    .button--icon-soft {
        background: var(--button-fill);
        color: var(--button-label);
    }

    /* Forced colors drop the background, so a border shows where the button is. */
    @media (forced-colors: active) {
        .button--accent,
        .button--strong,
        .button--danger {
            border: 1px solid;
        }
    }

    .button--ghost {
        --button-padding: var(--space-3);

        background: transparent;
        color: var(--text);
    }

    .button--icon,
    .button--icon-soft {
        box-sizing: border-box;
        flex: none;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;

        &:is([aria-pressed="true"], [aria-expanded="true"]) {
            --button-fill: var(--accent-soft);
            --button-hover-mix: 100%;

            background: var(--button-fill);
            color: var(--text);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }
    }

    .button--icon {
        border: 1px solid transparent;
        color: var(--muted);
    }

    /* `:where` keeps these low enough for a parent's colour on hover to win. */
    .button:where(:not(:disabled, [aria-disabled="true"])) {
        &:active {
            scale: var(--scale-press);
        }

        @media (hover: hover) {
            /* A fill moves toward its label: `--text` over the accent hardly shows in dark. */
            &:where(.button--accent, .button--strong, .button--soft, .button--danger, .button--icon-soft):hover {
                background: color-mix(in oklab, var(--button-fill) var(--button-hover-mix, 92%),
                    var(--button-label));
            }

            &:where(.button--ghost, .button--icon:not([aria-pressed="true"], [aria-expanded="true"])):hover {
                background: var(--hover);
            }

            &:where(.button--icon):hover {
                color: var(--text);
            }
        }

        &:where(.button--accent, .button--strong, .button--soft, .button--danger, .button--icon-soft):active {
            background: color-mix(in oklab, var(--button-fill) var(--button-press-mix, 85%),
                var(--button-label));
        }

        &:where(.button--ghost, .button--icon):active {
            background: var(--press);
        }

        &:where(.button--icon):active {
            color: var(--text);
        }

        &:where(.button--icon, .button--icon-soft):is([aria-pressed="true"], [aria-expanded="true"]):active {
            background: var(--accent-strong);
        }
    }
}
</style>
