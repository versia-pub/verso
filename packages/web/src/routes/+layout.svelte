<script lang="ts">
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/onest";
import "../lib/ui/tokens.css";
import "../lib/ui/base.css";
import { type Snippet, untrack } from "svelte";
import { page } from "$app/state";
import { type Client, createClient, type Instance } from "../lib/api/mod.ts";
import { startAccount } from "../lib/live/account.ts";
import { startGuest } from "../lib/live/guest.ts";
import type { LiveState } from "../lib/live/state.svelte.ts";
import { navEntries, visibleEntries } from "../lib/routes/nav.ts";
import { browserContext } from "../lib/session/browser.ts";
import { createSession } from "../lib/session/state.svelte.ts";
import type { StatusActions } from "../lib/store/actions.ts";
import type { StoreState } from "../lib/store/state.svelte.ts";
import { type AppError, provideApp } from "../lib/ui/app-context.ts";
import AppShell from "../lib/ui/app-shell.svelte";
import NotificationsPanel from "../lib/ui/notifications-panel.svelte";
import { ToastsState } from "../lib/ui/toasts.svelte.ts";

let { children }: { children: Snippet } = $props();

const session = createSession(browserContext());
let instance = $state.raw<Instance>();
let instanceError = $state<string>();
let started = false;
let client = $state.raw<Client>();
let store = $state.raw<StoreState>();
let live = $state.raw<LiveState>();
let actions = $state.raw<StatusActions>();
const toasts = new ToastsState();

provideApp({
    session,
    get instance() {
        return instance;
    },
    get client() {
        return client;
    },
    get store() {
        return store;
    },
    get live() {
        return live;
    },
    get actions() {
        return actions;
    },
    get errors() {
        return errors;
    },
    toasts,
});

// The login callback finishes storing the account first, so it is started after that.
const bare = $derived(page.url.pathname === "/oauth/web-callback");
const pending = $derived(
    session.loading ||
        (!session.signedIn && instance === undefined && instanceError === undefined),
);
const entries = $derived(
    pending ? [] : visibleEntries(
        navEntries,
        session.account,
        instance?.configuration.permissions.anonymous ?? [],
        session.signedIn,
    ),
);
const errors = $derived.by((): AppError[] => {
    const shown: AppError[] = [];

    if (session.error !== undefined) {
        shown.push({
            id: "session",
            message: session.error,
            retry: session.signedIn && session.account === undefined
                ? () => void session.retry()
                : undefined,
        });
    }
    if (instanceError !== undefined) {
        shown.push({ id: "instance", message: instanceError, retry: () => void loadInstance() });
    }

    return shown;
});

const shell = $derived({
    session,
    instance,
    entries,
    pathname: page.url.pathname,
    errors,
    toasts,
    aside: session.signedIn ? notifications : undefined,
});

const loadInstance = async (): Promise<void> => {
    try {
        instance = await createClient(location.origin).instance.get();
        instanceError = undefined;
    } catch (thrown) {
        instanceError = `Couldn't load the instance: ${
            thrown instanceof Error ? thrown.message : String(thrown)
        }`;
    }
};

$effect(() => {
    if (bare || started) return;
    started = true;

    void session.start();
    void loadInstance();
});

const accountId = $derived(session.account?.id);
const token = $derived(session.current?.token);

// Each account has its own store and connection, which end with the account.
$effect(() => {
    if (accountId === undefined || token === undefined) return;

    // Read untracked, so the connection isn't rebuilt when the instance loads.
    const url = untrack(() => instance?.configuration.urls.streaming);
    const account = startAccount(location.origin, token, url);
    client = account.client;
    store = account.store;
    live = account.live;
    actions = account.actions;

    return () => {
        account.stop();
        client = undefined;
        store = undefined;
        live = undefined;
        actions = undefined;
    };
});

// A signed-out visitor reads public timelines through a client with no token and no connection.
$effect(() => {
    if (session.loading || session.signedIn) return;

    const guest = startGuest(location.origin);
    client = guest.client;
    store = guest.store;

    // The account's effect may already have replaced them.
    return () => {
        if (client === guest.client) client = undefined;
        if (store === guest.store) store = undefined;
    };
});

// Pages the server renders put their view here, until the app starts.
$effect(() => {
    document.querySelector("main.verso-view")?.remove();
});
</script>

{#snippet notifications()}
    <NotificationsPanel />
{/snippet}

{#if bare}
    {@render children()}
{:else}
    <AppShell {...shell}>{@render children()}</AppShell>
{/if}
