import { assertEquals } from "@std/assert";
import { needsLogin, searchAccess, type SearchApp } from "./access.ts";

const appOf = (
    signedIn: boolean,
    anonymous: readonly string[],
    permissions?: string[],
): SearchApp => ({
    session: {
        loading: false,
        signedIn,
        account: permissions === undefined ? undefined : { permissions },
    },
    instance: { configuration: { permissions: { anonymous } } },
    client: {},
    errors: [],
});

Deno.test("a visitor searches by the search permission, not the one to read posts", () => {
    assertEquals(searchAccess(appOf(false, ["search"])), "ready");
    assertEquals(searchAccess(appOf(false, ["read:note"])), "login");
});

Deno.test("an account without the permission can't search, whatever visitors may", () => {
    assertEquals(searchAccess(appOf(true, ["search"], [])), "forbidden");
    assertEquals(searchAccess(appOf(true, [], ["search"])), "ready");
});

Deno.test("an account that couldn't be checked is left to the server", () => {
    assertEquals(searchAccess(appOf(true, [])), "ready");
});

Deno.test("search waits for the session and says when it can't load", () => {
    const app = appOf(false, ["search"]);
    const loading = { ...app, session: { ...app.session, loading: true } };
    const lost = { ...app, instance: undefined, errors: ["offline"] };

    assertEquals(searchAccess(loading), "waiting");
    assertEquals(searchAccess(lost), "failed");
});

Deno.test("only a visitor's address or link needs a login to be found", () => {
    assertEquals(needsLogin("address", false), true);
    assertEquals(needsLogin("link", false), true);
    assertEquals(needsLogin("text", false), false);
    assertEquals(needsLogin("address", true), false);
});
