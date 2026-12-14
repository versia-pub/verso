import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type Client } from "../../api/mod.ts";
import { relationship } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { Store } from "../../store/store.ts";
import { acctOf, loadProfile, phaseMessage, phaseOf, type Problem } from "./profile.ts";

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

    const id = await loadProfile(client, store, "bob@b.example", true);

    assertEquals(id, "5");
    assertEquals(calls, ["lookup bob@b.example", "relationships 5"]);
    assertEquals(store.account("5")?.id, "5");
    assertEquals(store.relationship("5")?.following, true);
});

Deno.test("a profile of an account that moved asks for the relationship to both accounts", async () => {
    const store = new Store();
    const moved = { ...account, id: "6", acct: "bob" };
    const { client, calls } = clientOf(() => Promise.resolve({ ...account, id: "5", moved }));

    await loadProfile(client, store, "alice", true);

    assertEquals(calls, ["lookup alice", "relationships 5,6"]);
});

Deno.test("a signed-out profile asks for no relationship", async () => {
    const store = new Store();
    const { client, calls } = clientOf(() => Promise.resolve({ ...account, id: "5" }));

    const id = await loadProfile(client, store, "alice", false);

    assertEquals(id, "5");
    assertEquals(calls, ["lookup alice"]);
    assertEquals(store.relationship("5"), undefined);
});

Deno.test("a profile the server doesn't have gives no id, and other errors are thrown", async () => {
    const missing = clientOf(() => Promise.reject(apiError(404)));
    const broken = clientOf(() => Promise.reject(apiError(500)));

    assertEquals(await loadProfile(missing.client, new Store(), "nobody", true), undefined);
    await assertRejects(() => loadProfile(broken.client, new Store(), "alice", true), ApiError);
});

Deno.test("a relationship the server doesn't have is an error, not a missing profile", async () => {
    const store = new Store();
    const client = {
        accounts: {
            lookup: () => Promise.resolve({ ...account, id: "5" }),
            relationships: () => Promise.reject(apiError(404)),
        },
    } as unknown as Pick<Client, "accounts">;

    await assertRejects(() => loadProfile(client, store, "alice", true), ApiError);
    assertEquals(store.account("5")?.id, "5");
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

    await loadProfile(client, new Store(), "alice", true, signal);

    assertEquals(options, [{ signal }, { signal }]);
});

Deno.test("the phase of a profile ignores what was loaded or found for another acct", () => {
    const loaded = { acct: "alice", id: "1" };
    const missing: Problem = { acct: "bob", kind: "missing" };
    const failed: Problem = { acct: "bob", kind: "failed" };

    assertEquals(phaseOf("alice", undefined, undefined), "loading");
    assertEquals(phaseOf("alice", loaded, undefined), "ready");
    assertEquals(phaseOf("bob", loaded, undefined), "loading");
    assertEquals(phaseOf("bob", loaded, missing), "missing");
    assertEquals(phaseOf("bob", loaded, failed), "failed");
    assertEquals(phaseOf("alice", loaded, missing), "ready");
    assertEquals(phaseOf("alice", undefined, failed), "loading");
});

Deno.test("a missing problem of the acct wins over a profile loaded for it", () => {
    const loaded = { acct: "alice", id: "1" };
    const missing: Problem = { acct: "alice", kind: "missing" };

    assertEquals(phaseOf("alice", loaded, missing), "missing");
});

Deno.test("only loading and missing have a message", () => {
    assertEquals(phaseMessage("loading"), "Loading profile…");
    assertEquals(phaseMessage("missing"), "This account doesn't exist, or you can't see it.");
    assertEquals(phaseMessage("failed"), undefined);
    assertEquals(phaseMessage("ready"), undefined);
});
