import { assertEquals } from "@std/assert";
import { navEntries } from "../routes/nav.ts";
import {
    keepsScroll,
    recalledScroll,
    rememberScroll,
    restoresScroll,
    scrollsToTop,
} from "./tab-scroll.ts";

const click = (init: Partial<MouseEvent> = {}): MouseEvent =>
    ({
        button: 0,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        ...init,
    }) as MouseEvent;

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

Deno.test("clicking the link to the current page scrolls to the top", () => {
    assertEquals(scrollsToTop(click(), "/explore", "/explore"), true);
});

Deno.test("clicking a link to another page or a sub-path navigates", () => {
    assertEquals(scrollsToTop(click(), "/notifications", "/notifications/mentions"), false);
    assertEquals(scrollsToTop(click(), "/", "/explore"), false);
});

Deno.test("a modified or non-primary click navigates", () => {
    for (
        const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]
    ) {
        assertEquals(scrollsToTop(click(init), "/", "/"), false);
    }
    assertEquals(scrollsToTop(click({ button: 1 }), "/", "/"), false);
    assertEquals(scrollsToTop(click({ button: 2 }), "/", "/"), false);
});
