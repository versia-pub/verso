import { assertEquals } from "@std/assert";
import { recordUnreachable } from "../instances/reachability.ts";
import { postponeGroup } from "../jobs/job_pause_queries.ts";
import { deliverQueue } from "./deliver_worker.ts";
import { addEvilInstance } from "../testing/evil.ts";
import { createNetwork } from "../testing/network.ts";
import { deleteEntity, userEntity } from "./testing.ts";

const inbox = "https://a.test/.versia/v0.7/inbox";

const user = userEntity("alice");

const open = async () => {
    const network = await createNetwork(["a.test"]);
    const evil = await addEvilInstance(network, "evil.test");
    const a = network.instances["a.test"].ctx;

    /** What evil.test sends, with the response's status and body. */
    const send = async (body: unknown, signedBy?: string) => {
        const response = await evil.send(inbox, { method: "POST", body, signedBy });
        const text = await response.text();
        return { status: response.status, body: text === "" ? undefined : JSON.parse(text) };
    };

    /** The inbox jobs queued on a.test. */
    const jobs = () =>
        a.db.selectFrom("jobs").select(["payload", "dedupe_key", "keep_until"])
            .where("queue", "=", "inbox").orderBy("created_at").execute();

    return {
        network,
        evil,
        a,
        send,
        jobs,
        [Symbol.asyncDispose]: () => network[Symbol.asyncDispose](),
    };
};

Deno.test("an entity is queued as it was sent, and answered with an empty 202", async () => {
    await using test = await open();
    const body = JSON.stringify(user, null, 2);

    assertEquals(await test.send(body), { status: 202, body: undefined });

    const [job, ...others] = await test.jobs();
    assertEquals(others, []);
    assertEquals(job.payload, {
        signer: "evil.test",
        body,
    });
    assertEquals(job.keep_until, new Date(test.network.clock.now().getTime() + 10 * 60_000));
});

Deno.test("an instance that sends something can be reached again", async () => {
    await using test = await open();
    await test.send(JSON.stringify(user));
    for (let n = 0; n < 5; n++) await recordUnreachable(test.a, "evil.test");
    await postponeGroup(test.a, deliverQueue.name, "evil.test", new Date(Date.UTC(2100, 0)));

    await test.send(JSON.stringify({ ...user, username: "alice2" }));

    const instance = await test.a.db.selectFrom("instances")
        .select(["failures", "parked_until", "unreachable_since"])
        .where("domain", "=", "evil.test").executeTakeFirstOrThrow();
    assertEquals(instance, { failures: 0, parked_until: null, unreachable_since: null });
    assertEquals(await test.a.db.selectFrom("job_pauses").selectAll().execute(), []);
});

Deno.test("the same body from the same instance is queued once", async () => {
    await using test = await open();
    const other = await addEvilInstance(test.network, "other.test");

    await test.send(user);
    assertEquals((await test.send(user)).status, 202);
    assertEquals((await test.jobs()).length, 1);

    // A different body, or the same body from a different instance, isn't a duplicate.
    await test.send({ ...user, username: "alice2" });
    await other.send(inbox, { method: "POST", body: user });
    assertEquals(
        (await test.jobs()).map((job) => job.dedupe_key?.split(":")[1]),
        ["evil.test", "evil.test", "other.test"],
    );
});

Deno.test("the same user sent again later is queued again, as a profile can change back", async () => {
    await using test = await open();

    await test.send(user);
    assertEquals((await test.jobs()).length, 1);

    test.network.clock.advance(1000);
    await test.send(user);
    assertEquals((await test.jobs()).length, 2);
});

Deno.test("anything else sent again later, as a delivery tried again is, is queued once", async () => {
    await using test = await open();
    const deleted = deleteEntity("evil.test:1", { deleted_type: "pub.versia:social/Note" });

    await test.send(deleted);
    test.network.clock.advance(1000);
    await test.send(deleted);

    assertEquals((await test.jobs()).length, 1);
});

Deno.test("a body that isn't Versia JSON is a 400", async () => {
    await using test = await open();

    for (const body of ['{"type": "User", "type": "User"}', '{"type": "User\r"}', "{", "[1,"]) {
        assertEquals((await test.send(body)).status, 400, body);
    }
    assertEquals(await test.jobs(), []);
});

Deno.test("a v0.7 body with an exponent, or CRLF between tokens, is accepted", async () => {
    await using test = await open();
    const avatar = { url: "https://pictures.test/a.png", media_type: "image/png", size: 1000 };

    const exponent = JSON.stringify({ ...user, avatar }).replace('"size":1000', '"size":1e3');
    const crlf = JSON.stringify({ ...user, username: "alice2" }, null, 2).replaceAll("\n", "\r\n");

    assertEquals((await test.send(exponent)).status, 202);
    assertEquals((await test.send(crlf)).status, 202);
    assertEquals((await test.jobs()).length, 2);
});

Deno.test("an entity of no known type, or not matching its type, is a 422", async () => {
    await using test = await open();

    assertEquals(await test.send({ ...user, type: "Bogus" }), {
        status: 422,
        body: { error: "Validation failed", details: { "body.type": ["Unknown type Bogus"] } },
    });
    assertEquals((await test.send({ id: "x" })).status, 422);
    assertEquals((await test.send([user])).status, 422);

    const { username: _, ...nameless } = user;
    const reply = await test.send({ ...nameless, indexable: "yes" });
    assertEquals(reply.status, 422);
    assertEquals(Object.keys(reply.body.details).toSorted(), ["body.indexable", "body.username"]);

    assertEquals(await test.jobs(), []);
});

Deno.test("an entity of an extension Verso doesn't know is accepted and dropped", async () => {
    await using test = await open();
    const entity = {
        type: "org.example:unknown/Thing",
        id: "1",
        created_at: "2026-10-18T12:00:00Z",
    };

    assertEquals(await test.send(entity), { status: 202, body: undefined });
    assertEquals(await test.jobs(), []);
});
