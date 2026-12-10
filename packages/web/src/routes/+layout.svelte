<script lang="ts">
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/onest";
import "../lib/ui/tokens.css";
import "../lib/ui/base.css";
import { type Snippet, untrack } from "svelte";
import { page } from "$app/state";
import { type Client, createClient, type Instance } from "../lib/api/mod.ts";
import NotificationsPanel from "../lib/features/notifications/notifications-panel.svelte";
import { NotificationsState } from "../lib/features/notifications/notifications.svelte.ts";
import { startAccount } from "../lib/live/account.ts";
import { startGuest } from "../lib/live/guest.ts";
import type { LiveState } from "../lib/live/state.svelte.ts";
import { navEntries, visibleEntries } from "../lib/routes/nav.ts";
import { browserContext } from "../lib/session/browser.ts";
import { createSession } from "../lib/session/state.svelte.ts";
import type { StatusActions } from "../lib/store/actions.ts";
import type { StatusLookup } from "../lib/store/lookup.ts";
import type { StoreState } from "../lib/store/state.svelte.ts";
import ComposerDialog from "../lib/features/compose/composer-dialog.svelte";
import { type AppError, type ComposerTarget, provideApp } from "../lib/ui/app-context.ts";
import AppShell from "../lib/ui/app-shell.svelte";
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
let lookup = $state.raw<StatusLookup>();
let notificationState = $state.raw<NotificationsState>();
const toasts = new ToastsState();
// Replies then show without their parent, so the viewer should know.
const lookupFailed = (): void => toasts.show("Couldn't load some posts.", "error");

// Each opening is its own dialog, and one that replaces another saves its draft as it goes.
let composing = $state.raw<{ id: number; target: ComposerTarget; opener: Element | null }>();
let closes = $state(0);
let opened = 0;
const composer = {
    open: (target: ComposerTarget = {}): void => {
        composing = { id: ++opened, target, opener: composing?.opener ?? document.activeElement };
    },

    get closes() {
        return closes;
    },
};

// A dialog that was closed is done with. One that was removed is replaced or has no page left.
const composerEnded = (reason: "closed" | "removed"): void => {
    if (reason === "closed") composing = undefined;
    closes++;
};

// A dialog unmounted by signing out must not open again for the next account.
$effect(() => {
    if (!session.signedIn) composing = undefined;
});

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
    get notifications() {
        return notificationState;
    },
    get actions() {
        return actions;
    },
    get lookup() {
        return lookup;
    },
    get errors() {
        return errors;
    },
    toasts,
    composer,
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

const onNotifications = $derived(
    page.url.pathname === "/notifications" || page.url.pathname.startsWith("/notifications/"),
);

const shell = $derived({
    session,
    instance,
    entries,
    pathname: page.url.pathname,
    errors,
    toasts,
    onCompose: () => composer.open(),
    aside: session.signedIn && !onNotifications ? notifications : undefined,
    badges: { "/notifications": notificationState?.unread.count ?? 0 },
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
    const requestCount = untrack(() => session.account?.source?.follow_requests_count ?? 0);
    let state: NotificationsState | undefined;
    const account = startAccount(
        location.origin,
        token,
        url,
        (n) => state?.notified(n),
        () => state?.refreshUnread(),
        lookupFailed,
    );
    state = new NotificationsState(
        account.client,
        account.store,
        account.notifications,
        requestCount,
    );
    const keepUpToDate = state.keepUpToDate(account.live.live);
    void state.start();
    client = account.client;
    store = account.store;
    live = account.live;
    actions = account.actions;
    lookup = account.lookup;
    notificationState = state;

    return () => {
        keepUpToDate();
        account.stop();
        client = undefined;
        store = undefined;
        live = undefined;
        actions = undefined;
        lookup = undefined;
        notificationState = undefined;
        state = undefined;
    };
});

// A signed-out visitor reads public timelines through a client with no token and no connection.
$effect(() => {
    if (session.loading || session.signedIn) return;

    const guest = startGuest(location.origin, lookupFailed);
    client = guest.client;
    store = guest.store;
    lookup = guest.lookup;

    // The account's effect may already have replaced them.
    return () => {
        if (client === guest.client) client = undefined;
        if (store === guest.store) store = undefined;
        if (lookup === guest.lookup) lookup = undefined;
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
    {#if session.signedIn && composing !== undefined}
        {@const { id, target, opener } = composing}
        {#key `${id}:${session.currentId}`}
            <ComposerDialog {target} {opener} onClose={composerEnded} />
        {/key}
    {/if}
{/if}
