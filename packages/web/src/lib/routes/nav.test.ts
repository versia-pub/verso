import { assertEquals } from "@std/assert";
import { currentEntry, navEntries, visibleEntries } from "./nav.ts";

const hrefs = (entries: readonly { readonly href: string }[]): string[] =>
    entries.map(({ href }) => href);

Deno.test("a signed-out visitor sees the entries the instance lets anyone use", () => {
    assertEquals(hrefs(visibleEntries(navEntries, undefined, ["read:note"])), ["/explore"]);
    assertEquals(hrefs(visibleEntries(navEntries, undefined, [])), []);
});

Deno.test("a signed-out visitor doesn't see entries for signed-in viewers", () => {
    const anonymous = ["owner:notification", "owner:list", "owner:bookmark", "reports"];
    const shown = hrefs(visibleEntries(navEntries, undefined, anonymous));

    assertEquals(shown.includes("/"), false);
    assertEquals(shown.includes("/settings"), false);
    assertEquals(shown, ["/notifications", "/lists", "/bookmarks", "/moderation"]);
});

Deno.test("a signed-in viewer sees entries by their own permissions, not the anonymous ones", () => {
    const account = { permissions: ["owner:notification", "reports"] };

    assertEquals(
        hrefs(visibleEntries(navEntries, account, ["read:note"])),
        ["/", "/notifications", "/moderation", "/settings"],
    );
});

Deno.test("a signed-in viewer without reports doesn't see moderation", () => {
    const account = { permissions: ["read:note"] };

    assertEquals(hrefs(visibleEntries(navEntries, account, [])), ["/", "/explore", "/settings"]);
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
