import { assertEquals, assertStrictEquals } from "@std/assert";
import { type ListLookup, listPhase, listsLookup, viewerLists } from "./access.ts";
import type { ListsState } from "./lists-state.svelte.ts";

const lists = {} as ListsState;
const session = (permissions?: string[]) => ({
    account: permissions === undefined ? undefined : { permissions },
});

Deno.test("only an account that may have lists has them", () => {
    assertStrictEquals(viewerLists({ lists, session: session(["owner:list"]) }), lists);
    assertEquals(viewerLists({ lists, session: session(["owner:note"]) }), undefined);
    assertEquals(viewerLists({ lists, session: session() }), undefined);
    assertEquals(
        viewerLists({ lists: undefined, session: session(["owner:list"]) }),
        undefined,
    );
});

const loading = { task: { status: "loading" } } as ListsState;

/** An app as it is for a signed-in viewer who may have lists. */
const signedIn = {
    lists: loading,
    session: { loading: false, signedIn: true, account: { permissions: ["owner:list"] } },
    instance: undefined,
    client: {},
    errors: [],
};

Deno.test("looks up a viewer's lists and their load", () => {
    assertEquals(listsLookup(signedIn), {
        signedOut: false,
        access: "ready",
        forbidden: false,
        status: "loading",
    });
});

Deno.test("forbids lists to an account that may have none, and gives no load", () => {
    const session = { ...signedIn.session, account: { permissions: [] } };

    const { forbidden, status } = listsLookup({ ...signedIn, session });

    assertEquals([forbidden, status], [true, undefined]);
});

Deno.test("calls a viewer signed out only once the session has loaded", () => {
    const visitor = { loading: false, signedIn: false, account: undefined };
    const app = { ...signedIn, lists: undefined, client: undefined };

    assertEquals(listsLookup({ ...app, session: visitor }).signedOut, true);
    assertEquals(listsLookup({ ...app, session: { ...visitor, loading: true } }).signedOut, false);
});

/** A signed-in viewer's page, before the lists are there. */
const waiting: ListLookup = {
    signedOut: false,
    access: "ready",
    forbidden: false,
    status: undefined,
    known: false,
    looked: false,
};

const cases: readonly [string, Partial<ListLookup>, ReturnType<typeof listPhase>][] = [
    ["waits for the account", { access: "waiting" }, "loading"],
    ["waits for the lists' first load", { status: "loading" }, "loading"],
    ["waits for lists not asked for yet", { status: "idle" }, "loading"],
    ["waits for a load of its own for a list that may be new", { status: "ready" }, "loading"],
    ["waits for lists loading again after a look", { status: "loading", looked: true }, "loading"],
    ["shows a known list", { status: "ready", known: true }, "ready"],
    ["keeps a known list while loading again", { status: "loading", known: true }, "ready"],
    ["keeps a known list when loading again fails", { status: "failed", known: true }, "ready"],
    ["misses a list the lists lack", { status: "ready", looked: true }, "missing"],
    ["fails with the lists unloaded", { status: "failed", looked: true }, "failed"],
    ["fails with no account to load them for", { access: "failed" }, "failed"],
    ["misses a list for an account that may have none", { forbidden: true }, "missing"],
    ["asks a visitor to log in", { signedOut: true }, "signed-out"],
];

for (const [name, lookup, phase] of cases) {
    Deno.test(`a list's page ${name}`, () => {
        assertEquals(listPhase({ ...waiting, ...lookup }), phase);
    });
}
