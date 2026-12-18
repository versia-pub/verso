import { assertEquals, assertRejects } from "@std/assert";
import type { VersoEvent } from "../events.ts";
import { blockDomain } from "../moderation/domain_blocks.ts";
import { listBlockedDomains } from "../moderation/domain_block_queries.ts";
import { createTestContext } from "../testing/context.ts";
import type { Subscriber } from "./context.ts";
import { emit } from "./events.ts";

const posted: VersoEvent = { type: "notes.posted", noteId: "1" };

const edited: VersoEvent = { type: "notes.edited", noteId: "1" };

/** Subscribers that record what they were told, and whether inside a transaction. */
const listening = () => {
    const told: [string, VersoEvent, boolean][] = [];
    const subscriber = (name: string): Subscriber => ({
        "notes.posted": (ctx, event) => {
            told.push([name, event, ctx.db.isTransaction]);
            return Promise.resolve();
        },
    });

    return { told, subscribers: [subscriber("first"), subscriber("second")] };
};

Deno.test("each subscriber with a handler is told of the event in turn, in its transaction", async () => {
    const { told, subscribers } = listening();
    await using test = await createTestContext({ subscribers });

    await test.ctx.transaction((tx) => emit(tx, posted));

    assertEquals(told, [["first", posted, true], ["second", posted, true]]);
});

Deno.test("an event no subscriber has a handler for tells no one", async () => {
    const { told, subscribers } = listening();
    await using test = await createTestContext({ subscribers });

    await test.ctx.transaction((tx) => emit(tx, edited));

    assertEquals(told, []);
});

Deno.test("an event can't be emitted outside a transaction", async () => {
    const { told, subscribers } = listening();
    await using test = await createTestContext({ subscribers });

    await assertRejects(
        () => emit(test.ctx, posted),
        Error,
        "notes.posted was emitted outside a transaction",
    );
    assertEquals(told, []);
});

Deno.test("a subscriber that fails undoes the change", async () => {
    const failing: Subscriber = { "notes.posted": () => Promise.reject(new Error("Can't")) };
    await using test = await createTestContext({ subscribers: [failing] });

    await assertRejects(() =>
        test.ctx.transaction(async (tx) => {
            await blockDomain(tx, "b.example");
            await emit(tx, posted);
        })
    );

    assertEquals(await listBlockedDomains(test.ctx), []);
});
