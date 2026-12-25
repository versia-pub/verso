<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { afterNavigate } from "$app/navigation";
import type { Instance } from "../api/mod.ts";
import type { PageRefresh } from "../app/page-refresh.svelte.ts";
import { type NavEntry, youEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import type { AppError } from "./app-context.ts";
import Announcer from "./announcer.svelte";
import Button from "./button.svelte";
import { keepFocus } from "./keep-focus.ts";
import ListNotice from "./list-notice.svelte";
import NavIcon from "./nav-icon.svelte";
import PullRefresh from "./pull-refresh.svelte";
import { scrolledTo, type ScrollHide, shownAt } from "./scroll-hide.ts";
import SideNav from "./side-nav.svelte";
import { nameOf } from "./status/name.ts";
import TabBar from "./tab-bar.svelte";
import ToastList from "./toasts.svelte";
import type { ToastsState } from "./toasts.svelte.ts";
import TopBar, { type TopBarContent } from "./top-bar.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    session: Session;
    instance: Instance | undefined;
    /** The entries the viewer may see. */
    entries: readonly NavEntry[];
    pathname: string;
    /** What went wrong, shown above the page. */
    errors: readonly AppError[];
    /** The messages shown over the page. */
    toasts: ToastsState;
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
    /** Lets the main column run on under the side column's track, for a page with no side column. */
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
    errors,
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
const viewer = $derived(
    you === undefined ? undefined : {
        name: session.account === undefined ? you : nameOf(session.account),
        src: session.account?.avatar_static,
    },
);
const menu = $derived(entries.filter(({ phone }) => phone === "menu"));
const onrefresh = $derived(refresh.current && (() => void refresh.run()));

const hasFab = $derived(session.signedIn && fab);

let main: HTMLElement | undefined = $state();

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
    class:app-shell--aside={aside !== undefined}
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

    <main id="main" class="app-shell__main" tabindex="-1" bind:this={main}>
        {#if refresh.current !== undefined}
            <PullRefresh {refresh} />
        {/if}

        <div class="app-shell__alerts">
            {#each errors as error (error.id)}
                <!-- A notice can go by itself, with focus on its Retry. -->
                <div {@attach keepFocus(() => main)}>
                    <ListNotice
                        tone={error.tone}
                        id="app-shell-error-{error.id}"
                        message={error.message}
                        alert={error.tone === "danger"}
                    >
                        {#if error.retry !== undefined}
                            <Button
                                variant="soft"
                                class="app-shell__retry"
                                aria-describedby="app-shell-error-{error.id}"
                                aria-disabled={error.busy ? "true" : undefined}
                                onclick={error.busy ? undefined : error.retry}
                            >
                                {error.busy ? "Retrying…" : "Retry"}
                            </Button>
                        {/if}
                    </ListNotice>
                </div>
            {/each}
        </div>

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
        --fab-size: 56px;
        --app-shell-bottom: calc(env(safe-area-inset-bottom) + var(--space-3));
        --app-shell-aside-min: 0px;
        --app-shell-end: max(var(--space-5), env(safe-area-inset-bottom));
        /* Equal side tracks keep the main column on the viewport's centre while they fit. */
        display: grid;
        grid-template-columns:
            minmax(12.5rem, 1fr) minmax(0, 42.5rem) minmax(var(--app-shell-aside-min), 1fr);
        align-items: start;
        gap: var(--space-5);
        min-height: 100dvh;
        /* A phone on its side has this layout, with the notch on the left or right. */
        padding: var(--space-5) max(var(--space-5), env(safe-area-inset-right))
            var(--app-shell-end) max(var(--space-5), env(safe-area-inset-left));

        &.app-shell--aside {
            --app-shell-aside-min: 20rem;
        }
    }

    .app-shell--wide .app-shell__main {
        grid-column: 2 / 4;
        max-width: 60rem;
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
        min-height: calc(100dvh - var(--space-5) - var(--app-shell-end));

        &:focus {
            outline: none;
        }
    }

    /* Over a picture the nav needs a surface, drawn past its sides so its content stays put.
       It fades with the picture. */
    .app-shell:has(:global(.page-backdrop)) :global(.side-nav) {
        isolation: isolate;

        &::before {
            content: "";
            position: absolute;
            inset-block: 0;
            inset-inline: calc(-1 * var(--space-3));
            z-index: -1;
            border: 1px solid var(--border);
            border-radius: var(--radius-lg);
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
        top: var(--space-5);
        grid-area: 1 / 3;
        justify-self: end;
        width: 100%;
        max-width: 23.75rem;
    }

    .app-shell__alerts {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);

        &:empty {
            display: none;
        }
    }

    .app-shell__alerts :global(.list-notice) {
        margin: 0;
    }

    /* The page behind a calm notice is nearly its colour. */
    .app-shell__alerts :global(.list-notice:not(.list-notice--danger)) {
        border: 1px solid var(--border);
    }

    /* Wraps beside the button, until it would be too narrow to read. */
    .app-shell__alerts :global(.list-notice__message) {
        flex: 1 1 0;
        min-width: min(10rem, 100%);
    }

    /* As wide as "Retrying…", so that its text changes in place. */
    .app-shell__alerts :global(.list-notice__actions:has(.app-shell__retry)) {
        min-width: min(7rem, 100%);
    }

    .app-shell__alerts :global(.app-shell__retry) {
        flex: 1;

        &[aria-disabled="true"] {
            color: var(--muted);
            opacity: 1;
        }
    }

    /* An open dialog's own list stands in, as this one would show blurred behind its scrim. */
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
        padding: 0;
        border: 0;
        border-radius: var(--radius-xl);
        background: var(--accent);
        color: var(--on-accent);
        cursor: pointer;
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
            background: color-mix(in oklab, var(--accent) 92%, var(--on-accent));
        }
    }

    .app-shell__fab:active {
        background: color-mix(in oklab, var(--accent) 88%, var(--on-accent));
        scale: var(--scale-press);
    }

    @media (width < 68.75em) {
        .app-shell.app-shell--aside {
            --app-shell-aside-min: 0px;
        }

        .app-shell__aside {
            display: none;
        }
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

        .app-shell__alerts {
            padding: var(--space-3) var(--space-3) 0;
        }

        .app-shell__fab {
            display: flex;
        }
    }
}
</style>
