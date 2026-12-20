import { assert, assertEquals, assertRejects } from "@std/assert";
import { account as serverAccount } from "../../../../client-api/testing.ts";
import { status } from "../api/testing.ts";
import type { Account, Status } from "../api/mod.ts";
import { accountKey } from "../store/keys.ts";
import { Store } from "../store/store.ts";
import { importRunes } from "../testing/runes.ts";
import type { OverrideTarget } from "./overrides.svelte.ts";

const { Overrides } = await importRunes<typeof import("./overrides.svelte.ts")>(
    import.meta.resolve("./overrides.svelte.ts"),
);

const alice: Account = serverAccount;
const bob: Account = { ...serverAccount, id: "2", username: "bob", acct: "bob" };

const forAlice: OverrideTarget = { kind: "account", id: alice.id };
const forPost: OverrideTarget = { kind: "status", id: "10" };

const setup = (viewer: { me: Account | undefined } = { me: bob }) => {
    const store = new Store();
    const real = new Map<string, Account | Status>();
    const asked: string[] = [];
    const revoked: string[] = [];
    const fetchers = {
        account: (id: string) => {
            asked.push(id);

            return Promise.resolve(real.get(id) as Account);
        },
        status: (id: string) => {
            asked.push(id);
            const found = real.get(id);

            return found === undefined
                ? Promise.reject(new Error("missing"))
                : Promise.resolve(found as Status);
        },
    };
    const overrides = new Overrides({
        store,
        fetchers,
        me: () => viewer.me,
        makeBackground: () => "blob:background",
        revokeBackground: (url: string) => revoked.push(url),
    });

    return { store, real, asked, revoked, overrides };
};

Deno.test("each account state patches the account in the store", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);

    await overrides.toggle(forAlice, "suspended");
    assertEquals(store.account("1")?.suspended, true);

    await overrides.toggle(forAlice, "limited");
    assertEquals(store.account("1")?.limited, true);

    await overrides.toggle(forAlice, "moved");
    assertEquals(store.account("1")?.moved?.id, "2");

    await overrides.toggle(forAlice, "hide_collections");
    assertEquals(store.account("1")?.hide_collections, true);
});

Deno.test("no avatar and no header use the pictures the server draws for them", async () => {
    const { store, overrides } = setup();
    store.addAccount({
        ...alice,
        avatar: "https://social.example/files/own.webp",
        avatar_static: "https://social.example/files/own.webp",
        header: "https://social.example/files/own-header.webp",
        header_static: "https://social.example/files/own-header.webp",
    });

    await overrides.toggle(forAlice, "no_avatar");
    await overrides.toggle(forAlice, "no_header");

    const patched = store.account("1");
    assertEquals(patched?.avatar, "https://social.example/accounts/1/avatar.png");
    assertEquals(patched?.avatar_static, "https://social.example/accounts/1/avatar.png");
    assertEquals(patched?.header, "https://social.example/accounts/1/header.png");
    assertEquals(patched?.header_static, "https://social.example/accounts/1/header.png");
});

Deno.test("the background is on or off, and the one turned on replaces the other", async () => {
    const { store, overrides } = setup();
    store.addAccount({ ...alice, background: "https://social.example/files/bg.webp" });

    await overrides.toggle(forAlice, "background_off");
    assertEquals(store.account("1")?.background, null);

    await overrides.toggle(forAlice, "background_on");
    assertEquals(store.account("1")?.background, "blob:background");
    assertEquals([...overrides.active(forAlice)], ["background_on"]);
});

Deno.test("long text leaves the acct and username alone", async () => {
    const { store, overrides } = setup();
    store.addAccount({ ...alice, fields: [] });

    await overrides.toggle(forAlice, "long_name");
    await overrides.toggle(forAlice, "long_bio");
    await overrides.toggle(forAlice, "long_fields");

    const patched = store.account("1");
    assert((patched?.display_name.length ?? 0) > 60);
    assert((patched?.note.length ?? 0) > 500);
    assert((patched?.fields.length ?? 0) > 0);
    assertEquals(patched?.acct, "alice");
    assertEquals(patched?.username, "alice");
});

Deno.test("an account with no fields or media still takes every state", async () => {
    const { store, overrides } = setup();
    store.addAccount({ ...alice, fields: [], note: "", display_name: "" });

    for (const state of ["long_fields", "long_bio", "long_name", "no_avatar"] as const) {
        await overrides.toggle(forAlice, state);
    }

    assertEquals(store.account("1")?.fields.length, 2);
});

Deno.test("server data that replaces the account gets patched again", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);
    await overrides.toggle(forAlice, "suspended");

    store.addAccount({ ...alice, display_name: "Alice B" });

    assertEquals(store.account("1")?.suspended, true);
    assertEquals(store.account("1")?.display_name, "Alice B");
});

Deno.test("a patch does not loop through the listeners", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);
    let calls = 0;
    store.listen(accountKey("1"), () => calls++);

    await overrides.toggle(forAlice, "suspended");
    await overrides.toggle(forAlice, "limited");

    assertEquals(calls, 2);
});

Deno.test("an account that arrives after its state was chosen is patched on arrival", async () => {
    const { store, overrides } = setup();

    await overrides.toggle(forAlice, "limited");
    assertEquals(store.account("1"), undefined);

    store.addAccount(alice);

    assertEquals(store.account("1")?.limited, true);
});

Deno.test("turning one state off gets the real account and keeps the others", async () => {
    const { store, real, overrides } = setup();
    real.set("1", alice);
    store.addAccount(alice);
    await overrides.toggle(forAlice, "suspended");
    await overrides.toggle(forAlice, "hide_collections");

    await overrides.toggle(forAlice, "suspended");

    assertEquals(store.account("1")?.suspended, undefined);
    assertEquals(store.account("1")?.hide_collections, true);
    assertEquals([...overrides.active(forAlice)], ["hide_collections"]);
});

Deno.test("reset gets the real account and stops patching", async () => {
    const { store, real, asked, overrides } = setup();
    real.set("1", alice);
    store.addAccount(alice);
    await overrides.toggle(forAlice, "suspended");

    await overrides.reset(forAlice);

    assertEquals(asked, ["1"]);
    assertEquals(store.account("1"), alice);
    assertEquals(overrides.active(forAlice).size, 0);

    store.addAccount({ ...alice, display_name: "Again" });
    assertEquals(store.account("1")?.suspended, undefined);
});

Deno.test("overrides of one account leave another alone", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);
    store.addAccount(bob);

    await overrides.toggle(forAlice, "suspended");

    assertEquals(store.account("2")?.suspended, undefined);
    assertEquals(overrides.active({ kind: "account", id: "2" }).size, 0);
});

Deno.test("the moved state does nothing without a viewer", async () => {
    const { store, overrides } = setup({ me: undefined });
    store.addAccount(alice);

    await overrides.toggle(forAlice, "moved");

    assertEquals(store.account("1")?.moved, undefined);
});

Deno.test("a content warning patches the post and holds after a refetch", async () => {
    const { store, overrides } = setup();
    store.addStatus(status());

    await overrides.toggle(forPost, "sensitive");
    assertEquals(store.status("10")?.sensitive, true);
    assertEquals(store.status("10")?.spoiler_text !== "", true);

    store.addStatus(status({ content: "<p>Edited</p>" }));
    assertEquals(store.status("10")?.sensitive, true);
    assertEquals(store.status("10")?.content, "<p>Edited</p>");
});

Deno.test("a deleted parent stays missing after it is added again", async () => {
    const { store, overrides } = setup();
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));

    await overrides.toggle(forPost, "deleted_parent");
    assertEquals(store.status("9"), undefined);
    assertEquals(store.missing("9"), true);

    store.addStatus(status({ id: "9" }));
    assertEquals(store.status("9"), undefined);
    assertEquals(store.missing("9"), true);
    assertEquals(store.status("10")?.id, "10");
});

Deno.test("a deleted parent can be chosen before the parent is loaded", async () => {
    const { store, overrides } = setup();
    store.addStatus(status({ in_reply_to_id: "9" }));

    await overrides.toggle(forPost, "deleted_parent");
    store.addStatus(status({ id: "9" }));

    assertEquals(store.status("9"), undefined);
});

Deno.test("a post with no parent can't have a deleted parent", async () => {
    const { store, overrides } = setup();
    store.addStatus(status());

    await overrides.toggle(forPost, "deleted_parent");

    assertEquals(overrides.active(forPost).size, 0);
    assertEquals(overrides.parentOf("10"), undefined);
    assertEquals(store.status("10")?.id, "10");
});

Deno.test("a deleted post stays missing after it is added again", async () => {
    const { store, overrides } = setup();
    store.addStatus(status());

    await overrides.toggle(forPost, "deleted_post");
    assertEquals(store.status("10"), undefined);
    assertEquals(store.missing("10"), true);

    store.addStatus(status());
    assertEquals(store.status("10"), undefined);
    assertEquals(store.missing("10"), true);
});

Deno.test("turning off a deleted parent brings it back and keeps the post's other states", async () => {
    const { store, real, overrides } = setup();
    real.set("9", status({ id: "9" }));
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));
    await overrides.toggle(forPost, "deleted_parent");
    await overrides.toggle(forPost, "sensitive");

    await overrides.toggle(forPost, "deleted_parent");

    assertEquals(store.status("9")?.id, "9");
    assertEquals(store.status("10")?.sensitive, true);

    store.addStatus(status({ id: "9", content: "<p>New</p>" }));
    assertEquals(store.status("9")?.content, "<p>New</p>");
});

Deno.test("reset brings back a deleted post and its parent", async () => {
    const { store, real, asked, overrides } = setup();
    const reply = status({ in_reply_to_id: "9" });
    real.set("9", status({ id: "9" }));
    real.set("10", reply);
    store.addStatus(status({ id: "9" }));
    store.addStatus(reply);
    await overrides.toggle(forPost, "deleted_parent");
    await overrides.toggle(forPost, "deleted_post");

    await overrides.reset(forPost);

    assertEquals(asked.toSorted(), ["10", "9"]);
    assertEquals(store.status("9")?.id, "9");
    assertEquals(store.status("10")?.id, "10");
    assertEquals(overrides.active(forPost).size, 0);
});

Deno.test("a failed refetch is reported, and the states stay cleared", async () => {
    const { store, overrides } = setup();
    store.addStatus(status());
    await overrides.toggle(forPost, "sensitive");

    await assertRejects(() => overrides.reset(forPost), Error, "missing");

    assertEquals(overrides.active(forPost).size, 0);
});

Deno.test("a post keeps its parent's id while it is deleted", async () => {
    const { store, overrides } = setup();
    store.addStatus(status({ in_reply_to_id: "9" }));

    await overrides.toggle(forPost, "deleted_post");

    assertEquals(overrides.parentOf("10"), "9");
});

Deno.test("an account and a post with the same id keep their own states", async () => {
    const { store, overrides } = setup();
    store.addAccount({ ...alice, id: "10", acct: "ten" });
    store.addStatus(status({ id: "10", account: { ...alice, id: "10", acct: "ten" } }));

    await overrides.toggle({ kind: "account", id: "10" }, "suspended");

    assertEquals(overrides.active(forPost).size, 0);
});

Deno.test("dispose stops patching and frees the background", async () => {
    const { store, revoked, overrides } = setup();
    store.addAccount(alice);
    await overrides.toggle(forAlice, "background_on");

    overrides.dispose();
    store.addAccount({ ...alice, display_name: "Alice B" });

    assertEquals(store.account("1")?.background, alice.background);
    assertEquals(store.account("1")?.display_name, "Alice B");
    assertEquals(revoked, ["blob:background"]);
    assertEquals(overrides.active(forAlice).size, 0);
});

Deno.test("dispose frees nothing when no background was made", async () => {
    const { store, revoked, overrides } = setup();
    store.addAccount(alice);
    await overrides.toggle(forAlice, "suspended");

    overrides.dispose();

    assertEquals(revoked, []);
});

Deno.test("a post with a deleted post and a deleted parent keeps both missing", async () => {
    const { store, overrides } = setup();
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));
    await overrides.toggle(forPost, "deleted_post");
    await overrides.toggle(forPost, "deleted_parent");

    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));

    assertEquals(store.status("9"), undefined);
    assertEquals(store.status("10"), undefined);
    assertEquals(store.missing("9"), true);
    assertEquals(store.missing("10"), true);
});

Deno.test("reset after a deleted parent stops listening to the parent", async () => {
    const { store, real, overrides } = setup();
    real.set("9", status({ id: "9" }));
    real.set("10", status({ in_reply_to_id: "9" }));
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));
    await overrides.toggle(forPost, "deleted_parent");

    await overrides.reset(forPost);
    store.addStatus(status({ id: "9", content: "<p>New</p>" }));

    assertEquals(store.status("9")?.content, "<p>New</p>");
});

Deno.test("a state turned back on before the refetch ends is still applied", async () => {
    const store = new Store();
    const gate = Promise.withResolvers<Status>();
    const overrides = new Overrides({
        store,
        fetchers: {
            account: () => Promise.reject(new Error("unused")),
            status: () => gate.promise,
        },
        me: () => bob,
        makeBackground: () => "blob:background",
        revokeBackground: () => {},
    });
    store.addStatus(status());
    await overrides.toggle(forPost, "sensitive");

    const off = overrides.toggle(forPost, "sensitive");
    await overrides.toggle(forPost, "sensitive");
    gate.resolve(status());
    await off;

    assertEquals(store.status("10")?.sensitive, true);
    assertEquals(overrides.active(forPost).has("sensitive"), true);
});

Deno.test("a content warning on a reply keeps its parent in the store", async () => {
    const { store, overrides } = setup();
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));

    await overrides.toggle(forPost, "sensitive");

    assert(store.status("9") !== undefined);
    assertEquals(store.missing("9"), false);
});

Deno.test("reset does not refetch a parent whose deleted parent was turned off", async () => {
    const { store, real, asked, overrides } = setup();
    real.set("9", status({ id: "9" }));
    real.set("10", status({ in_reply_to_id: "9" }));
    store.addStatus(status({ id: "9" }));
    store.addStatus(status({ in_reply_to_id: "9" }));
    await overrides.toggle(forPost, "deleted_parent");
    await overrides.toggle(forPost, "sensitive");
    await overrides.toggle(forPost, "deleted_parent");
    asked.length = 0;

    await overrides.reset(forPost);

    assertEquals(asked, ["10"]);
    assert(!asked.includes("9"));
});

Deno.test("dispose after two account states stops both from patching", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);
    await overrides.toggle(forAlice, "suspended");
    await overrides.toggle(forAlice, "limited");

    overrides.dispose();
    store.addAccount(alice);

    assertEquals(store.account("1")?.suspended, undefined);
    assertEquals(store.account("1")?.limited, undefined);
});

Deno.test("turning background off lifts background on from the active states", async () => {
    const { store, overrides } = setup();
    store.addAccount(alice);
    await overrides.toggle(forAlice, "background_on");

    await overrides.toggle(forAlice, "background_off");

    assertEquals(overrides.active(forAlice).has("background_on"), false);
    assertEquals(overrides.active(forAlice).has("background_off"), true);
});

Deno.test("the moved state without a viewer leaves no moved key on the account", async () => {
    const { store, overrides } = setup({ me: undefined });
    store.addAccount(alice);

    await overrides.toggle(forAlice, "moved");

    const account = store.account("1");
    assert(account !== undefined);
    assert(!("moved" in account));
});
