<!--
@component
Puts the page where it was, which Kit does only for the window, and lets the wheel and keys reach a
panel that scrolls.
-->
<script lang="ts">
import { afterNavigate, beforeNavigate } from "$app/navigation";
import { deviceStore } from "../session/stored.ts";
import { useApp } from "../ui/app-context.ts";
import { markOverlayScrollbars } from "../ui/overlay-scrollbars.ts";
import { listenForPageScroll } from "../ui/page-scroll-input.ts";
import { pageScroll } from "../ui/page-scroll.svelte.ts";
import { loadPlaces, savePlaces } from "./history-places.ts";
import {
    keepsScroll,
    recalledScroll,
    rememberScroll,
    restoresScroll,
    scrollEntries,
} from "./tab-scroll.ts";

const app = useApp();
const storage = deviceStore(() => sessionStorage);
const places = loadPlaces(storage);

markOverlayScrollbars();

beforeNavigate(({ from }) => {
    const { store } = app;
    const entries = scrollEntries(app.session.current?.acct);
    if (store === undefined || from === null || !keepsScroll(entries, from.url.pathname)) {
        return;
    }

    rememberScroll(store, from.url.pathname, pageScroll.top);
});

// Registered before every page's, which read the scroll Kit and this set.
afterNavigate(({ type, from, to }) => {
    if (type === undefined || to === null) return;

    if (type === "popstate" || type === "enter") {
        // Kit puts the window back itself.
        if (pageScroll.element === undefined) return;

        const key = globalThis.navigation?.currentEntry?.key;
        const place = key === undefined ? undefined : places.get(key);
        // A panel that stays across Back or Forward would keep the other page's place.
        const top = place ?? (type === "popstate" ? 0 : undefined);
        if (top !== undefined) pageScroll.scrollTo(top, "instant");

        return;
    }

    const { store } = app;
    const entries = scrollEntries(app.session.current?.acct);
    // Kit's types say otherwise, but `url` is null on the first load.
    const restores = restoresScroll(entries, type, from?.url?.pathname, to.url.pathname);
    const kept = restores && store !== undefined
        ? recalledScroll(store, to.url.pathname)
        : undefined;
    // Kit scrolls only the window, to the top or to what the hash names.
    const top = kept ??
        (pageScroll.element === undefined || to.url.hash !== "" ? undefined : 0);
    if (top !== undefined) pageScroll.scrollTo(top, "instant");
});

$effect(() => {
    // Without the Navigation API, Back and Forward open pages at the top.
    const { navigation } = globalThis;
    const listeners = new AbortController();
    const { signal } = listeners;

    navigation?.addEventListener("currententrychange", (event) => {
        if (event.navigationType !== "replace") places.set(event.from.key, pageScroll.top);
    }, { signal });

    globalThis.addEventListener("pagehide", () => {
        const current = navigation?.currentEntry;
        if (!current) return;

        places.set(current.key, pageScroll.top);
        const keys = navigation.entries().map(({ key }) => key);
        savePlaces(storage, places, keys);
    }, { signal });

    return () => listeners.abort();
});

$effect(listenForPageScroll);
</script>
