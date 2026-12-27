<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLButtonAttributes } from "svelte/elements";

type Props = HTMLButtonAttributes & {
    /**
     * The `icon` ones are a square with just an icon, which needs an `aria-label`.
     * `icon-inverse` is for a surface in the text colour, like a toast.
     */
    variant?:
        | "accent"
        | "strong"
        | "soft"
        | "ghost"
        | "danger"
        | "icon"
        | "icon-soft"
        | "icon-inverse";
    /** `small` is a lower button with text, pressed over the full `--size-target`. */
    size?: "small";
    /** Rounds its ends fully. */
    pill?: boolean;
    /** Makes it a link, for something that goes to a page. */
    href?: string;
    /** Added to its own; to override a property set here, style it as `.parent :global(.class)`. */
    class?: HTMLButtonAttributes["class"];
    children: Snippet;
};

let {
    variant = "accent",
    size,
    pill = false,
    href,
    children,
    class: className,
    ...rest
}: Props = $props();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    {...rest}
    {href}
    type={href === undefined ? rest.type ?? "button" : undefined}
    class={[
        "button",
        `button--${variant}`,
        size === "small" && "button--small hit-area",
        pill && "button--pill",
        className,
    ]}
>
    {@render children()}
</svelte:element>

<style>
@layer components {
    .button {
        --button-padding: var(--space-4);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        min-height: var(--size-target);
        padding: 0 var(--button-padding);
        border: 0;
        border-radius: var(--radius-md);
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
        --button-shade: var(--accent-shade);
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
        --edge: var(--border);

        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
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
            border: var(--line-strong) solid;
        }
    }

    .button--ghost {
        --button-padding: var(--space-3);

        background: transparent;
        color: var(--text);
    }

    .button--small {
        --button-padding: var(--space-3);

        min-height: calc(var(--size-target) - var(--space-1));
    }

    .button--pill {
        border-radius: var(--radius-pill);
    }

    .button--icon,
    .button--icon-soft,
    .button--icon-inverse {
        box-sizing: border-box;
        flex: none;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;

        &:is([aria-pressed="true"], [aria-expanded="true"]) {
            --button-fill: var(--accent-soft);
            --button-label: var(--text);

            background: var(--button-fill);
            color: var(--button-label);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }
    }

    .button--icon {
        border: var(--line) solid transparent;
        color: var(--muted);
    }

    .button--icon-inverse {
        --button-hover-tint: color-mix(in srgb, currentcolor 16%, transparent);
        --button-press-tint: color-mix(in srgb, currentcolor 24%, transparent);

        border: var(--line) solid transparent;
        color: inherit;

        /* Inset, as its surface is only a little wider and the page around it has another colour. */
        &:focus-visible {
            outline-color: currentcolor;
            outline-offset: calc(-1 * var(--focus-width));
        }

        /* The soft accent would hardly show on the inverse surface. */
        &:is([aria-pressed="true"], [aria-expanded="true"]) {
            --button-fill: var(--accent);
            --button-label: var(--on-accent);
            --button-shade: var(--accent-shade);

            /* Forced colors set their own border above. */
            @media (forced-colors: none) {
                border-color: var(--accent-line);
            }

            /* The ring is as dark as the surface here, so some of the fill stays around it. */
            &:focus-visible {
                outline-offset: calc(-2 * var(--focus-width));
            }
        }
    }

    /* `:where` keeps these low enough for a parent's colour on hover to win. */
    .button:where(:not(:disabled, [aria-disabled="true"])) {
        &:active {
            scale: var(--scale-press);
        }

        @media (hover: hover) {
            &:where(.button--ghost, .button--icon, .button--icon-inverse):hover {
                background: var(--button-hover-tint, var(--hover));
            }

            &:where(.button--icon):hover {
                color: var(--text);
            }
        }

        &:where(.button--ghost, .button--icon, .button--icon-inverse):active {
            background: var(--button-press-tint, var(--press));
        }

        &:where(.button--icon):active {
            color: var(--text);
        }

        /* A fill moves toward its label, or its shade where the label would become hard to read. */
        &:where(.button--accent, .button--strong, .button--soft, .button--danger, .button--icon-soft, :is(.button--icon, .button--icon-inverse):is([aria-pressed="true"], [aria-expanded="true"])) {
            @media (hover: hover) {
                &:hover {
                    background: color-mix(in oklab, var(--button-fill) var(--button-hover-mix, 92%),
                        var(--button-shade, var(--button-label)));
                }
            }

            &:active {
                background: color-mix(in oklab, var(--button-fill) var(--button-press-mix, 85%),
                    var(--button-shade, var(--button-label)));
            }
        }
    }
}
</style>
