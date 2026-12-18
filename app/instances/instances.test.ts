import { assertRejects } from "@std/assert";
import { createTestContext } from "../testing/context.ts";
import { createInstance } from "./testing.ts";

const remoteAccount = (instanceId: string) => ({
    id: "r",
    username: "alice",
    instance_id: instanceId,
    remote_id: "1",
    created_at: new Date(),
});

Deno.test("an account's instance must exist", async () => {
    await using test = await createTestContext();

    await assertRejects(() =>
        test.ctx.db.insertInto("accounts").values(remoteAccount("missing")).execute()
    );
});

Deno.test("an instance can't be deleted while accounts live on it", async () => {
    await using test = await createTestContext();
    const instance = await createInstance(test.ctx, "b.example");
    await test.ctx.db.insertInto("accounts").values(remoteAccount(instance)).execute();

    await assertRejects(() => test.ctx.db.deleteFrom("instances").execute());
});

Deno.test("each domain is one instance", async () => {
    await using test = await createTestContext();
    await createInstance(test.ctx, "b.example");

    await assertRejects(() =>
        test.ctx.db.insertInto("instances")
            .values({
                id: "other",
                domain: "b.example",
                protocol: "versia",
                public_key: null,
                key_fetched_at: null,
                created_at: new Date(),
            })
            .execute()
    );
});
