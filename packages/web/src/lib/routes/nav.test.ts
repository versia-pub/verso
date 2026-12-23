import { assertEquals } from "@std/assert";
import { sideHref, SIDES, TAB_LABELS, tabHref } from "../features/profile/tabs.ts";
import type { ProfileTab } from "../features/profile/sources.ts";
import { currentEntry, navEntries, visibleEntries, youEntry } from "./nav.ts";

const hrefs = (entries: readonly { readonly href: string }[]): string[] =>
    entries.map(({ href }) => href);

Deno.test("a signed-out visitor sees the entries the instance lets anyone use", () => {
    assertEquals(hrefs(visibleEntries(navEntries, undefined, ["read:note"])), ["/explore"]);
    assertEquals(hrefs(visibleEntries(navEntries, undefined, [])), []);
});

Deno.test("a signed-out visitor doesn't see entries for signed-in viewers", () => {
    const anonymous = ["owner:notification", "owner:list", "owner:bookmark"];
    const shown = hrefs(visibleEntries(navEntries, undefined, anonymous));

    assertEquals(shown.includes("/"), false);
    assertEquals(shown.includes("/settings"), false);
    assertEquals(shown, ["/notifications", "/lists", "/bookmarks"]);
});

Deno.test("a signed-in viewer sees entries by their own permissions, not the anonymous ones", () => {
    const account = { permissions: ["owner:notification"] };

    assertEquals(
        hrefs(visibleEntries(navEntries, account, ["read:note"])),
        ["/", "/notifications", "/settings"],
    );
});

Deno.test("an entry is current on its own path and below it", () => {
    assertEquals(currentEntry(navEntries, "/lists")?.label, "Lists");
    assertEquals(currentEntry(navEntries, "/lists/5")?.label, "Lists");
});

Deno.test("explore, not home, is current on its timelines, and a tag's page has no entry", () => {
    assertEquals(currentEntry(navEntries, "/explore/local")?.label, "Explore");
    assertEquals(currentEntry(navEntries, "/explore/federated")?.label, "Explore");
    assertEquals(currentEntry(navEntries, "/tags/cats"), undefined);
});

Deno.test("the home entry is current only on `/`", () => {
    assertEquals(currentEntry(navEntries, "/")?.label, "Home");
    assertEquals(currentEntry(navEntries, "/other"), undefined);
});

Deno.test("an entry isn't current on a path that only starts with its name", () => {
    assertEquals(currentEntry(navEntries, "/listsx"), undefined);
});

Deno.test("a signed-in viewer whose account isn't checked yet still sees the signed-in entries", () => {
    assertEquals(
        hrefs(visibleEntries(navEntries, undefined, ["read:note"], true)),
        ["/", "/explore", "/settings"],
    );
});

Deno.test("the You entry links to the viewer's profile", () => {
    assertEquals(youEntry("ada").href, "/@ada");
});

Deno.test("the You entry is current on each page of the profile", () => {
    const you = youEntry("ada");
    const pages = [
        ...(Object.keys(TAB_LABELS) as ProfileTab[]).map((tab) => tabHref("@ada", tab)),
        ...SIDES.map((side) => sideHref("@ada", side)),
    ];

    for (const path of pages) assertEquals(currentEntry([you], path), you, path);
});

Deno.test("the You entry isn't current on the viewer's posts or on another account", () => {
    const paths = ["/@ada/123", "/@adam", "/@ada@b.example", "/@ada@b.example/media"];

    for (const path of paths) {
        assertEquals(currentEntry([youEntry("ada")], path), undefined, path);
    }
});
