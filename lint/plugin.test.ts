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
    assertEquals(problemsIn("scripts/webapp/db/fix.ts"), 2);
});

Deno.test("Windows paths to files that may build queries are recognised", () => {
    const source = 'ctx.db.selectFrom("notes");';

    assertEquals(Deno.lint.runPlugin(plugin, "app\\db\\paging.ts", source).length, 0);
});

Deno.test("a module may write to its own tables, aliased or not", () => {
    const inTags = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/tags/tag_queries.ts", source).length;

    assertEquals(inTags('ctx.db.insertInto("tags").values(row);'), 0);
    assertEquals(inTags('ctx.db.updateTable("tags as t").set(row);'), 0);
    assertEquals(inTags('ctx.db.deleteFrom("featured_tags");'), 0);
    assertEquals(inTags('ctx.db.selectFrom("accounts").selectAll();'), 0);
});

Deno.test("writing to another module's table is reported, with its owner named", () => {
    const messages = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/trends/trend_queries.ts", source)
            .map((problem) => problem.message);

    assertEquals(messages('ctx.db.updateTable("tags").set(row);'), [
        "`trends` doesn't own `tags`; call a function from `tags` instead.",
    ]);
    assertEquals(messages('ctx.db.insertInto("accounts").values(row);').length, 1);
    assertEquals(messages('ctx.db.deleteFrom("preview_cards");').length, 1);
    assertEquals(messages('ctx.db.updateTable("tags as t").set(row);'), [
        "`trends` doesn't own `tags`; call a function from `tags` instead.",
    ]);
    assertEquals(messages('ctx.db.updateTable(" tags  AS\tt").set(row);').length, 1);
    assertEquals(messages('ctx.db.insertInto("preview_card_providers").values(row);'), []);
    assertEquals(messages("ctx.db.updateTable(table).set(row);"), []);
    assertEquals(messages("ctx.db.insertInto(5);"), []);
    assertEquals(messages("ctx.db.updateTable(null);"), []);
});

Deno.test("tests, test helpers and the database layer may write to any table", () => {
    const source = 'ctx.db.updateTable("tags").set(row);';
    const problemsIn = (filename: string) =>
        Deno.lint.runPlugin(plugin, filename, source).filter((problem) =>
            problem.message.includes("doesn't own")
        ).length;

    assertEquals(problemsIn("app/trends/review.test.ts"), 0);
    assertEquals(problemsIn("app/trends/testing.ts"), 0);
    assertEquals(problemsIn("app/testing/context.ts"), 0);
    assertEquals(problemsIn("app/db/migrations/0001_init.ts"), 0);
    assertEquals(problemsIn("app/trends/trend_queries.ts"), 1);
    assertEquals(problemsIn("app\\trends\\review.test.ts"), 0);
    assertEquals(problemsIn("app\\db\\paging.ts"), 0);
});

Deno.test("the module is read from the repository's app folder, as an absolute path or not", () => {
    const source = 'ctx.db.updateTable("tags").set(row);';
    const root = new URL("../", import.meta.url).pathname;
    const problemsIn = (filename: string) =>
        Deno.lint.runPlugin(plugin, filename, source).filter((problem) =>
            problem.message.includes("doesn't own")
        ).length;

    assertEquals(problemsIn(`${root}app/trends/review.ts`), 1);
    assertEquals(problemsIn(`${root}app/tags/tags.ts`), 0);
    assertEquals(problemsIn(`${root}packages/web/app/trends/review.ts`), 0);
    assertEquals(problemsIn("app\\trends\\review.ts"), 1);
});

Deno.test("files outside app are ignored", () => {
    const source = 'ctx.db.updateTable("tags").set(row);';
    const problemsIn = (filename: string) =>
        Deno.lint.runPlugin(plugin, filename, source).filter((problem) =>
            problem.message.includes("doesn't own")
        ).length;

    assertEquals(problemsIn("scripts/fix.ts"), 0);
    assertEquals(problemsIn("packages/web/fix.ts"), 0);
    assertEquals(problemsIn("packages/web/app/trends/review.ts"), 0);
    assertEquals(problemsIn("app/main.ts"), 0);
});

Deno.test("feature and root wiring imports from http, db and jobs files are reported", () => {
    const inFile = (filename: string, source: string) =>
        Deno.lint.runPlugin(plugin, filename, source).filter((problem) =>
            problem.message.includes("infrastructure layers")
        ).length;

    assertEquals(inFile("app/http/app.ts", 'import { a } from "../accounts/tables.ts";'), 1);
    assertEquals(inFile("app/db/paging.ts", 'import { a } from "../accounts/tables.ts";'), 1);
    assertEquals(inFile("app/jobs/worker.ts", 'import { a } from "../notes/notes.ts";'), 1);
    assertEquals(inFile("app/http/app.ts", 'import { a } from "../registry.ts";'), 1);
    assertEquals(inFile("app/jobs/worker.ts", 'import type { A } from "../services.ts";'), 1);
    assertEquals(inFile("app/http/app.ts", 'import { a } from "../routes.ts";'), 1);
    assertEquals(inFile("app/jobs/worker.ts", 'import { a } from "../queues.ts";'), 1);
    assertEquals(inFile("app/http/app.ts", 'import type { A } from "../accounts/a.ts";'), 1);
});

Deno.test("shared layer imports are allowed, and so are non-relative ones", () => {
    const inFile = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/http/app.ts", source).length;

    assertEquals(inFile('import { a } from "../kernel/clock.ts";'), 0);
    assertEquals(inFile('import { a } from "../config/config.ts";'), 0);
    assertEquals(inFile('import { a } from "../adapters/transport.ts";'), 0);
    assertEquals(inFile('import { a } from "../db/paging.ts";'), 0);
    assertEquals(inFile('import { a } from "../jobs/queue.ts";'), 0);
    assertEquals(inFile('import { a } from "./input.ts";'), 0);
    assertEquals(inFile('import { a } from "./nested/input.ts";'), 0);
    assertEquals(inFile('import { Hono } from "jsr:@hono/hono";'), 0);
    assertEquals(inFile('import { z } from "zod";'), 0);
});

Deno.test("the Database type may be imported as a type, but not as a value", () => {
    const inFile = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/db/paging.ts", source).length;

    assertEquals(inFile('import type { Database } from "../tables.ts";'), 0);
    assertEquals(inFile('import { type Database } from "../tables.ts";'), 0);
    assertEquals(inFile('import { Database } from "../tables.ts";'), 1);
    assertEquals(inFile('import { type Database, other } from "../tables.ts";'), 1);
    assertEquals(inFile('import "../tables.ts";'), 1);
    assertEquals(inFile('import type { A } from "../tables_extra.ts";'), 1);
    assertEquals(inFile('import { a } from "../../vendor/app/db/paging.ts";'), 1);
});

Deno.test("export from a feature module is reported", () => {
    const inFile = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/jobs/index.ts", source).length;

    assertEquals(inFile('export { a } from "../notes/notes.ts";'), 1);
    assertEquals(inFile('export * from "../notes/notes.ts";'), 1);
    assertEquals(inFile('const a = await import("../notes/notes.ts");'), 1);
    assertEquals(inFile('export type { Database } from "../tables.ts";'), 0);
    assertEquals(inFile('export { Database } from "../tables.ts";'), 1);
    assertEquals(inFile('export { a } from "../kernel/clock.ts";'), 0);
    assertEquals(inFile("export const a = 1;"), 0);
});

Deno.test("test files and testing helpers may import feature modules", () => {
    const source = 'import { a } from "../accounts/tables.ts";';
    const problemsIn = (filename: string) => Deno.lint.runPlugin(plugin, filename, source).length;

    assertEquals(problemsIn("app/http/app.test.ts"), 0);
    assertEquals(problemsIn("app/http/views.test.tsx"), 0);
    assertEquals(problemsIn("app/db/testing.ts"), 0);
    assertEquals(problemsIn("app/jobs/testing/context.ts"), 0);
    assertEquals(problemsIn("app/http/app.ts"), 1);
    assertEquals(problemsIn("app/http/latesting.ts"), 1);
});

Deno.test("files outside db, http and jobs may import feature modules", () => {
    const source = 'import { a } from "../accounts/tables.ts";';
    const problemsIn = (filename: string) => Deno.lint.runPlugin(plugin, filename, source).length;

    assertEquals(problemsIn("app/notes/notes.ts"), 0);
    assertEquals(problemsIn("app/config/config.ts"), 0);
    assertEquals(problemsIn("app/registry.ts"), 0);
    assertEquals(problemsIn("packages/web/app/http/app.ts"), 0);
    assertEquals(problemsIn(`${new URL("../", import.meta.url).pathname}app/http/app.ts`), 1);
    assertEquals(problemsIn("app\\http\\app.ts"), 1);
});

Deno.test("a JSON import is not a feature import, but a TSX module is", () => {
    const inFile = (source: string) =>
        Deno.lint.runPlugin(plugin, "app/http/openapi.ts", source).length;

    assertEquals(inFile('import config from "../../deno.json" with { type: "json" };'), 0);
    assertEquals(inFile('import { frontView } from "../web/front.tsx";'), 1);
});
