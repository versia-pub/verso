<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import type { Instance } from "../api/mod.ts";
import { currentEntry, type NavEntry } from "../routes/nav.ts";
import type { Session } from "../session/state.svelte.ts";
import AccountMenu from "./account-menu.svelte";
import { brandIcon } from "./brand.ts";
import Button from "./button.svelte";
import NavIcon from "./nav-icon.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    session: Session;
    instance: Instance | undefined;
    /** The entries the viewer may see. */
    entries: readonly NavEntry[];
    pathname: string;
    /** Called when the viewer asks for a new post. */
    onCompose: () => void;
};

let { session, instance, entries, pathname, onCompose, ...rest }: Props = $props();

const current = $derived(currentEntry(entries, pathname));
const icon = $derived(instance === undefined ? undefined : brandIcon(instance.icon));
const title = $derived(instance?.title ?? "Verso");
</script>

<header {...rest} class="side-nav">
    <div class="side-nav__brand">
        {#if icon !== undefined}
            <img class="side-nav__logo" src={icon} alt="" />
        {:else}
            <span class="side-nav__logo side-nav__logo--letter" aria-hidden="true">
                {Array.from(title)[0]?.toUpperCase()}
            </span>
        {/if}
        <div class="side-nav__names">
            <p class="side-nav__title">{title}</p>
            {#if instance !== undefined && instance.domain !== title}
                <p class="side-nav__domain">{instance.domain}</p>
            {/if}
        </div>
    </div>

    <nav class="side-nav__nav" aria-label="Main">
        <ul class="side-nav__list">
            {#each entries as entry (entry.href)}
                <li>
                    <a
                        class="side-nav__link"
                        href={entry.href}
                        aria-current={entry === current ? "page" : undefined}
                    >
                        <NavIcon icon={entry.icon} />
                        {entry.label}
                    </a>
                </li>
            {/each}
        </ul>
    </nav>

    <div class="side-nav__foot">
        {#if session.signedIn}
            <Button onclick={onCompose}>
                <NavIcon icon="pen" size={18} />
                New post
            </Button>
        {/if}
        {#if !session.loading}
            <AccountMenu {session} />
        {/if}
    </div>
</header>

<style>
@layer components {
    .side-nav {
        --side-nav-width: 15rem;
        /* One inset for the brand tile and the nav icons, so they share an edge. */
        --side-nav-inset: 0.875rem;
        position: sticky;
        top: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        min-width: 12.5rem;
        max-width: var(--side-nav-width);
        height: calc(100dvh - 2 * var(--space-5));
    }

    .side-nav__brand {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-1) var(--side-nav-inset) var(--space-4);
    }

    .side-nav__logo {
        flex: none;
        width: var(--size-avatar);
        height: var(--size-avatar);
        border-radius: var(--radius-md);
        object-fit: cover;
    }

    .side-nav__logo--letter {
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--soft);
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
    }

    .side-nav__names {
        min-width: 0;
    }

    .side-nav__title,
    .side-nav__domain {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .side-nav__title {
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        line-height: var(--leading-tight);
    }

    .side-nav__domain {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    /* The padding leaves room for the focus ring, which the scroll container would clip. */
    .side-nav__nav {
        min-height: 0;
        margin: calc(-1 * var(--space-2));
        padding: var(--space-2);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .side-nav__list {
        display: grid;
        gap: var(--space-1);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .side-nav__link {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
        padding: 0 var(--side-nav-inset);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 500;
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-current="page"] {
            background: var(--accent-soft);
            color: var(--current-text);
            font-weight: 600;
        }
    }

    .side-nav__foot {
        display: grid;
        gap: var(--space-3);
        margin-top: auto;
        flex: none;
    }

    @media (width < 43.75em) {
        .side-nav {
            display: none;
        }
    }

    @media (hover: hover) {
        .side-nav__link:hover {
            background: var(--soft);
        }

        .side-nav__link[aria-current="page"]:hover {
            background: var(--accent-soft);
        }
    }
}
</style>
