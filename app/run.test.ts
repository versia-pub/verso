import { assert, assertStrictEquals } from "@std/assert";
import type { Kysely } from "kysely";
import type { Database } from "./db/database.ts";
import { testDatabase } from "./db/testing.ts";
import { fakeTransport } from "./kernel/fake_transport.ts";
import { parseConfig } from "./kernel/config.ts";
import { memoryPubSub } from "./kernel/pubsub.ts";
import { contextFor } from "./run.ts";

const parsed = await parseConfig(`
domain = "social.example"
media.storage.filesystem = "media"

[database]
sqlite = "verso.db"
`);
assert(parsed.ok);

Deno.test("contextFor federates through the transport it is given", async () => {
    const db = await testDatabase<Database>() as unknown as Kysely<Database>;
    try {
        const transport = fakeTransport();

        const { ctx } = contextFor(parsed.config, db, memoryPubSub(), transport);

        assertStrictEquals(ctx.transport, transport);
        assertStrictEquals(ctx.webTransport, transport);
    } finally {
        await db.destroy();
    }
});
