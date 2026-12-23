<script lang="ts">
import { MediaQuery } from "svelte/reactivity";
import Bug from "@lucide/svelte/icons/bug";
import X from "@lucide/svelte/icons/x";
import type { Client } from "../api/mod.ts";
import Button from "../ui/button.svelte";
import { useApp } from "../ui/app-context.ts";
import { Menu, MenuContent, MenuTrigger } from "../ui/menu/mod.ts";
import { createCast } from "./cast.ts";
import { makePicture } from "./picture.ts";
import { createRemoteCast } from "./remote-cast.ts";
import { Overrides } from "./overrides.svelte.ts";
import { Seeding } from "./seeding.svelte.ts";
import { type SeedGroup, seedGroups } from "./seeds.ts";
import { createSignIn } from "./sign-in.ts";
import StatesPanel from "./states-panel.svelte";

const { session, client, store } = $derived(useApp());
const origin = location.origin;
// One cast per page load, which every run shares.
const cast = createCast({
    origin,
    signIn: createSignIn({ origin, visit: async (url) => (await fetch(url)).url }),
});
// The control server is behind the dev server's proxy.
const remote = createRemoteCast(`${origin}/_dev`);
const seeding = new Seeding();
const signedClient = (): Client => {
    if (client === undefined) throw new Error("Not signed in.");

    return client;
};
// Kept here, not in the panel, since the menu's content is gone while it is closed.
const overrides = $derived(
    store === undefined ? undefined : new Overrides({
        store: store.store,
        fetchers: {
            account: async (id) => await signedClient().accounts.get(id),
            status: async (id) => await signedClient().statuses.get(id),
        },
        me: () => session.account,
        makeBackground: () =>
            URL.createObjectURL(
                makePicture({ width: 1280, height: 720, from: [250, 190, 60], to: [200, 60, 90] }),
            ),
        revokeBackground: (url) => URL.revokeObjectURL(url),
    }),
);
$effect(() => {
    const current = overrides;

    return () => current?.dispose();
});
const wide = new MediaQuery("width >= 43.75em");

const ready = $derived(session.signedIn && session.account !== undefined && client !== undefined);

// The stage is taken when the run starts, so an account switch can't change who it acts as.
const start = (groups: readonly SeedGroup[]): void => {
    const me = session.account;
    if (seeding.running || me === undefined || client === undefined) return;

    void seeding.run(groups, { client, me, cast, remote });
};
</script>

<div class="debug-menu">
    <Menu role="dialog">
        <MenuTrigger variant="icon" class="debug-menu__button" aria-label="Debug menu">
            <Bug size={20} aria-hidden="true" />
        </MenuTrigger>

        <MenuContent
            placement="above"
            align={wide.current ? "end" : "start"}
            aria-labelledby="debug-menu-title"
        >
            <div class="debug-menu__panel">
                <div class="debug-menu__head">
                    <h2 id="debug-menu-title" class="debug-menu__title">Debug menu</h2>
                    <Button variant="icon" aria-label="Close debug menu">
                        <X size={20} aria-hidden="true" />
                    </Button>
                </div>

                {#if ready}
                    <Button
                        data-keep-open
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
                        {#if overrides !== undefined}
                            <StatesPanel {overrides} />
                        {/if}
                    {#each seedGroups as group (group.id)}
                        <section class="debug-menu__group" aria-labelledby="debug-menu-{group.id}">
                            <h3 id="debug-menu-{group.id}" class="debug-menu__heading">{group.label}</h3>
                            <div class="debug-menu__seeds" data-keep-open>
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
        </MenuContent>
    </Menu>
</div>

<style>
@layer components {
    .debug-menu {
        --debug-bottom: var(--space-4);
        --debug-panel-bottom: calc(var(--debug-bottom) + var(--size-target) + var(--space-2));
        --debug-width: min(22rem, 100vw - 2 * var(--space-4));
        --popover-width: var(--debug-width);
    }

    .debug-menu :global(.debug-menu__button) {
        position: fixed;
        inset-inline-end: var(--space-4);
        bottom: var(--debug-bottom);
        z-index: 4;
        border-color: var(--pop-border);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);

        @media (hover: hover) {
            &:hover {
                background: color-mix(in oklab, var(--surface) 92%, var(--text));
            }
        }

        &:active {
            background: color-mix(in oklab, var(--surface) 88%, var(--text));
        }
    }

    /* The popover's padding and border come off the width and the room above the button. */
    .debug-menu__panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        padding: var(--space-1);
        width: calc(var(--debug-width) - 2 * var(--space-2) - 2px);
        max-height: calc(100dvh - var(--debug-panel-bottom) - var(--space-4) - 2 * var(--space-2) -
            2px);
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
        padding-inline-start: var(--space-4);
        list-style: disc;
        white-space: pre-wrap;
    }

    /* Above the tab bar and level with the New post button, but on the other side. */
    @media (width < 43.75em) {
        .debug-menu {
            --debug-bottom: calc(var(--size-tab-bar) + env(safe-area-inset-bottom) + var(--space-4));
        }

        .debug-menu :global(.debug-menu__button) {
            inset-inline-end: auto;
            inset-inline-start: var(--space-4);
        }

        /* The menu is a bottom sheet here, which the panel fills under its handle. */
        .debug-menu__panel {
            width: auto;
            max-height: calc(100dvh - var(--space-6) - 1.25rem - 2 * var(--space-2) - 1px -
                env(safe-area-inset-bottom));
        }
    }
}
</style>
