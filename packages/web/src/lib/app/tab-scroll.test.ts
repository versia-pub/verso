import { assertEquals } from "@std/assert";
import { navEntries, type NavEntry, youEntry } from "../routes/nav.ts";
import {
    keepsScroll,
    recalledScroll,
    rememberScroll,
    restoresScroll,
    scrollEntries,
    staysOnPage,
} from "./tab-scroll.ts";

Deno.test("Explore keeps the scroll of its timelines and not of search results", () => {
    const entries = scrollEntries(undefined);

    for (const path of ["/explore", "/explore/local", "/explore/federated"]) {
        assertEquals(keepsScroll(entries, path), true, path);
    }
    assertEquals(keepsScroll(entries, "/explore/search"), false);
});

Deno.test("the lists' index keeps its scroll, but a list's timeline doesn't", () => {
    assertEquals(keepsScroll(scrollEntries(undefined), "/lists"), true);
    assertEquals(keepsScroll(scrollEntries(undefined), "/lists/7"), false);
});

Deno.test("a signed-in viewer's profile keeps its scroll, but not its follow lists", () => {
    assertEquals(keepsScroll(scrollEntries(undefined), "/@alice"), false);
    assertEquals(keepsScroll(scrollEntries("alice"), "/@alice/media"), true);
    assertEquals(keepsScroll(scrollEntries("alice"), "/@alice/followers"), false);
});

const click = (init: Partial<MouseEvent> = {}): MouseEvent =>
    ({
        button: 0,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        ...init,
    }) as MouseEvent;

const entry = (href: string): NavEntry => {
    const found = navEntries.find((each) => each.href === href);
    if (found === undefined) throw new Error(`No entry for ${href}`);

    return found;
};

Deno.test("a page's scroll is recalled for the store and path it was kept with", () => {
    const store = {};
    rememberScroll(store, "/", 5545);
    rememberScroll(store, "/explore", 10);
    rememberScroll(store, "/", 300);

    assertEquals(recalledScroll(store, "/"), 300);
    assertEquals(recalledScroll(store, "/explore"), 10);
    assertEquals(recalledScroll(store, "/lists"), undefined);
});

Deno.test("a page left at the top is recalled at the top, not where it was before", () => {
    const store = {};
    rememberScroll(store, "/", 300);

    rememberScroll(store, "/", 0);

    assertEquals(recalledScroll(store, "/"), 0);
});

Deno.test("another store starts without kept scroll", () => {
    const first = {};
    rememberScroll(first, "/", 5545);

    assertEquals(recalledScroll({}, "/"), undefined);
});

Deno.test("a page is kept when it is in the nav, with or without a sub-path", () => {
    assertEquals(keepsScroll(navEntries, "/"), true);
    assertEquals(keepsScroll(navEntries, "/explore"), true);
    assertEquals(keepsScroll(navEntries, "/explore/tags"), true);
    assertEquals(keepsScroll(navEntries, "/notifications/mentions"), true);
});

Deno.test("a page outside the nav is not kept, and `/` does not match by prefix", () => {
    assertEquals(keepsScroll(navEntries, "/@alice"), false);
    assertEquals(keepsScroll(navEntries, "/@alice/123"), false);
    assertEquals(keepsScroll(navEntries, "/exploreish"), false);
});

Deno.test("scroll is restored on a link or goto to another page in the nav", () => {
    assertEquals(restoresScroll(navEntries, "link", "/explore", "/"), true);
    assertEquals(restoresScroll(navEntries, "goto", "/@alice", "/"), true);
});

Deno.test("scroll is left to the browser for popstate, enter, leave and the same path", () => {
    assertEquals(restoresScroll(navEntries, "popstate", "/explore", "/"), false);
    assertEquals(restoresScroll(navEntries, "enter", undefined, "/"), false);
    assertEquals(restoresScroll(navEntries, "link", "/", "/"), false);
    assertEquals(restoresScroll(navEntries, "link", undefined, "/"), false);
});

Deno.test("scroll is not restored on a page outside the nav", () => {
    assertEquals(restoresScroll(navEntries, "link", "/", "/@alice"), false);
});

Deno.test("clicking the link to the current page stays on it, whether or not it refreshes", () => {
    assertEquals(staysOnPage(click(), entry("/explore"), "/explore", false), true);
    assertEquals(staysOnPage(click(), entry("/"), "/", true), true);
});

Deno.test("clicking the link above the current page stays on it only where it refreshes", () => {
    const notifications = entry("/notifications");

    assertEquals(staysOnPage(click(), notifications, "/notifications/mentions", true), true);
    assertEquals(staysOnPage(click(), notifications, "/notifications/requests", false), false);
});

Deno.test("clicking a link to another page navigates", () => {
    assertEquals(staysOnPage(click(), entry("/"), "/explore/local", true), false);
    assertEquals(staysOnPage(click(), entry("/explore"), "/", true), false);
});

Deno.test("a modified or non-primary click navigates", () => {
    for (
        const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]
    ) {
        assertEquals(staysOnPage(click(init), entry("/"), "/", true), false);
    }
    assertEquals(staysOnPage(click({ button: 1 }), entry("/"), "/", true), false);
    assertEquals(staysOnPage(click({ button: 2 }), entry("/"), "/", true), false);
});

Deno.test("the link to your profile stays on its pages, but opens it from your post", () => {
    const you = youEntry("ada");

    assertEquals(staysOnPage(click(), you, "/@ada", false), true);
    assertEquals(staysOnPage(click(), you, "/@ada/media", true), true);
    assertEquals(staysOnPage(click(), you, "/@ada/media", false), false);
    assertEquals(staysOnPage(click(), you, "/@ada/123", true), false);
});

Deno.test("the link to Lists stays on the index, but opens it from a list", () => {
    const lists = entry("/lists");

    assertEquals(staysOnPage(click(), lists, "/lists", false), true);
    assertEquals(staysOnPage(click(), lists, "/lists/7", true), false);
});
