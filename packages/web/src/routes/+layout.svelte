<script lang="ts">
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/onest";
import "../lib/ui/tokens.css";
import "../lib/ui/base.css";
import "../lib/ui/popover-surface.css";
import "../lib/ui/view-transition.css";
import "../lib/ui/type.css";
import { untrack } from "svelte";
import { version } from "$app/env";
import { afterNavigate, beforeNavigate, onNavigate, pushState } from "$app/navigation";
import { page } from "$app/state";
import { MediaQuery } from "svelte/reactivity";
import { createClient } from "../lib/api/mod.ts";
import {
    type Appearance,
    appearanceOf,
    applyAppearance,
    crossfades,
    saveSnapshot,
} from "../lib/app/appearance.ts";
import { PageRefresh } from "../lib/app/page-refresh.svelte.ts";
import { PageTopBar } from "../lib/app/page-top-bar.svelte.ts";
import { ComposerHost } from "../lib/app/composer-host.svelte.ts";
import { DialogHost } from "../lib/app/dialog-host.svelte.ts";
import { Outbox } from "../lib/app/outbox.svelte.ts";
import { InstanceState } from "../lib/app/instance.svelte.ts";
import { lazyDialog } from "../lib/app/lazy-dialog.svelte.ts";
import { LaunchSaver } from "../lib/app/launch-saver.svelte.ts";
import { launchStore } from "../lib/app/launch-store.ts";
import { savedHomeOnce } from "../lib/app/launch.ts";
import PageDialogs from "../lib/app/page-dialogs.svelte";
import { Reconnect } from "../lib/app/reconnect.svelte.ts";
import { crossfade, transitionNavigation } from "../lib/app/view-transition-dom.ts";
import { registerServiceWorker } from "../lib/app/service-worker.ts";
import { Runtime } from "../lib/app/runtime.svelte.ts";
import {
    keepsScroll,
    recalledScroll,
    rememberScroll,
    restoresScroll,
    scrollEntries,
} from "../lib/app/tab-scroll.ts";
import { EmojiState } from "../lib/features/emoji/emoji-state.svelte.ts";
import { messageOf } from "../lib/errors.ts";
import type { HistoryTarget } from "../lib/features/history/history.ts";
import type { ListTarget } from "../lib/features/lists/list-target.ts";
import type { ReportTarget } from "../lib/features/report/report.ts";
import SearchBar from "../lib/features/search/search-bar.svelte";
import { SearchState } from "../lib/features/search/search-state.svelte.ts";
import SettingsMenu from "../lib/features/settings/settings-menu.svelte";
import { showPosted } from "../lib/features/timeline/posted.ts";
import { navEntries, visibleEntries } from "../lib/routes/nav.ts";
import { settingsTopBar } from "../lib/routes/settings.ts";
import { currentAccount } from "../lib/session/accounts.ts";
import { browserContext } from "../lib/session/browser.ts";
import { Preferences } from "../lib/session/preferences/state.svelte.ts";
import { createSession } from "../lib/session/state.svelte.ts";
import { deviceStore } from "../lib/session/stored.ts";
import { announce } from "../lib/ui/announce.svelte.ts";
import { failedToLoad } from "../lib/ui/failed-to-load.ts";
import { type AppError, provideApp } from "../lib/ui/app-context.ts";
import AppShell from "../lib/ui/app-shell.svelte";
import { Toasts } from "../lib/ui/toasts.ts";
import type { TopBarContent } from "../lib/ui/top-bar.svelte";
import type { LayoutProps } from "./$types";

let { children, data }: LayoutProps = $props();
// Read once, as the layout's `load` runs once.
const launch = untrack(() => data.launch);

onNavigate(transitionNavigation);

beforeNavigate(({ from }) => {
    const store = runtime.current?.store;
    const entries = scrollEntries(session.current?.acct);
    if (store === undefined || from === null || !keepsScroll(entries, from.url.pathname)) {
        return;
    }

    rememberScroll(store, from.url.pathname, globalThis.scrollY);
});

// Registered before the feed list's, which reads the scroll Kit and this set.
afterNavigate(({ type, from, to }) => {
    const store = runtime.current?.store;
    if (store === undefined || type === undefined || to === null) return;
    const entries = scrollEntries(session.current?.acct);
    // Kit's types say otherwise, but `url` is null on the first load.
    if (!restoresScroll(entries, type, from?.url?.pathname, to.url.pathname)) return;

    const y = recalledScroll(store, to.url.pathname);
    if (y !== undefined) globalThis.scrollTo({ top: y, behavior: "instant" });
});

const pageTopBar = new PageTopBar();
const context = browserContext();
const session = createSession(context);
const instance = new InstanceState(() => createClient(location.origin).instance.get());
if (launch !== undefined) instance.seed(launch.instance);
let started = false;
const toasts = new Toasts({ server: () => instance.current?.domain ?? location.host });
// Replies then show without their parent, so the viewer should know.
const lookupFailed = (thrown: unknown, again: () => Promise<void>): void => {
    // The first run reports how the lookup failed, and a Retry asks again.
    let asked: Promise<void> | undefined = Promise.reject(thrown);
    void toasts.act(() => {
        const pending = asked ?? again();
        asked = undefined;

        return pending;
    }, "load some posts");
};

const runtime = new Runtime({
    origin: location.origin,
    session,
    instance: () => instance.current,
    onLookupError: lookupFailed,
    delay: (status) => outbox.delay(status),
    savedHome: savedHomeOnce(launch),
});
new LaunchSaver({
    store: launchStore,
    version,
    session,
    instance,
    accountStore: () => runtime.current?.store,
    storedId: () => currentAccount(context)?.id,
});
const reconnect = new Reconnect({
    session,
    instance,
    live: () => runtime.current?.live?.state,
    wake: () => runtime.current?.live?.wake(),
});
const composer = new ComposerHost(session);
const report = new DialogHost<ReportTarget>(session);
const editHistory = new DialogHost<HistoryTarget>(session);
const listEditor = new DialogHost<ListTarget>(session);
const preferences = new Preferences({ session });
const emoji = new EmojiState({
    store: deviceStore(),
    accountId: () => session.currentId ?? "",
    client: () => runtime.current?.client,
    toasts,
});
const outbox = new Outbox({
    currentId: () => session.currentId,
    accounts: () => session.accounts,
    toasts,
    onPosted: (status, accountId) => {
        // Another account's post must not go into the current account's store.
        if (accountId !== session.currentId) return;

        showPosted({ client: runtime.current?.client, store: runtime.current?.store }, status);
    },
    open: composer.open,
    announce,
});
const pageRefresh = new PageRefresh({
    wake: () => runtime.current?.live?.wake(),
    announce,
    toasts,
});
const search = new SearchState({
    client: () => runtime.current?.client,
    store: () => runtime.current?.store,
    signedIn: () => session.signedIn,
    origin: location.origin,
    domain: () => instance.current?.domain,
});

// A Retry would act as whichever account is current when it is pressed.
let tasksAccount = untrack(() => session.currentId);
$effect(() => {
    if (session.currentId === tasksAccount) return;

    tasksAccount = session.currentId;
    toasts.forgetTasks();
});

$effect(() => {
    const id = session.currentId;
    untrack(() => search.useAccount(id));
});

provideApp({
    session,
    get instance() {
        return instance.current;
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
    get lists() {
        return runtime.current?.lists;
    },
    get actions() {
        return runtime.current?.actions;
    },
    get polls() {
        return runtime.current?.polls;
    },
    get reactions() {
        return runtime.current?.reactions;
    },
    emoji,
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
    report,
    history: editHistory,
    listEditor,
    outbox,
    search,
    preferences,
    topBar: pageTopBar,
    refresh: pageRefresh,
});

// The latest, so a crossfade that starts its update late still applies what is current.
let appearance: Appearance | undefined;
const applyLatest = (): void => {
    if (appearance !== undefined) {
        applyAppearance(document.documentElement, document.head, appearance);
    }
};

// app.html has applied its snapshot until the session has a saved or checked account, or has none.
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
        (!session.signedIn && instance.current === undefined && instance.error === undefined),
);
const entries = $derived(
    pending ? [] : visibleEntries(
        navEntries,
        session.account,
        instance.current?.configuration.permissions.anonymous ?? [],
        session.signedIn,
    ),
);
const unreachable = $derived(reconnect.unreachable);
const CANT_CONNECT = "Can't connect. Posts may be out of date.";

const retryConnection = async (): Promise<void> => {
    await reconnect.retry();
    if (unreachable) announce(CANT_CONNECT);
};

let wasUnreachable = false;
$effect(() => {
    if (unreachable) announce(CANT_CONNECT);
    else if (wasUnreachable && session.confirmed && instance.error === undefined) {
        announce("Connected.");
    }

    wasUnreachable = unreachable;
});

const errors = $derived.by((): AppError[] => {
    // What was saved is on screen, so one notice stands in for the errors.
    if (unreachable) {
        return [{
            id: "connection",
            message: CANT_CONNECT,
            retry: () => void retryConnection(),
            busy: reconnect.busy,
        }];
    }

    const shown: AppError[] = [];

    if (session.error !== undefined) {
        shown.push({
            id: "session",
            tone: "danger",
            message: session.error,
            retry: session.signedIn && !session.confirmed ? () => void session.retry() : undefined,
        });
    }
    if (instance.error !== undefined) {
        shown.push({
            id: "instance",
            tone: "danger",
            message: instance.error,
            retry: () => void instance.load(),
        });
    }

    return shown;
});

// The error page takes the place of any page, so it gets the plain shell.
const isUnder = (path: string): boolean =>
    page.error === null &&
    (page.url.pathname === path || page.url.pathname.startsWith(`${path}/`));

const onNotifications = $derived(isUnder("/notifications"));
const onSettings = $derived(isUnder("/settings"));

const askedTopBar = $derived.by((): TopBarContent | undefined => {
    if (onSettings) return settingsTopBar(page.url.pathname);

    const asked = pageTopBar.current;
    if (asked === undefined || asked.title === undefined) return asked;

    const { title, back, action } = asked;

    return {
        title,
        back: back === undefined ? undefined : { href: back, label: "Back", history: true },
        action,
    };
});
// A visitor's phone has no menu and often no tabs, so a page without Back would be a dead end.
const topBar = $derived(
    askedTopBar === undefined || askedTopBar.title === undefined ||
        askedTopBar.back !== undefined || session.expectsSignedIn
        ? askedTopBar
        : { ...askedTopBar, back: { href: "/", label: "Back to Home" } },
);

// Matches where the shell shows its aside, so narrower screens never load the panel.
const asideFits = new MediaQuery("width >= 68.75em");
const notificationsPanel = $derived(
    asideFits.current
        ? import("../lib/features/notifications/notifications-panel.svelte")
        : undefined,
);

const shell = $derived({
    session,
    instance: instance.current,
    entries,
    pathname: page.url.pathname,
    errors,
    toasts,
    onCompose: () => composer.open(),
    refresh: pageRefresh,
    // Already while the account is checked, so the main column doesn't move after it.
    aside: session.expectsSignedIn && !onNotifications && !onSettings &&
            notificationsPanel !== undefined
        ? notifications
        : undefined,
    sideMenu: onSettings ? settingsMenu : undefined,
    sideMenuLabel: "Settings",
    topBar,
    topBarSearch: searchBar,
    wide: onSettings,
    fab: !onSettings,
    badges: { "/notifications": runtime.current?.notifications?.unread.count ?? 0 },
});

$effect(() => {
    if (bare || started) return;
    started = true;

    void session.start(launch?.account);
    void instance.load();
});

// Pages the server renders put their view here, until the app starts.
$effect(() => {
    document.querySelector("main.verso-view")?.remove();
});

// Only the dev server has the menu: a build replaces `DEV` with false, so it has no chunk for it.
const debugMenu = import.meta.env.DEV ? import("../lib/dev/debug-menu.svelte") : undefined;

// The editor is most of the app's code, so it loads after the first page, while idle.
type ComposerDialogType = typeof import("../lib/features/compose/composer-dialog.svelte").default;
let ComposerDialog = $state.raw<ComposerDialogType>();
let composerLoading: Promise<void> | undefined;

const loadComposer = (): Promise<void> =>
    composerLoading ??= import("../lib/features/compose/composer-dialog.svelte").then(
        (module) => {
            ComposerDialog = module.default;
        },
        (thrown: unknown) => {
            composerLoading = undefined;
            throw thrown;
        },
    );

// Safari has no `requestIdleCallback`.
const whenIdle = (run: () => void): () => void => {
    if ("requestIdleCallback" in window) {
        const id = requestIdleCallback(run, { timeout: 5000 });
        return () => cancelIdleCallback(id);
    }

    const id = setTimeout(run, 2000);
    return () => clearTimeout(id);
};

// A failed preload is tried again, and reported, when the composer opens.
$effect(() => {
    if (!session.signedIn) return;
    return whenIdle(() => void loadComposer().catch(() => undefined));
});

// Only once logged in, so a visitor who opens one post doesn't download the app.
$effect(() => {
    if (import.meta.env.DEV || !session.signedIn) return;
    return whenIdle(registerServiceWorker);
});

$effect(() => {
    const asked = composer.composing;
    if (asked === undefined || ComposerDialog !== undefined) return;

    loadComposer().catch(() => {
        const account = session.currentId;
        failedToLoad({
            failure: "Couldn't open the composer",
            load: loadComposer,
            toasts,
            opener: asked.opener,
            again: () => {
                if (!composer.isOpen && session.currentId === account) composer.open(asked.target);
            },
        });
        composer.ended("closed");
    });
});

// The viewer stays once loaded and shows the last media while it fades out, as `page.state` clears.
let viewerMedia = $state.raw<App.PageState["media"]>();
$effect(() => {
    if (page.state.media !== undefined) viewerMedia = page.state.media;
});

/** What would show the media asked for again, unless the person has left the page. */
const reopenMedia = (): (() => void) | undefined => {
    const { media } = page.state;
    const from = page.url.href;
    if (media === undefined) return undefined;

    return () => {
        if (page.state.media === undefined && page.url.href === from) pushState("", { media });
    };
};

const mediaViewer = lazyDialog({
    asked: () => page.state.media !== undefined,
    load: () => import("../lib/ui/media-viewer/media-viewer.svelte"),
    failure: "Couldn't open the media",
    close: () => history.back(),
    again: reopenMedia,
    toasts,
});
</script>

{#snippet notifications()}
    {#await notificationsPanel then module}
        {#if module !== undefined}
            <module.default />
        {/if}
    {:catch thrown}
        <p role="alert">Couldn't load notifications: {messageOf(thrown)}</p>
    {/await}
{/snippet}

{#snippet searchBar()}
    <SearchBar />
{/snippet}

{#snippet settingsMenu()}
    <SettingsMenu />
{/snippet}

{#if bare}
    {@render children()}
{:else}
    <AppShell {...shell}>{@render children()}</AppShell>
    {#if session.signedIn && composer.composing !== undefined && ComposerDialog !== undefined}
        {@const { id, target, opener } = composer.composing}
        {#key `${id}:${session.currentId}`}
            <ComposerDialog {target} {opener} onClose={composer.ended} />
        {/key}
    {/if}
    <PageDialogs {report} {editHistory} {listEditor} />
    {#if mediaViewer.component !== undefined && viewerMedia !== undefined}
        <mediaViewer.component
    items={viewerMedia.items}
    index={viewerMedia.index}
    open={page.state.media !== undefined}
/>
    {/if}
    {#if debugMenu !== undefined}
        {#await debugMenu then { default: DebugMenu }}
            <DebugMenu />
        {/await}
    {/if}
{/if}
