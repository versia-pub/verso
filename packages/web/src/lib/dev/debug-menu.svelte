<script lang="ts">
import Bug from "@lucide/svelte/icons/bug";
import X from "@lucide/svelte/icons/x";
import Button from "../ui/button.svelte";
import { useApp } from "../ui/app-context.ts";
import { createCast } from "./cast.ts";
import { createRemoteCast } from "./remote-cast.ts";
import { Seeding } from "./seeding.svelte.ts";
import { type SeedGroup, seedGroups } from "./seeds.ts";
import { createSignIn } from "./sign-in.ts";

const { session, client } = $derived(useApp());
const origin = location.origin;
// One cast per page load, which every run shares.
const cast = createCast({
    origin,
    signIn: createSignIn({ origin, visit: async (url) => (await fetch(url)).url }),
});
// The control server is behind the dev server's proxy.
const remote = createRemoteCast(`${origin}/_dev`);
const seeding = new Seeding();

let button = $state<HTMLButtonElement>();
let panel = $state<HTMLElement>();

const ready = $derived(session.signedIn && session.account !== undefined && client !== undefined);

// The stage is taken when the run starts, so an account switch can't change who it acts as.
const start = (groups: readonly SeedGroup[]): void => {
    const me = session.account;
    if (seeding.running || me === undefined || client === undefined) return;

    void seeding.run(groups, { client, me, cast, remote });
};

const close = (): void => {
    panel?.hidePopover();
    button?.focus();
};

const onkeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    close();
};
</script>

<div class="debug-menu">
    <button
        bind:this={button}
        type="button"
        class="debug-menu__button"
        aria-label="Debug menu"
        popovertarget="debug-menu-panel"
    >
        <Bug size={20} aria-hidden="true" />
    </button>

    <div
        bind:this={panel}
        id="debug-menu-panel"
        class="debug-menu__panel"
        popover="manual"
        aria-labelledby="debug-menu-title"
        role="dialog"
        tabindex="-1"
        {onkeydown}
    >
        <div class="debug-menu__head">
            <h2 id="debug-menu-title" class="debug-menu__title">Debug menu</h2>
            <Button variant="ghost" aria-label="Close debug menu" onclick={close}>
                <X size={20} aria-hidden="true" />
            </Button>
        </div>

        {#if ready}
            <Button
                aria-disabled={seeding.running}
                onclick={() => start(seedGroups)}
            >
                Seed everything
            </Button>
        {:else}
            <p class="debug-menu__note">Log in to seed data.</p>
        {/if}

        <p class="debug-menu__status" role="status">{seeding.status}</p>

        {#if seeding.failures.length > 0}
            <div class="debug-menu__errors" role="alert" aria-labelledby="debug-menu-failed">
                <p id="debug-menu-failed" class="debug-menu__error-title">Failed</p>
                <ul class="debug-menu__error-list">
                    {#each seeding.failures as failure (failure.id)}
                        <li><strong>{failure.label}:</strong> {failure.message}</li>
                    {/each}
                </ul>
            </div>
        {/if}

        {#if ready}
            <div class="debug-menu__groups">
            {#each seedGroups as group (group.id)}
                <section class="debug-menu__group" aria-labelledby="debug-menu-{group.id}">
                    <h3 id="debug-menu-{group.id}" class="debug-menu__heading">{group.label}</h3>
                    <div class="debug-menu__seeds">
                        {#each group.seeds as seed (seed.id)}
                            <Button
                                variant="soft"
                                aria-disabled={seeding.running}
                                onclick={() => start([{ ...group, seeds: [seed] }])}
                            >
                                {seed.label}
                            </Button>
                        {/each}
                    </div>
                </section>
            {/each}
            </div>
        {/if}
    </div>
</div>

<style>
@layer components {
    .debug-menu {
        --debug-bottom: var(--space-4);
        --debug-panel-bottom: calc(var(--debug-bottom) + var(--size-target) + var(--space-2));
    }

    .debug-menu__button {
        position: fixed;
        inset-inline-end: var(--space-4);
        bottom: var(--debug-bottom);
        z-index: 4;
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    @media (hover: hover) {
        .debug-menu__button:hover {
            background: var(--soft);
        }
    }

    .debug-menu__panel {
        position: fixed;
        inset: auto;
        inset-inline-end: var(--space-4);
        bottom: var(--debug-panel-bottom);
        display: none;
        flex-direction: column;
        gap: var(--space-3);
        box-sizing: border-box;
        width: min(22rem, calc(100vw - 2 * var(--space-4)));
        max-height: calc(100dvh - var(--debug-panel-bottom) - var(--space-4));
        margin: 0;
        padding: var(--space-3);
        overflow-y: auto;
        border: 1px solid var(--border);
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        overscroll-behavior: contain;
        transition:
            opacity var(--duration-base) var(--ease-out),
            display var(--duration-base) allow-discrete,
            overlay var(--duration-base) allow-discrete;

        &:popover-open {
            display: flex;
        }

        &:not(:popover-open) {
            opacity: 0;
        }

        @starting-style {
            &:popover-open {
                opacity: 0;
            }
        }
    }

    .debug-menu__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
    }

    .debug-menu__title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-lg);
        letter-spacing: var(--tracking-heading);
    }

    /* Scrolls by itself, so the status and failures stay in view. The padding keeps focus rings whole. */
    .debug-menu__groups {
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
        min-height: 8rem;
        margin: 0 calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
        padding: 0 var(--space-2) var(--space-2);
        overflow-y: auto;
        scroll-padding: var(--space-2);
        overscroll-behavior: contain;
    }

    .debug-menu__group {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
    }

    .debug-menu__heading {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 700;
    }

    .debug-menu__seeds {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
    }

    .debug-menu__note,
    .debug-menu__status {
        margin: 0;
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }

    .debug-menu__status {
        /* Keeps its line when empty, so the buttons below don't move. */
        min-height: calc(var(--leading) * 1em);
        color: var(--muted);
    }

    .debug-menu__errors {
        flex: none;
        max-height: 10rem;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: var(--space-3);
        border: 1px solid var(--danger);
        border-radius: var(--radius-md);
        color: var(--danger);
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }

    .debug-menu__error-title {
        margin: 0 0 var(--space-1);
        font-weight: 700;
    }

    .debug-menu__error-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        margin: 0;
        padding-inline-start: var(--space-4);
        white-space: pre-wrap;
    }

    /* Above the tab bar and level with the New post button, but on the other side. */
    @media (width < 43.75em) {
        .debug-menu {
            --debug-bottom: calc(var(--size-tab-bar) + env(safe-area-inset-bottom) + var(--space-4));
        }

        .debug-menu__button {
            inset-inline-end: auto;
            inset-inline-start: var(--space-4);
        }

        .debug-menu__panel {
            inset-inline-end: auto;
            inset-inline-start: var(--space-4);
        }
    }
}
</style>
