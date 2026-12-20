<script lang="ts">
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/onest";
import "../lib/ui/tokens.css";
import "../lib/ui/base.css";
import "../lib/ui/popover-surface.css";
import "../lib/ui/view-transition.css";
import type { Snippet } from "svelte";
import { onNavigate } from "$app/navigation";
import { page } from "$app/state";
import { createClient, type Instance } from "../lib/api/mod.ts";
import {
    type Appearance,
    appearanceOf,
    applyAppearance,
    crossfades,
    saveSnapshot,
} from "../lib/app/appearance.ts";
import { ComposerHost } from "../lib/app/composer-host.svelte.ts";
import { crossfade, transitionNavigation } from "../lib/app/view-transition-dom.ts";
import { Runtime } from "../lib/app/runtime.svelte.ts";
import { messageOf } from "../lib/errors.ts";
import NotificationsPanel from "../lib/features/notifications/notifications-panel.svelte";
import SettingsMenu from "../lib/features/settings/settings-menu.svelte";
import { navEntries, visibleEntries } from "../lib/routes/nav.ts";
import { settingsTopBar } from "../lib/routes/settings.ts";
import { browserContext } from "../lib/session/browser.ts";
import { Preferences } from "../lib/session/preferences/state.svelte.ts";
import { createSession } from "../lib/session/state.svelte.ts";
import { deviceStore } from "../lib/session/stored.ts";
import ComposerDialog from "../lib/features/compose/composer-dialog.svelte";
import { type AppError, provideApp } from "../lib/ui/app-context.ts";
import AppShell from "../lib/ui/app-shell.svelte";
import { ToastsState } from "../lib/ui/toasts.svelte.ts";

let { children }: { children: Snippet } = $props();

onNavigate(transitionNavigation);

const session = createSession(browserContext());
let instance = $state.raw<Instance>();
let instanceError = $state<string>();
let started = false;
const toasts = new ToastsState();
// Replies then show without their parent, so the viewer should know.
const lookupFailed = (): void => toasts.show("Couldn't load some posts.", "error");

const runtime = new Runtime({
    origin: location.origin,
    session,
    instance: () => instance,
    onLookupError: lookupFailed,
});
const composer = new ComposerHost(session);
const preferences = new Preferences({ session });

provideApp({
    session,
    get instance() {
        return instance;
    },
    get client() {
        return runtime.current?.client;
    },
    get store() {
        return runtime.current?.store;
    },
    get live() {
        return runtime.current?.live;
    },
    get notifications() {
        return runtime.current?.notifications;
    },
    get actions() {
        return runtime.current?.actions;
    },
    get relationships() {
        return runtime.current?.relationships;
    },
    get lookup() {
        return runtime.current?.lookup;
    },
    get errors() {
        return errors;
    },
    toasts,
    composer,
    preferences,
});

// The latest, so a crossfade that starts its update late still applies what is current.
let appearance: Appearance | undefined;
const applyLatest = (): void => {
    if (appearance !== undefined) {
        applyAppearance(document.documentElement, document.head, appearance);
    }
};

// The account is known only once it is checked, and app.html has applied its snapshot until then.
$effect(() => {
    if (session.loading) return;

    const next = appearanceOf((key) => preferences.get(key));
    const fade = crossfades(appearance, next);
    appearance = next;

    if (fade) crossfade(applyLatest);
    else applyLatest();
    saveSnapshot(deviceStore(), next);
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

const onSettings = $derived(
    page.url.pathname === "/settings" || page.url.pathname.startsWith("/settings/"),
);

const shell = $derived({
    session,
    instance,
    entries,
    pathname: page.url.pathname,
    errors,
    toasts,
    onCompose: () => composer.open(),
    aside: session.signedIn && !onNotifications && !onSettings ? notifications : undefined,
    sideMenu: onSettings ? settingsMenu : undefined,
    sideMenuLabel: "Settings",
    topBar: onSettings ? settingsTopBar(page.url.pathname) : undefined,
    wide: onSettings,
    badges: { "/notifications": runtime.current?.notifications?.unread.count ?? 0 },
});

const loadInstance = async (): Promise<void> => {
    try {
        instance = await createClient(location.origin).instance.get();
        instanceError = undefined;
    } catch (thrown) {
        instanceError = `Couldn't load the instance: ${messageOf(thrown)}`;
    }
};

$effect(() => {
    if (bare || started) return;
    started = true;

    void session.start();
    void loadInstance();
});

// Pages the server renders put their view here, until the app starts.
$effect(() => {
    document.querySelector("main.verso-view")?.remove();
});

// Only the dev server has the menu: a build replaces `DEV` with false, so it has no chunk for it.
const debugMenu = import.meta.env.DEV ? import("../lib/dev/debug-menu.svelte") : undefined;
</script>

{#snippet notifications()}
    <NotificationsPanel />
{/snippet}

{#snippet settingsMenu()}
    <SettingsMenu />
{/snippet}

{#if bare}
    {@render children()}
{:else}
    <AppShell {...shell}>{@render children()}</AppShell>
    {#if session.signedIn && composer.composing !== undefined}
        {@const { id, target, opener } = composer.composing}
        {#key `${id}:${session.currentId}`}
            <ComposerDialog {target} {opener} onClose={composer.ended} />
        {/key}
    {/if}
    {#if debugMenu !== undefined}
        {#await debugMenu then { default: DebugMenu }}
            <DebugMenu />
        {/await}
    {/if}
{/if}
