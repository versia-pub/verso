import { assert, assertEquals, assertStrictEquals } from "@std/assert";
import type { Kysely } from "kysely";
import type { Database } from "./tables.ts";
import { testDatabase } from "./db/testing.ts";
import { fakeTransport } from "./testing/fake_transport.ts";
import { parseConfig } from "./config/config.ts";
import { memoryPubSub } from "./kernel/pubsub.ts";
import { captureLogs } from "./testing/logs.ts";
import { contextFor, run, runMigrations } from "./run.ts";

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

Deno.test("run stops at the first startup check that fails, saying which", async () => {
    const root = await Deno.makeTempDir();
    try {
        await Deno.writeTextFile(`${root}/file`, "not a directory");
        const result = await parseConfig(`
domain = "social.example"
media.storage.filesystem = "${root}/file"

[database]
sqlite = "${root}/verso.db"
`);
        assert(result.ok);
        const start = async () => {
            await using logs = await captureLogs();
            const code = await run("work", result.config, new URL(`file://${root}/`));

            return {
                code,
                logged: logs.records.map(({ level, rawMessage }) => [level, rawMessage]),
            };
        };

        const withoutKeys = await start();
        await runMigrations(result.config);
        const withoutFiles = await start();

        assertEquals(withoutKeys, { code: 1, logged: [["fatal", "{error}"]] });
        assertEquals(withoutFiles, {
            code: 1,
            logged: [["fatal", "Can't keep uploaded files: {error}"]],
        });
    } finally {
        await Deno.remove(root, { recursive: true });
    }
});
