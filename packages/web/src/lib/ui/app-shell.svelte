<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { afterNavigate } from "$app/navigation";
import type { Instance } from "../api/mod.ts";
import type { PageRefresh } from "../app/page-refresh.svelte.ts";
import { type NavEntry, youEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import Announcer from "./announcer.svelte";
import NavIcon from "./nav-icon.svelte";
import PullRefresh from "./pull-refresh.svelte";
import { scrolledTo, type ScrollHide, shownAt } from "./scroll-hide.ts";
import SideNav from "./side-nav.svelte";
import TabBar from "./tab-bar.svelte";
import ToastList from "./toasts.svelte";
import type { Toasts } from "./toasts.ts";
import TopBar, { type TopBarContent } from "./top-bar.svelte";
import { viewerOf } from "./viewer.ts";

type Props = HTMLAttributes<HTMLDivElement> & {
    session: Session;
    instance: Instance | undefined;
    /** The entries the viewer may see. */
    entries: readonly NavEntry[];
    pathname: string;
    /** The messages shown over the page. */
    toasts: Toasts;
    children: Snippet;
    /** How many there are to count on the entries, by their `href`. Zero or none shows no badge. */
    badges?: Readonly<Record<string, number>>;
    /** The side column, shown on wide screens. */
    aside?: Snippet;
    /** What the side nav lists in place of the entries. */
    sideMenu?: Snippet;
    /** The name of the side nav when it shows `sideMenu`. */
    sideMenuLabel?: string;
    /** What the phone's top bar shows in place of the instance's title. */
    topBar?: TopBarContent;
    /** The search button and field of the phone's top bar, for content that has them. */
    topBarSearch?: Snippet;
    /** Lets the main column run on over the side column's track, for a page with no side column. */
    wide?: boolean;
    /** Whether a signed-in viewer's phone has the floating New post button. */
    fab?: boolean;
    /** Called when the viewer asks for a new post. */
    onCompose: () => void;
    /** The open page's refresh, which a pull or a click on the current nav link runs. */
    refresh: PageRefresh;
};

let {
    session,
    instance,
    entries,
    pathname,
    toasts,
    children,
    aside,
    sideMenu,
    sideMenuLabel,
    topBar,
    topBarSearch,
    wide = false,
    fab = true,
    badges,
    onCompose,
    refresh,
    ...rest
}: Props = $props();

const title = $derived(instance?.title ?? "Verso");
// The stored account is known before it is checked. No entries means it is too early for the bar.
const you = $derived(entries.length === 0 ? undefined : session.current?.acct);
const tabs = $derived([
    ...entries.filter(({ phone }) => phone === "tab"),
    ...(you === undefined ? [] : [youEntry(you)]),
]);
const viewer = $derived(you === undefined ? undefined : viewerOf(session));
const menu = $derived(entries.filter(({ phone }) => phone === "menu"));
const onrefresh = $derived(refresh.current && (() => void refresh.run()));

const hasFab = $derived(session.signedIn && fab);

// Not state, so a scroll updates nothing until `fabHidden` changes.
let scrolling = shownAt(0, 0);
let fabHidden = $state(false);

const furthest = (): number => document.documentElement.scrollHeight - globalThis.innerHeight;

const follow = (next: ScrollHide): void => {
    scrolling = next;
    fabHidden = next.hidden;
};

// In the next frame, after the scroll that the layout, or SvelteKit on a reload, may restore.
afterNavigate(() => {
    requestAnimationFrame(() => follow(shownAt(globalThis.scrollY, furthest())));
});
</script>

<svelte:window
    onscroll={() => follow(scrolledTo(scrolling, globalThis.scrollY, furthest()))}
/>

<a class="app-shell__skip visually-hidden" href="#main">Skip to content</a>

<div
    {...rest}
    class="app-shell"
    class:app-shell--tabs={tabs.length > 1}
    class:app-shell--fab={hasFab}
    class:app-shell--wide={wide}
>
    <SideNav
        {session}
        {instance}
        {entries}
        {pathname}
        {badges}
        menu={sideMenu}
        menuLabel={sideMenuLabel}
        {onrefresh}
        {onCompose}
    />
    <TopBar
        {session}
        entries={menu}
        content={topBar ?? { title }}
        {pathname}
        search={topBarSearch}
    />

    <main id="main" class="app-shell__main" tabindex="-1">
        {#if refresh.current !== undefined}
            <PullRefresh {refresh} />
        {/if}

        {@render children()}

        {#if hasFab}
            <button
                type="button"
                class="app-shell__fab"
                class:app-shell__fab--hidden={fabHidden}
                aria-label="New post"
                onclick={onCompose}
            >
                <NavIcon icon="pen" size={24} />
            </button>
        {/if}
    </main>

    {#if aside !== undefined}
        <aside class="app-shell__aside">
            {@render aside()}
        </aside>
    {/if}

    {#if tabs.length > 1}
        <TabBar entries={tabs} {pathname} {badges} {viewer} {onrefresh} />
    {/if}

    <ToastList {toasts} />
    <Announcer />
</div>

<style>
@layer components {
    .app-shell {
        --fab-size: var(--size-fab);
        --app-shell-bottom: calc(env(safe-area-inset-bottom) + var(--space-3));
        --app-shell-gap: var(--space-3);
        --app-shell-end: max(var(--app-shell-gap), env(safe-area-inset-bottom));
        --app-shell-side: 4.5rem;
        --app-shell-main: 40rem;
        --app-shell-group: calc(
            var(--app-shell-side) + var(--app-shell-gap) + var(--app-shell-main)
        );
        /* Where the centred columns start, for popovers in browsers without anchor positioning. */
        --app-shell-start: max(
            var(--app-shell-gap),
            env(safe-area-inset-left),
            env(safe-area-inset-right),
            calc((100vw - var(--app-shell-group)) / 2)
        );
        /* How tall a side column is while it sticks, and the main one around a page's panel. */
        --app-shell-height: calc(100dvh - var(--app-shell-gap) - var(--app-shell-end));

        display: grid;
        grid-template-columns: var(--app-shell-side) minmax(0, var(--app-shell-main));
        align-items: start;
        justify-content: center;
        gap: var(--app-shell-gap);
        min-height: 100dvh;
        /* A phone on its side has this layout, with the notch on the left or right. */
        padding: var(--app-shell-gap) max(var(--app-shell-gap), env(safe-area-inset-right))
            var(--app-shell-end) max(var(--app-shell-gap), env(safe-area-inset-left));

        /* The app's own text size grows `rem` but not these widths. The `vw` is just over the side's
           width at each one, so only large text is capped. */
        @media (width >= 61.25em) {
            --app-shell-side: min(19rem, 31.25vw);
        }

        /* The last track stays without an aside too, so the main column is in one place on every page. */
        @media (width >= 72.5em) {
            --app-shell-side: min(19rem, 26.5vw);
            /* Wider than the side, as a panel's faint edge makes it look narrower. */
            --app-shell-aside: min(20rem, 28vw);
            --app-shell-group: calc(
                var(--app-shell-side) + var(--app-shell-main) + var(--app-shell-aside) + 2 *
                    var(--app-shell-gap)
            );

            grid-template-columns:
                var(--app-shell-side) minmax(0, var(--app-shell-main)) var(--app-shell-aside);
        }
    }

    .app-shell--wide .app-shell__main {
        grid-column: 2 / -1;
    }

    .app-shell__skip {
        position: absolute;
        inset-inline-start: calc(
            max(env(safe-area-inset-left), env(safe-area-inset-right)) + var(--space-2)
        );
        top: calc(env(safe-area-inset-top) + var(--space-2));
        z-index: 10;
        padding: var(--space-2) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--surface);
    }

    .app-shell__main {
        display: flex;
        grid-area: 1 / 2;
        flex-direction: column;
        gap: var(--space-4);
        min-width: 0;
        min-height: var(--app-shell-height);

        &:focus {
            outline: none;
        }
    }

    /* A page's panel scrolls its content, so it ends where the side columns do. */
    @media screen and (width >= 43.75em) {
        .app-shell__main:has(> :global(.page-panel)) {
            height: var(--app-shell-height);
        }
    }

    /* Over a picture the nav needs a surface, which fades with the picture. */
    .app-shell:has(:global(.page-backdrop)) :global(.side-nav) {
        --side-nav-surface: var(--space-1);

        isolation: isolate;

        &::before {
            content: "";
            position: absolute;
            /* Around the nav, which keeps its size. */
            inset: calc(-1 * var(--side-nav-surface));
            z-index: -1;
            border-radius: calc(var(--radius-lg) + var(--side-nav-surface));
            background: var(--surface);
            opacity: 0;
            transition: opacity var(--duration-base) var(--ease-out);
        }
    }

    .app-shell:has(:global(.page-backdrop--loaded)) :global(.side-nav)::before {
        opacity: 1;
    }

    .app-shell__aside {
        position: sticky;
        top: var(--app-shell-gap);
        grid-area: 1 / 3;
    }

    /* An open dialog's own list stands in, as this one is behind its scrim. */
    :global(body:has(dialog[open] .toasts)) .app-shell > :global(.toasts) {
        display: none;
    }

    .app-shell__fab {
        position: fixed;
        inset-inline-end: var(--space-4);
        bottom: calc(var(--app-shell-bottom) + var(--space-4));
        z-index: 4;
        display: none;
        align-items: center;
        justify-content: center;
        width: var(--fab-size);
        height: var(--fab-size);
        border-radius: var(--radius-lg);
        background: var(--accent);
        color: var(--on-accent);
        box-shadow: var(--shadow-fab);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out),
            translate var(--duration-spring) var(--ease-spring),
            opacity var(--duration-base) var(--ease-out);

        /* Still focusable, and keyboard focus shows it. */
        &.app-shell__fab--hidden:not(:focus-visible) {
            opacity: 0;
            pointer-events: none;
            translate: 0 var(--space-3);
            transition:
                background-color var(--duration-fast) var(--ease-out),
                scale var(--duration-press) var(--ease-out),
                translate var(--duration-exit) var(--ease-out),
                opacity var(--duration-exit) var(--ease-out);
        }
    }

    @media (hover: hover) {
        .app-shell__fab:hover {
            background: var(--accent-hover);
        }
    }

    .app-shell__fab:active {
        background: var(--accent-press);
        scale: var(--scale-press);
    }

    @media (width < 43.75em) {
        .app-shell {
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 0;
            padding: 0 0 var(--app-shell-bottom);
        }

        .app-shell--tabs {
            --app-shell-bottom: calc(var(--size-tab-bar) + env(safe-area-inset-bottom));
        }

        .app-shell--fab {
            --sheet-clearance: calc(var(--fab-size) + 2 * var(--space-4));
        }

        .app-shell__main {
            flex: none;
            width: 100%;
            min-height: calc(100dvh - var(--size-top-bar) - var(--app-shell-bottom));
        }

        .app-shell__fab {
            display: flex;
        }
    }
}
</style>
