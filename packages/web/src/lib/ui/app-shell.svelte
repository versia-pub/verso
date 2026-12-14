<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../api/mod.ts";
import type { NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import type { AppError } from "./app-context.ts";
import Button from "./button.svelte";
import NavIcon from "./nav-icon.svelte";
import SideNav from "./side-nav.svelte";
import TabBar from "./tab-bar.svelte";
import ToastList from "./toasts.svelte";
import type { ToastsState } from "./toasts.svelte.ts";
import TopBar from "./top-bar.svelte";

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
    /** Called when the viewer asks for a new post. */
    onCompose: () => void;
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
    badges,
    onCompose,
    ...rest
}: Props = $props();

const title = $derived(instance?.title ?? "Verso");
const tabs = $derived(entries.filter(({ phone }) => phone === "tab"));
const menu = $derived(entries.filter(({ phone }) => phone === "menu"));
</script>

<a class="app-shell__skip" href="#main">Skip to content</a>

<div
    {...rest}
    class="app-shell"
    class:app-shell--tabs={tabs.length > 1}
    class:app-shell--fab={session.signedIn}
    class:app-shell--aside={aside !== undefined}
>
    <SideNav {session} {instance} {entries} {pathname} {badges} {onCompose} />
    <TopBar {session} entries={menu} {title} {pathname} />

    <main id="main" class="app-shell__main" tabindex="-1">
        <div class="app-shell__alerts">
            {#each errors as error (error.id)}
                <div class="app-shell__alert">
                    <p id="app-shell-error-{error.id}" class="app-shell__message" role="alert">
                        {error.message}
                    </p>
                    {#if error.retry !== undefined}
                        <Button
                            variant="soft"
                            aria-describedby="app-shell-error-{error.id}"
                            onclick={error.retry}
                        >
                            Retry
                        </Button>
                    {/if}
                </div>
            {/each}
        </div>

        {@render children()}

        {#if session.signedIn}
            <button type="button" class="app-shell__fab" aria-label="New post" onclick={onCompose}>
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
        <TabBar entries={tabs} {pathname} {badges} />
    {/if}

    <ToastList {toasts} />
</div>

<style>
@layer components {
    .app-shell {
        --fab-size: 60px;
        --app-shell-bottom: calc(env(safe-area-inset-bottom) + var(--space-3));
        --app-shell-aside-min: 0px;
        /* Equal side tracks keep the main column on the viewport's centre while they fit. */
        display: grid;
        grid-template-columns:
            minmax(12.5rem, 1fr) minmax(0, 42.5rem) minmax(var(--app-shell-aside-min), 1fr);
        align-items: start;
        gap: var(--space-5);
        min-height: 100dvh;
        padding: var(--space-5);

        &.app-shell--aside {
            --app-shell-aside-min: 20rem;
        }
    }

    .app-shell__skip {
        position: absolute;
        inset-inline-start: var(--space-2);
        top: var(--space-2);
        z-index: 10;
        padding: var(--space-2) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--surface);

        &:not(:focus) {
            clip-path: inset(50%);
            width: 1px;
            height: 1px;
            overflow: hidden;
        }
    }

    .app-shell__main {
        display: flex;
        grid-area: 1 / 2;
        flex-direction: column;
        gap: var(--space-4);
        min-width: 0;
        min-height: calc(100dvh - 2 * var(--space-5));

        &:focus {
            outline: none;
        }
    }

    /* Over a picture the nav needs a surface, drawn around it so its content stays put. It fades
       with the picture. */
    .app-shell:has(:global(.page-backdrop)) :global(.side-nav) {
        isolation: isolate;

        &::before {
            content: "";
            position: absolute;
            inset: calc(-1 * var(--space-3));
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

    .app-shell__alert {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        border: 1px solid var(--danger);
        border-radius: var(--radius-lg);
        background: color-mix(in srgb, var(--danger) 10%, var(--surface));
        color: var(--text);
    }

    .app-shell__message {
        margin: 0;
    }

    .app-shell__alerts {
        display: grid;
        gap: var(--space-2);

        &:empty {
            display: none;
        }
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
            padding-inline: var(--space-3);
        }

        .app-shell__fab {
            display: flex;
        }
    }
}
</style>
