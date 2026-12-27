<script lang="ts">
import { flushSync, onDestroy, onMount, untrack } from "svelte";
import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
import { page } from "$app/state";
import { announce } from "../../ui/announce.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { hasModifier } from "../../ui/modifiers.ts";
import Button from "../../ui/button.svelte";
import NavIcon from "../../ui/nav-icon.svelte";
import { backLabel } from "../lists/names.ts";
import { watchClose } from "./close-watcher.ts";
import SearchDrop from "./search-drop.svelte";
import SearchField from "./search-field.svelte";
import SearchList from "./search-list.svelte";
import { carryField, leaveField, measureSlot } from "./search-motion.ts";
import { countsText, highlightedRow, movedRow, rowsOf, searchList } from "./search-rows.ts";

// The desktop line and the phone's top bar each have one, and CSS shows one of the two.
const app = useApp();
const search = app.search;
const uid = $props.id();
const listId = `${uid}-list`;

let root = $state<HTMLElement>();
let field = $state<ReturnType<typeof SearchField>>();
let button = $state<HTMLButtonElement>();

/** Whether the button was pressed on a timeline. */
let pressed = $state(false);
/** Whether this one's drop-down was asked for, as only the one with focus shows it. */
let dropped = $state(false);
/** Whether the field is still growing, which the drop-down waits for. */
let growing = $state(false);
/** The row the arrows went to. */
let picked = $state<string>();
/** Whether changes move, which they don't as the page is opened. */
let moves = $state(false);

const onResults = $derived(page.url.pathname === "/explore/search");
const expanded = $derived(onResults || pressed);
const dropShown = $derived(dropped && search.open);
const list = $derived(searchList(search.found, search.suggestions, app.session.signedIn));
const rows = $derived(rowsOf(list));
const highlighted = $derived(highlightedRow(rows, picked));
const chosen = $derived(picked !== undefined && highlighted?.id === picked);

const show = (): void => {
    if (dropShown) return;

    dropped = true;
    picked = undefined;
    search.type(search.text);
};

const hide = (): void => {
    dropped = false;
    growing = false;
    picked = undefined;
    search.close();
};

const press = (): void => {
    pressed = true;
    growing = true;
    // The input takes focus in this same event, or iOS shows no keyboard.
    flushSync();
    field?.select();
    show();
};

/**
 * Closes the drop-down. Escape and the back arrow also shrink a timeline's field, and give focus
 * back to the button. Otherwise it shrinks only if it is empty.
 */
const dismiss = (how: "escape" | "back" | "outside"): void => {
    hide();
    if (onResults) {
        if (how === "escape") search.show(page.url.searchParams.get("q") ?? "");

        return;
    }
    if (how === "outside" && search.text.trim() !== "") return;

    pressed = false;
    if (how !== "outside") {
        flushSync();
        button?.focus();
    }
};

/** Closes and takes the keyboard away, as a row or the search itself is opened. */
const leave = (): void => {
    hide();
    field?.blur();
};

const submit = (): void => {
    // Closed, as after Escape, Enter searches for the text.
    const row = dropShown ? highlighted : list.last;
    if (row === undefined) return;

    leave();
    void goto(row.href);
};

const onPick = (event: MouseEvent): void => {
    // With a modifier the link opens elsewhere, and this page stays as it is.
    if (hasModifier(event)) return;

    leave();
};

const onType = (text: string): void => {
    dropped = true;
    // Enter searches for the new text, not the row the arrows went to before.
    picked = undefined;
    search.type(text);
};

const onKeyDown = (event: KeyboardEvent): void => {
    // Safari gives the Enter that ends an input method's text no `isComposing`, only the code 229.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === "Escape") {
        // Also stops the browser's own clearing, and `CloseWatcher` taking the same key.
        event.preventDefault();
        if (dropShown || !onResults) dismiss("escape");
    } else if (event.key === "Enter") {
        event.preventDefault();
        submit();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        if (!dropShown) return show();

        picked = movedRow(rows, picked, event.key);
        flushSync();
        document.getElementById(`${listId}-${picked}`)?.scrollIntoView({ block: "nearest" });
    }
};

const onPressOutside = (event: PointerEvent): void => {
    if (dropped && event.target instanceof Node && !root?.contains(event.target)) {
        dismiss("outside");
    }
};

// Tabbing out. A press elsewhere has no `relatedTarget` and is handled as a press.
const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (dropped && next instanceof Node && !root?.contains(next)) dismiss("outside");
};

// Android's Back closes the drop-down.
$effect(() => dropShown ? watchClose(() => dismiss("escape")) : undefined);

// Once for each set of suggestions, when they are those of the text.
$effect(() => {
    const suggestions = search.suggestions;
    untrack(() => {
        const { found } = search;
        if (!dropShown || suggestions === undefined || suggestions.for !== found?.q) return;
        // An address that isn't known can still be looked up.
        if (found.kind === "address" && suggestions.people.length === 0) return;

        announce(countsText(suggestions));
    });
});

beforeNavigate(({ to }) => leaveField(root, to?.url.pathname, expanded));

afterNavigate(() => {
    if (dropped) {
        hide();
        // The results' page doesn't show its query over an open drop-down.
        if (onResults) search.show(page.url.searchParams.get("q") ?? "");
    }
    pressed = false;
});

onDestroy(() => {
    if (dropped) search.close();
});

onMount(() => {
    const frame = requestAnimationFrame(() => (moves = true));

    return () => cancelAnimationFrame(frame);
});

// Read once: only a field that is new to the page starts from the one left.
const carried = untrack(() => carryField(page.url.pathname, expanded));
</script>

<svelte:window onpointerdown={onPressOutside} />

<div
    bind:this={root}
    class="search-bar"
    class:search-bar--open={expanded}
    class:search-bar--moves={moves}
    class:search-bar--results={onResults}
    data-no-pull={dropShown || undefined}
    onfocusout={onFocusOut}
    {@attach carried}
    {@attach measureSlot}
>
    <!-- The top bar's arrow. On desktop the results' line has its own. -->
    <Button
        variant="icon"
        class="search-bar__back"
        href={onResults ? search.timeline : undefined}
        aria-label={onResults ? backLabel(search.timeline, app.lists) : "Close search"}
        onclick={onResults ? undefined : () => dismiss("back")}
    >
        <NavIcon icon="arrow-left" size={24} />
    </Button>

    <button
        bind:this={button}
        type="button"
        class="search-bar__button"
        aria-label="Search"
        onclick={press}
    ></button>

    <SearchField
        bind:this={field}
        value={search.text}
        open={expanded}
        {moves}
        role="combobox"
        aria-expanded={dropShown && rows.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={dropShown && chosen ? `${listId}-${picked}` : undefined}
        oninput={(event) => onType(event.currentTarget.value)}
        onclick={show}
        onkeydown={onKeyDown}
        onSubmit={submit}
        onClear={() => {
            onType("");
            field?.focus();
        }}
    />

    <SearchDrop shown={dropShown} waits={growing} onAppear={() => (growing = false)}>
        {#if expanded}
            <SearchList id={listId} {list} highlighted={highlighted?.id} {chosen} {onPick} />
        {/if}
    </SearchDrop>
</div>

<style>
@layer components {
    /* The slot of the button. The field and the drop-down are placed by these variables. */
    .search-bar {
        /* The magnifier alone, which ends where the field does. */
        --search-bar-rest: 32px;
        --search-bar-width: min(25rem, 100cqi - 10rem);
        /* From the slot's end to the field's, which keeps the magnifier mid-button. */
        --search-bar-inset: calc((var(--size-target) - 20px) / 2);

        position: relative;
        flex: none;
        width: var(--size-target);
        height: var(--size-target);
        margin-inline-start: auto;
    }

    /* The results' line has the arrow before the field, which takes the rest of it. */
    .search-bar.search-bar--results {
        --search-bar-width: calc(
            100cqi - var(--search-bar-inset) - var(--size-control) - var(--space-2)
        );
    }

    .search-bar :global(.search-bar__back) {
        display: none;
    }

    .search-bar__button {
        position: absolute;
        inset: 0;
        border-radius: var(--radius-md);
        transition: background-color var(--duration-fast) var(--ease-out);

        &:active {
            background: var(--press);
        }

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }
    }

    .search-bar--open .search-bar__button {
        visibility: hidden;
    }

    /* In the top bar the field, the arrow and the drop-down are placed against the whole bar. */
    @media (width < 43.75em) {
        .search-bar {
            --search-bar-inset: 10px;

            position: static;
            /* Moved past the bar's padding with its width kept, so the title stays centred. */
            margin-inline: 6px -6px;
        }

        /* From the arrow to the posts' inset from the screen's edge. */
        .search-bar.search-bar--open {
            --search-bar-width: calc(100% - 54px - var(--post-inset));
        }

        .search-bar__button {
            position: static;
            display: block;
            width: var(--size-target);
            height: var(--size-target);
        }

        .search-bar:has(.search-bar__button:active) {
            --search-bar-press: var(--scale-press);
        }

        .search-bar :global(.search-bar__back) {
            --button-size: var(--size-target);

            position: absolute;
            inset-block: env(safe-area-inset-top) 0;
            inset-inline-start: 6px;
            display: inline-flex;
            margin-block: auto;
            color: var(--text);
            opacity: 0;
            visibility: hidden;
        }

        .search-bar.search-bar--open :global(.search-bar__back) {
            opacity: 1;
            visibility: visible;
        }

        .search-bar.search-bar--moves :global(.search-bar__back) {
            transition:
                opacity var(--duration-travel) var(--ease-out),
                visibility var(--duration-travel),
                background-color var(--duration-fast) var(--ease-out),
                scale var(--duration-press) var(--ease-out);
        }
    }
}
</style>
