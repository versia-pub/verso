import denoConfig from "../../deno.json" with { type: "json" };
import { assert, assertEquals, assertFalse, assertRejects } from "@std/assert";
import { fakeTransport, type Server } from "../testing/fake_transport.ts";
import { createTestContext } from "../testing/context.ts";
import { refetchMetadata, remoteKeys } from "./remote_keys.ts";
import { type KeyPair, keyPair, metadata, metadataServer } from "./testing.ts";

/** Whether `key` is the public half of `pair`. */
const isKeyOf = async (key: CryptoKey | undefined, pair: KeyPair) => {
    const data = new TextEncoder().encode("hello");
    const signature = await crypto.subtle.sign("Ed25519", pair.privateKey, data);
    return key !== undefined && await crypto.subtle.verify("Ed25519", key, signature, data);
};

const open = async () => {
    const transport = fakeTransport();
    const test = await createTestContext({ transport });

    const row = (domain: string) =>
        test.ctx.db.selectFrom("instances")
            .select(["domain", "protocol", "public_key", "key_fetched_at"])
            .where("domain", "=", domain)
            .executeTakeFirst();

    /** Whether Verso has recorded that the instance at `domain` accepts instance messages. */
    const takesMessages = async (domain: string) =>
        (await test.ctx.db.selectFrom("instances").select("takes_messages")
            .where("domain", "=", domain)
            .executeTakeFirst())?.takes_messages;

    return { ...test, transport, row, takesMessages };
};

Deno.test("a key is fetched from the instance's metadata once, then stored", async () => {
    await using test = await open();
    const pair = await keyPair();
    test.transport.servers.set("b.example", metadataServer("b.example", pair));
    const keys = remoteKeys();

    const [first, together] = await Promise.all([
        keys.get(test.ctx, "b.example"),
        keys.get(test.ctx, "b.example"),
    ]);
    const again = await keys.get(test.ctx, "b.example");
    test.transport.servers.delete("b.example");
    const fromDatabase = await remoteKeys().get(test.ctx, "b.example");

    for (const key of [first, together, again, fromDatabase]) assert(await isKeyOf(key, pair));
    assertEquals(
        test.transport.sent.map((request) => [
            request.url,
            request.headers.get("accept"),
            request.headers.get("user-agent"),
        ]),
        [[
            "https://b.example/.versia/v0.7/instance",
            "application/vnd.versia+json; charset=utf-8",
            `Verso/${denoConfig.version} (+https://social.example)`,
        ]],
    );
    assertEquals(await test.row("b.example"), {
        domain: "b.example",
        protocol: "versia",
        public_key: pair.spki,
        key_fetched_at: test.clock.now(),
    });
});

Deno.test("a lookup that finds nothing stored uses a key fetched since", async () => {
    await using test = await open();
    const pair = await keyPair();
    test.transport.servers.set("b.example", metadataServer("b.example", pair));
    const keys = remoteKeys();

    // Another lookup fetches the key between this one finding none and fetching it.
    const key = await keys.get(test.ctx, "b.example", async () => {
        assert(await isKeyOf(await keys.get(test.ctx, "b.example"), pair));
    });

    assert(await isKeyOf(key, pair));
    assertEquals(test.transport.sent.length, 1);
});

Deno.test("metadata must write the instance's domain in lowercase, as Versia 0.7 says", async () => {
    await using test = await open();
    const pair = await keyPair();
    test.transport.servers.set("b.example", metadataServer("B.Example", pair));

    assertEquals(await remoteKeys().get(test.ctx, "b.example"), undefined);
});

Deno.test("a key isn't taken from metadata that is wrong, or from an unreachable instance", async () => {
    await using test = await open();
    const pair = await keyPair();
    const servers: Record<string, Server> = {
        "other.example": metadataServer("b.example", pair),
        "missing.example": () =>
            Response.json(metadata("missing.example", pair.spki), { status: 404 }),
        "broken.example": () => new Response("{"),
        "rsa.example": () => Response.json(metadata("rsa.example", pair.spki, "rsa")),
        "badkey.example": metadataServer("badkey.example", { spki: "AAAA" }),
        // Valid metadata, but padded past what Verso reads.
        "big.example": () =>
            new Response(
                JSON.stringify(metadata("big.example", pair.spki)) + " ".repeat(1024 * 1024),
            ),
    };
    for (const [domain, server] of Object.entries(servers)) {
        test.transport.servers.set(domain, server);
    }

    for (const domain of [...Object.keys(servers), "down.example"]) {
        assertEquals(await remoteKeys().get(test.ctx, domain), undefined, domain);
        assertEquals(await test.row(domain), undefined, domain);
    }
});

Deno.test("a key is fetched again to refresh it only once it is old enough", async () => {
    await using test = await open();
    const [before, after] = [await keyPair(), await keyPair()];
    test.transport.servers.set("b.example", metadataServer("b.example", before));
    const keys = remoteKeys({ refetchAfterMs: 1000 });
    await keys.get(test.ctx, "b.example");

    assertEquals(await test.takesMessages("b.example"), false);

    // What else the metadata says is stored with the key.
    test.transport.servers.set(
        "b.example",
        metadataServer("b.example", after, ["pub.versia:instance_messaging"]),
    );
    test.clock.advance(999);
    assert(await isKeyOf(await keys.refresh(test.ctx, "b.example"), before));
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), before));

    test.clock.advance(1);
    assert(await isKeyOf(await keys.refresh(test.ctx, "b.example"), after));
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), after));
    assertEquals((await test.row("b.example"))?.public_key, after.spki);
    assertEquals(await test.takesMessages("b.example"), true);
    assertEquals(test.transport.sent.length, 2);
});

Deno.test("an instance takes messages only if it lists the messaging extension at version 1", async () => {
    for (
        const [extension, takes] of [
            ["pub.versia:instance_messaging@1", true],
            ["pub.versia:instance_messaging@2", false],
            ["pub.versia:instance_messaging@10", false],
        ] as const
    ) {
        await using test = await open();
        const pair = await keyPair();
        test.transport.servers.set(
            "b.example",
            () =>
                Response.json({
                    ...metadata("b.example", pair.spki),
                    compatibility: { extensions: [extension] },
                }),
        );
        await remoteKeys().get(test.ctx, "b.example");

        assertEquals(await test.takesMessages("b.example"), takes, extension);
    }
});

Deno.test("an instance whose key couldn't be had isn't asked again for a while", async () => {
    await using test = await open();
    const pair = await keyPair();
    const keys = remoteKeys({ refetchAfterMs: 1000 });

    for (let n = 0; n < 3; n++) {
        assertEquals(await keys.get(test.ctx, "b.example"), undefined);
        assertEquals(await keys.refresh(test.ctx, "b.example"), undefined);
    }

    assertEquals(test.transport.sent.length, 1);

    test.transport.servers.set("b.example", metadataServer("b.example", pair));
    test.clock.advance(999);

    assertEquals(await keys.get(test.ctx, "b.example"), undefined);

    test.clock.advance(1);

    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), pair));
    assertEquals(test.transport.sent.length, 2);
});

Deno.test("a refresh takes a key another node stored, and fetches one never stored", async () => {
    await using test = await open();
    const [before, after] = [await keyPair(), await keyPair()];
    test.transport.servers.set("b.example", metadataServer("b.example", before));
    const keys = remoteKeys();
    await keys.get(test.ctx, "b.example");
    await test.ctx.db.updateTable("instances").set({ public_key: after.spki }).execute();

    assert(await isKeyOf(await keys.refresh(test.ctx, "b.example"), after));
    // The refreshed key is kept in memory, so a change stored since isn't read yet.
    await test.ctx.db.updateTable("instances").set({ public_key: before.spki }).execute();
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), after));

    test.transport.servers.set("c.example", metadataServer("c.example", before));
    assert(await isKeyOf(await keys.refresh(test.ctx, "c.example"), before));
    assertEquals(test.transport.sent.length, 2);
});

Deno.test("a key in memory is used until it is old enough, then the stored one is read", async () => {
    await using test = await open();
    const [before, after] = [await keyPair(), await keyPair()];
    test.transport.servers.set("b.example", metadataServer("b.example", before));
    const keys = remoteKeys({ refetchAfterMs: 1000 });
    await keys.get(test.ctx, "b.example");
    // Another node stores a new key.
    await test.ctx.db.updateTable("instances").set({ public_key: after.spki }).execute();

    test.clock.advance(999);
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), before));

    test.clock.advance(1);
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), after));
    // Reading it again starts the time over, and it was never fetched from the instance.
    await test.ctx.db.updateTable("instances").set({ public_key: before.spki }).execute();
    assert(await isKeyOf(await keys.get(test.ctx, "b.example"), after));
    assertEquals(test.transport.sent.length, 1);
});

Deno.test("refetching metadata says whether it got a key, and stores it only then", async () => {
    await using test = await open();
    const pair = await keyPair();
    test.transport.servers.set("b.example", metadataServer("b.example", pair));

    assert(await refetchMetadata(test.ctx, "b.example"));
    const stored = await test.row("b.example");
    test.transport.servers.delete("b.example");
    test.clock.advance(1000);
    assertFalse(await refetchMetadata(test.ctx, "b.example"));

    assertEquals(stored?.public_key, pair.spki);
    assertEquals(await test.row("b.example"), stored);
});

Deno.test("only the most recently used keys are kept in memory", async () => {
    await using test = await open();
    const pair = await keyPair();
    for (const domain of ["a.example", "b.example", "c.example"]) {
        test.transport.servers.set(domain, metadataServer(domain, pair));
    }
    const keys = remoteKeys({ capacity: 2 });

    await keys.get(test.ctx, "a.example");
    await keys.get(test.ctx, "b.example");
    await keys.get(test.ctx, "a.example");
    await keys.get(test.ctx, "c.example");
    // Without the stored rows or the servers, only what is in memory is left.
    await test.ctx.db.deleteFrom("instances").execute();
    test.transport.servers.clear();

    assert(await isKeyOf(await keys.get(test.ctx, "a.example"), pair));
    assert(await isKeyOf(await keys.get(test.ctx, "c.example"), pair));
    assertFalse(await isKeyOf(await keys.get(test.ctx, "b.example"), pair));
});

Deno.test("a key is fetched only after what runs before fetching, which may refuse it", async () => {
    await using test = await open();
    test.transport.servers.set("b.example", metadataServer("b.example", await keyPair()));
    const keys = remoteKeys();
    let before = 0;
    const count = () => Promise.resolve(void before++);

    await assertRejects(
        () => keys.get(test.ctx, "b.example", () => Promise.reject(new Error("Too many"))),
        Error,
        "Too many",
    );
    assertEquals(test.transport.sent.length, 0);

    assert(await keys.get(test.ctx, "b.example", count));
    assert(await keys.get(test.ctx, "b.example", count));
    assertEquals([before, test.transport.sent.length], [1, 1]);
});

Deno.test("only so many keys are fetched at once, and the others are tried again later", async () => {
    await using test = await open();
    const b = metadataServer("b.example", await keyPair());
    const answer = Promise.withResolvers<void>();
    test.transport.servers.set("b.example", async (request) => {
        await answer.promise;
        return await b(request);
    });
    test.transport.servers.set("c.example", metadataServer("c.example", await keyPair()));
    const keys = remoteKeys({ concurrency: 1 });

    // While b.example's key is being fetched, c.example's isn't.
    const first = keys.get(test.ctx, "b.example");
    while (test.transport.sent.length === 0) await new Promise((wake) => setTimeout(wake, 1));
    assertEquals(await keys.get(test.ctx, "c.example"), undefined);

    answer.resolve();
    assert(await first);
    assert(await keys.get(test.ctx, "c.example"));
});
