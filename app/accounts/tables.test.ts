import { assertEquals, assertRejects } from "@std/assert";
import type { Context } from "../kernel/context.ts";
import { createTestContext } from "../testing/context.ts";
import { createLocalAccount } from "./testing.ts";

const createRole = async (ctx: Context, id: string, name: string) => {
    await ctx.db.insertInto("roles")
        .values({ id, name, permissions: ["roles"], created_at: ctx.clock.now() })
        .execute();
};

const assign = async (ctx: Context, roleId: string, issuer: string | null) => {
    await ctx.db.insertInto("account_roles")
        .values({ account_id: "alice", role_id: roleId, issuer, created_at: ctx.clock.now() })
        .execute();
};

Deno.test("roles keep their permissions, and their names are unique ignoring case", async () => {
    await using test = await createTestContext();
    await createRole(test.ctx, "r", "Admin");

    assertEquals(
        await test.ctx.db.selectFrom("roles")
            .select(["name", "description", "permissions", "priority", "visible", "color", "icon"])
            .execute(),
        [{
            name: "Admin",
            description: "",
            permissions: ["roles"],
            priority: 0,
            visible: false,
            color: "",
            icon: null,
        }],
    );
    await assertRejects(() => createRole(test.ctx, "s", "admin"));
});

Deno.test("an admin and each issuer give a role to an account once", async () => {
    await using test = await createTestContext();
    await createLocalAccount(test.ctx, "alice");
    await createRole(test.ctx, "r", "Admin");

    await assign(test.ctx, "r", null);
    await assign(test.ctx, "r", "https://id.example");
    await assign(test.ctx, "r", "https://id.partner.example");

    await assertRejects(() => assign(test.ctx, "r", null));
    await assertRejects(() => assign(test.ctx, "r", "https://id.example"));
    await assertRejects(() => assign(test.ctx, "missing", null));
});

Deno.test("deleting a role or an account takes its assignments with it", async () => {
    await using test = await createTestContext();
    await createLocalAccount(test.ctx, "alice");
    await createRole(test.ctx, "r", "Admin");
    await createRole(test.ctx, "s", "Moderator");
    await assign(test.ctx, "r", null);
    await assign(test.ctx, "s", null);
    const assignments = () => test.ctx.db.selectFrom("account_roles").select("role_id").execute();

    await test.ctx.db.deleteFrom("roles").where("id", "=", "r").execute();
    assertEquals(await assignments(), [{ role_id: "s" }]);

    await test.ctx.db.deleteFrom("accounts").execute();
    assertEquals(await assignments(), []);
});
