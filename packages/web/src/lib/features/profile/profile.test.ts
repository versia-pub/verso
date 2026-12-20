import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type Client } from "../../api/mod.ts";
import { relationship } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import type { PageProblem } from "../../load/page-load.svelte.ts";
import { Store } from "../../store/store.ts";
import { acctOf, loadProfile, phaseMessage, phaseOf, shownIdOf, showsEarly } from "./profile.ts";

const apiError = (code: number): ApiError =>
    new ApiError(code, "error", undefined, undefined, undefined, undefined);

/** A client that records the calls to its two account requests. */
const clientOf = (lookup: (acct: string) => Promise<typeof account>) => {
    const calls: string[] = [];
    const client = {
        accounts: {
            lookup: (acct: string) => {
                calls.push(`lookup ${acct}`);

                return lookup(acct);
            },
            relationships: (ids: string[]) => {
                calls.push(`relationships ${ids.join(",")}`);

                return Promise.resolve([relationship({ id: ids[0], following: true })]);
            },
        },
    } as unknown as Pick<Client, "accounts">;

    return { client, calls };
};

Deno.test("acctOf drops the leading @ only", () => {
    assertEquals(acctOf("@alice"), "alice");
    assertEquals(acctOf("@bob@b.example"), "bob@b.example");
    assertEquals(acctOf("@alice@xn--nxasmq6b.example"), "alice@xn--nxasmq6b.example");
    assertEquals(acctOf("@carol@bücher.example"), "carol@bücher.example");
});

Deno.test("a profile puts the account and, when signed in, the relationship in the store", async () => {
    const store = new Store();
    const { client, calls } = clientOf(() => Promise.resolve({ ...account, id: "5" }));

    const loaded = await loadProfile(client, store, "bob@b.example", true);
    await loaded?.relationships;

    assertEquals(loaded?.id, "5");
    assertEquals(calls, ["lookup bob@b.example", "relationships 5"]);
    assertEquals(store.account("5")?.id, "5");
    assertEquals(store.relationship("5")?.following, true);
});

Deno.test("a profile of an account that moved asks for the relationship to both accounts", async () => {
    const store = new Store();
    const moved = { ...account, id: "6", acct: "bob" };
    const { client, calls } = clientOf(() => Promise.resolve({ ...account, id: "5", moved }));

    await (await loadProfile(client, store, "alice", true))?.relationships;

    assertEquals(calls, ["lookup alice", "relationships 5,6"]);
});

Deno.test("a signed-out profile asks for no relationship", async () => {
    const store = new Store();
    const { client, calls } = clientOf(() => Promise.resolve({ ...account, id: "5" }));

    const loaded = await loadProfile(client, store, "alice", false);
    await loaded?.relationships;

    assertEquals(loaded?.id, "5");
    assertEquals(calls, ["lookup alice"]);
    assertEquals(store.relationship("5"), undefined);
});

Deno.test("a profile the server doesn't have gives no id, and other errors are thrown", async () => {
    const missing = clientOf(() => Promise.reject(apiError(404)));
    const broken = clientOf(() => Promise.reject(apiError(500)));

    assertEquals(await loadProfile(missing.client, new Store(), "nobody", true), undefined);
    await assertRejects(() => loadProfile(broken.client, new Store(), "alice", true), ApiError);
});

Deno.test("a relationship the server doesn't have is an error of its own, after the profile is loaded", async () => {
    const store = new Store();
    const client = {
        accounts: {
            lookup: () => Promise.resolve({ ...account, id: "5" }),
            relationships: () => Promise.reject(apiError(404)),
        },
    } as unknown as Pick<Client, "accounts">;

    const loaded = await loadProfile(client, store, "alice", true);

    assertEquals(loaded?.id, "5");
    assertEquals(store.account("5")?.id, "5");
    await assertRejects(() => loaded?.relationships ?? Promise.resolve(), ApiError);
});

Deno.test("both requests of a profile get the abort signal", async () => {
    const { signal } = new AbortController();
    const options: unknown[] = [];
    const client = {
        accounts: {
            lookup: (_acct: string, o: unknown) => {
                options.push(o);

                return Promise.resolve(account);
            },
            relationships: (_ids: string[], o: unknown) => {
                options.push(o);

                return Promise.resolve([]);
            },
        },
    } as unknown as Pick<Client, "accounts">;

    await (await loadProfile(client, new Store(), "alice", true, signal))?.relationships;

    assertEquals(options, [{ signal }, { signal }]);
});

Deno.test("the phase of a profile ignores what was loaded or found for another acct", () => {
    const loaded = { key: "alice", value: "1" };
    const missing: PageProblem<string> = { key: "bob", kind: "missing" };
    const failed: PageProblem<string> = { key: "bob", kind: "failed" };

    assertEquals(phaseOf("alice", undefined, undefined), "loading");
    assertEquals(phaseOf("alice", loaded, undefined), "ready");
    assertEquals(phaseOf("bob", loaded, undefined), "loading");
    assertEquals(phaseOf("bob", loaded, missing), "missing");
    assertEquals(phaseOf("bob", loaded, failed), "failed");
    assertEquals(phaseOf("alice", loaded, missing), "ready");
    assertEquals(phaseOf("alice", undefined, failed), "loading");
});

Deno.test("a missing problem of the acct wins over a profile loaded for it", () => {
    const loaded = { key: "alice", value: "1" };
    const missing: PageProblem<string> = { key: "alice", kind: "missing" };

    assertEquals(phaseOf("alice", loaded, missing), "missing");
});

Deno.test("only loading and missing have a message", () => {
    assertEquals(phaseMessage("loading"), "Loading profile…");
    assertEquals(phaseMessage("missing"), "This account doesn't exist, or you can't see it.");
    assertEquals(phaseMessage("failed"), undefined);
    assertEquals(phaseMessage("ready"), undefined);
});

Deno.test("a stored account makes the page ready while it loads", () => {
    const failed: PageProblem<string> = { key: "alice", kind: "failed" };
    const missing: PageProblem<string> = { key: "alice", kind: "missing" };

    assertEquals(phaseOf("alice", undefined, undefined, true), "ready");
    assertEquals(phaseOf("alice", undefined, failed, true), "ready");
    assertEquals(phaseOf("alice", undefined, undefined, false), "loading");
    assertEquals(phaseOf("alice", undefined, failed, false), "failed");
    assertEquals(phaseOf("alice", undefined, { ...failed, key: "bob" }, true), "ready");
    assertEquals(phaseOf("alice", undefined, missing, true), "missing");
});

Deno.test("a limited account shows early only once the relationship is known", () => {
    const limited = { ...account, limited: true as const };

    assertEquals(showsEarly(account, false), true);
    assertEquals(showsEarly({ ...account, suspended: true }, false), true);
    assertEquals(showsEarly(limited, false), false);
    assertEquals(showsEarly(limited, true), true);
});

Deno.test("a page shows the account loaded for its acct, even when the stored one has another id", () => {
    const loaded = { key: "alice", value: "9" };

    assertEquals(shownIdOf("alice", loaded, "5"), "9");
    assertEquals(shownIdOf("alice", loaded, undefined), "9");
});

Deno.test("a page shows the stored account until one is loaded for its acct", () => {
    assertEquals(shownIdOf("alice", undefined, "5"), "5");
    assertEquals(shownIdOf("alice", undefined, undefined), undefined);
});

Deno.test("what was loaded for another acct is ignored", () => {
    const loaded = { key: "alice", value: "9" };

    assertEquals(shownIdOf("bob", loaded, "5"), "5");
    assertEquals(shownIdOf("bob", loaded, undefined), undefined);
});
