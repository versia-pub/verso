<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import X from "@lucide/svelte/icons/x";
import type { HTMLInputAttributes } from "svelte/elements";

type Props = HTMLInputAttributes & {
    value: string;
    /** Whether it has grown into a field. While it hasn't, it is just the magnifier. */
    open: boolean;
    /** Whether changes of it move. */
    moves: boolean;
    onSubmit: () => void;
    onClear: () => void;
};

let { value, open, moves, onSubmit, onClear, ...rest }: Props = $props();

let input = $state<HTMLInputElement>();

/** Puts focus in the input, which has to be open. */
export const focus = (): void => input?.focus({ preventScroll: true });

/** Puts focus in the input with its text selected, so that typing replaces an earlier search. */
export const select = (): void => {
    focus();
    input?.select();
};

export const blur = (): void => input?.blur();
</script>

<!-- `search-motion.ts` sets these classes by name. -->
<form
    class="search-field"
    class:search-field--open={open}
    class:search-field--moves={moves}
    role="search"
    onsubmit={(event) => {
        event.preventDefault();
        onSubmit();
    }}
>
    <span class="search-field__glass" aria-hidden="true"><Search size={20} /></span>
    <input
        {...rest}
        bind:this={input}
        class="search-field__input"
        type="search"
        {value}
        inert={!open}
        aria-label="Search"
        placeholder="Search"
        enterkeyhint="search"
        autocapitalize="none"
        autocomplete="off"
        spellcheck="false"
        maxlength="500"
    />
    {#if open && value !== ""}
        <button
            type="button"
            class="search-field__clear"
            aria-label="Clear"
            onmousedown={(event) => event.preventDefault()}
            onclick={onClear}
        >
            <X size={20} aria-hidden="true" />
        </button>
    {/if}
</form>

<style>
@layer components {
    /* Grows from the magnifier toward the start, by the variables of `search-bar.svelte`. */
    .search-field {
        position: absolute;
        inset-block: 0;
        inset-inline-end: var(--search-bar-inset);
        display: flex;
        inline-size: var(--search-bar-rest);
        height: var(--size-target);
        margin-block: auto;
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        /* The input's padding is wider than the magnifier, and would widen the page. */
        overflow: clip;
        /* Lets a press through to the button. */
        pointer-events: none;
    }

    .search-field.search-field--open {
        inline-size: var(--search-bar-width);
        border-color: color-mix(in srgb, var(--muted) 70%, var(--border));
        background: var(--surface);
        pointer-events: auto;
    }

    .search-field.search-field--moves {
        transition:
            background-color var(--duration-travel) var(--ease-out),
            border-color var(--duration-travel) var(--ease-out);
    }

    .search-field:has(.search-field__input:focus) {
        outline: var(--focus-width) solid var(--focus-ring);
    }

    .search-field__glass {
        position: absolute;
        inset-block: 0;
        /* With the border, 12px in. */
        inset-inline-start: 11px;
        display: flex;
        align-items: center;
        color: var(--text);
        pointer-events: none;

        scale: var(--search-bar-press, 1);
        /* Toward the end, so a larger magnifier still ends where the field does. */
        transform-origin: right center;

        &:dir(rtl) {
            transform-origin: left center;
        }
    }

    .search-field--open .search-field__glass {
        color: var(--muted);
    }

    .search-field__input {
        flex: 1;
        min-width: 0;
        padding: 0;
        padding-inline: 41px var(--size-target);
        border: 0;
        background: transparent;
        color: var(--text);
        font-size: var(--text-base);
        text-overflow: ellipsis;
        opacity: 0;
        appearance: none;
        /* The top bar takes selection away, which Safari needs to edit. */
        -webkit-user-select: text;
        user-select: text;

        &:focus-visible {
            outline: none;
        }

        &::placeholder {
            color: var(--muted);
        }

        &::-webkit-search-cancel-button,
        &::-webkit-search-decoration {
            appearance: none;
        }
    }

    .search-field--open .search-field__input {
        opacity: 1;
    }

    .search-field--moves .search-field__input {
        transition: opacity var(--duration-travel) var(--ease-out);
    }

    .search-field__clear {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        margin-block: auto;
        border-radius: var(--radius-md);
        color: var(--muted);

        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }

        &:active {
            background: var(--press);
        }

        @media (hover: hover) {
            &:hover {
                color: var(--text);
            }
        }
    }

    @media (prefers-reduced-motion: no-preference) {
        .search-field.search-field--moves {
            transition:
                inline-size var(--duration-travel) var(--ease-out),
                inset-inline-end var(--duration-travel) var(--ease-out),
                background-color var(--duration-travel) var(--ease-out),
                border-color var(--duration-travel) var(--ease-out);
        }

        .search-field--moves .search-field__glass {
            transition:
                color var(--duration-travel) var(--ease-out),
                transform var(--duration-travel) var(--ease-out),
                scale var(--duration-press) var(--ease-out);
        }
    }

    /* Placed against the whole top bar, whose slot it ends on while shrunk. */
    @media (width < 43.75em) {
        .search-field {
            inset-block-start: env(safe-area-inset-top);
            inset-inline-end: calc(var(--search-bar-slot-end, 6px) + var(--search-bar-inset));
        }

        .search-field.search-field--open {
            inset-inline-end: var(--post-inset);
        }

        /* 24px like the bar's other icons, and 2px lower, level with the name's text. */
        .search-field:not(.search-field--open) .search-field__glass {
            transform: translateY(2px) scale(1.2);
        }
    }
}
</style>
