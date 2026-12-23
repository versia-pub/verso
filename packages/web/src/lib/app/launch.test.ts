import { assertEquals, assertStrictEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import type { Instance } from "../api/mod.ts";
import { credentialAccount, status } from "../api/testing.ts";
import type { LaunchStore } from "./launch-store.ts";
import { type LaunchRecord, readLaunch, savedHomeOnce } from "./launch.ts";

const record: LaunchRecord = {
    version: "1.0.0",
    account: credentialAccount({ id: "1" }),
    instance: { title: "Social" } as unknown as Instance,
    home: [status({ id: "1", in_reply_to_id: "0" })],
    parents: [status({ id: "0" })],
};

/** A store that holds `value`, and says how often it was asked for and deleted. */
const holding = (
    value: unknown,
    overrides: Partial<LaunchStore> = {},
): LaunchStore & { readonly calls: string[]; readonly held: () => unknown } => {
    let held = value;
    const calls: string[] = [];

    return {
        calls,
        held: () => held,
        get: () => {
            calls.push("get");

            return Promise.resolve(held);
        },
        set: (next) => {
            held = next;

            return Promise.resolve();
        },
        delete: () => {
            calls.push("delete");
            held = undefined;

            return Promise.resolve();
        },
        ...overrides,
    };
};

Deno.test("the current account's record of this version is read, and kept", async () => {
    const store = holding(record);

    const read = await readLaunch(store, "1", "1.0.0");

    assertStrictEquals(read, record);
    assertEquals(store.calls, ["get"]);
});

Deno.test("with no current account a leftover record is deleted, and nothing is waited for", async () => {
    const calls: string[] = [];
    const store = holding(record, {
        delete: () => {
            calls.push("delete");

            return new Promise(() => {});
        },
    });

    const read = await readLaunch(store, undefined, "1.0.0");

    assertEquals(read, undefined);
    assertEquals(calls, ["delete"]);
    assertEquals(store.calls, []);
});

Deno.test("nothing saved gives no record", async () => {
    const store = holding(undefined);

    const read = await readLaunch(store, "1", "1.0.0");

    assertEquals(read, undefined);
    assertEquals(store.calls, ["get"]);
});

for (
    const [name, accountId, version] of [
        ["another account", "2", "1.0.0"],
        ["another version", "1", "1.0.1"],
    ] as const
) {
    Deno.test(`a record of ${name} is deleted and not read`, async () => {
        const store = holding(record);

        const read = await readLaunch(store, accountId, version);

        assertEquals(read, undefined);
        assertEquals(store.held(), undefined);
    });
}

Deno.test("something that isn't a record is deleted", async () => {
    const store = holding(null);

    const read = await readLaunch(store, "1", "1.0.0");

    assertEquals(read, undefined);
    assertEquals(store.held(), undefined);
});

Deno.test("a store that rejects or throws gives no record", async () => {
    const broken = () => Promise.reject(new Error("blocked"));
    const rejecting = holding(record, { get: broken, delete: broken });
    const throwing = holding(record, {
        get: () => {
            throw new Error("blocked");
        },
    });

    assertEquals(await readLaunch(rejecting, "1", "1.0.0"), undefined);
    assertEquals(await readLaunch(rejecting, undefined, "1.0.0"), undefined);
    assertEquals(await readLaunch(throwing, "1", "1.0.0"), undefined);
});

Deno.test("a store that takes longer than 500 ms is not waited for", async () => {
    using time = new FakeTime();
    const store = holding(record, { get: () => new Promise(() => {}) });
    const reads: unknown[] = [];

    void readLaunch(store, "1", "1.0.0").then((read) => reads.push(read));
    await time.tickAsync(499);
    const before = reads.length;
    await time.tickAsync(1);
    await time.runMicrotasks();

    assertEquals(before, 0);
    assertEquals(reads, [undefined]);
});

Deno.test("the saved home statuses and their parents are given once, to their own account", () => {
    const savedHome = savedHomeOnce(record);

    assertStrictEquals(savedHome("1"), record);
    assertEquals(savedHome("1"), undefined);
});

Deno.test("another account running first leaves the saved home statuses unused", () => {
    const savedHome = savedHomeOnce(record);

    assertEquals(savedHome("2"), undefined);
    assertEquals(savedHome("1"), undefined);
    assertEquals(savedHomeOnce(undefined)("1"), undefined);
});
