import { assertEquals } from "@std/assert";
import plugin from "./plugin.ts";

const problems = (source: string) => Deno.lint.runPlugin(plugin, "sample.ts", source).length;

Deno.test("function declarations and expressions are reported", () => {
    assertEquals(problems("function a() {}"), 1);
    assertEquals(problems("export function a(): void {}"), 1);
    assertEquals(problems("const a = function () {};"), 1);
    assertEquals(problems("const o = { f: function () {} };"), 1);
});

Deno.test("arrow functions, methods and generators are allowed", () => {
    assertEquals(problems("const a = () => {};"), 0);
    assertEquals(problems("const o = { m() {}, get x() { return 1; } };"), 0);
    assertEquals(problems("class C { m() {} }"), 0);
    assertEquals(problems("function* g() { yield 1; }"), 0);
});

Deno.test("interfaces and enums are reported", () => {
    assertEquals(problems("interface A { a: string }"), 1);
    assertEquals(problems("export interface B extends A { b: number }"), 1);
    assertEquals(problems("enum C { X, Y }"), 1);
    assertEquals(problems('const enum D { X = "x" }'), 1);
});

Deno.test("type aliases and string unions are allowed", () => {
    assertEquals(problems("type A = { a: string };"), 0);
    assertEquals(problems("type B = A & { b: number };"), 0);
    assertEquals(problems('type C = "x" | "y";'), 0);
});

Deno.test("an interface and an enum are each told what to use instead", () => {
    const messages = (source: string) =>
        Deno.lint.runPlugin(plugin, "sample.ts", source).map((problem) => problem.message);

    assertEquals(messages("interface A {}"), ["Use a `type` alias instead of `interface`."]);
    assertEquals(messages("enum C { X }"), ["Use a union of string literals instead of `enum`."]);
});

Deno.test("query builders and value imports from kysely are reported outside query files", () => {
    const inService = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/notes/drafts.ts", source).length;

    assertEquals(inService('await ctx.db.selectFrom("notes").selectAll().execute();'), 1);
    assertEquals(inService('ctx.db.insertInto("notes").values(row);'), 1);
    assertEquals(inService('tx.db.updateTable("notes").set(row);'), 1);
    assertEquals(inService('ctx.db.deleteFrom("notes");'), 1);
    assertEquals(inService('ctx.db.updateTable("a").where((eb) => eb.selectFrom("b"));'), 2);
    assertEquals(inService('import { sql } from "kysely";'), 1);
    assertEquals(inService('import { sql, type Kysely } from "kysely";'), 1);
});

Deno.test("type imports from kysely and other calls are allowed outside query files", () => {
    const inService = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/notes/drafts.ts", source).length;

    assertEquals(inService('import type { Selectable } from "kysely";'), 0);
    assertEquals(inService('import { type Kysely, type Selectable } from "kysely";'), 0);
    assertEquals(inService('import { sql } from "./sql.ts";'), 0);
    assertEquals(inService("ctx.db.transaction(work);"), 0);
    assertEquals(inService("selectFrom();"), 0);
});

Deno.test("query files, the database layer and test helpers may build queries", () => {
    const source = 'import { sql } from "kysely";\nctx.db.selectFrom("notes");';
    const problemsIn = (filename: string) => Deno.lint.runPlugin(plugin, filename, source).length;

    assertEquals(problemsIn("app/notes/note_queries.ts"), 0);
    assertEquals(problemsIn("app/db/paging.ts"), 0);
    assertEquals(problemsIn("app/db/migrations/0001_init.ts"), 0);
    assertEquals(problemsIn("app/notes/testing.ts"), 0);
    assertEquals(problemsIn("app/testing/context.ts"), 0);
    assertEquals(problemsIn("app/notes/drafts.test.ts"), 0);
    assertEquals(problemsIn("app/notes/queries.ts"), 2);
    assertEquals(problemsIn("app/http/dbx/readiness.ts"), 2);
    assertEquals(problemsIn("app/dbx/readiness.ts"), 2);
    assertEquals(problemsIn("app/notes/testing_helpers.ts"), 2);
    assertEquals(problemsIn("app/notes/latesting.ts"), 2);
    assertEquals(problemsIn("app/notes/contest.ts"), 2);
    assertEquals(problemsIn("app/notes/note_queries.tsx"), 2);
});

Deno.test("Windows paths to files that may build queries are recognised", () => {
    const source = 'ctx.db.selectFrom("notes");';

    assertEquals(Deno.lint.runPlugin(plugin, "app\\db\\paging.ts", source).length, 0);
});
