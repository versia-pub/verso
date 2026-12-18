import { assertEquals, assertStringIncludes } from "@std/assert";
import { formatOrderProblems, moduleOrderProblems } from "./module_order.ts";

const order = ["low", "mid", "high", "root"];

const check = (edges: Record<string, string[]>, allowed: string[] = []) =>
    moduleOrderProblems(
        new Map(Object.entries(edges).map(([file, imports]) => [file, new Set(imports)])),
        order,
        new Set(allowed),
    );

Deno.test("importing a module before it in the order, or within a module, is fine", () => {
    const problems = check({
        "app/high/a.ts": ["app/low/b.ts", "app/mid/c.ts", "app/high/d.ts"],
    });

    assertEquals(problems.backEdges.size, 0);
    assertEquals(problems.stale, []);
    assertEquals(problems.unknown, []);
});

Deno.test("a back-edge is reported with the files that cause it", () => {
    const problems = check({
        "app/low/a.ts": ["app/high/x.ts"],
        "app/low/b.ts": ["app/high/y.ts"],
    });

    assertEquals(
        problems.backEdges,
        new Map([["low -> high", [
            "app/low/a.ts imports app/high/x.ts",
            "app/low/b.ts imports app/high/y.ts",
        ]]]),
    );
});

Deno.test("an allowed back-edge passes, and one that no longer happens is stale", () => {
    const allowed = check({ "app/low/a.ts": ["app/high/x.ts"] }, ["low -> high", "mid -> high"]);

    assertEquals(allowed.backEdges.size, 0);
    assertEquals(allowed.stale, ["mid -> high"]);
});

Deno.test("modules missing from the order are reported, as importer or target", () => {
    const problems = check({
        "app/low/a.ts": ["app/extra/x.ts"],
        "app/other/b.ts": ["app/low/a.ts"],
    });

    assertEquals(problems.unknown, ["extra", "other"]);
    assertEquals(problems.backEdges.size, 0);
});

Deno.test("test files are skipped as importers but still count as targets", () => {
    const skipped = check({
        "app/a/x.test.ts": ["app/high/x.ts"],
        "app/testing/y.ts": ["app/high/x.ts"],
        "app/low/testing.ts": ["app/high/x.ts"],
    });
    const counted = check({ "app/low/a.ts": ["app/testing/y.ts"] });

    assertEquals(skipped.backEdges.size, 0);
    assertEquals(skipped.unknown, []);
    assertEquals(counted.unknown, ["testing"]);
});

Deno.test("imports of app/tables.ts, app/events.ts and paths outside app/ are ignored", () => {
    const problems = check({
        "app/low/a.ts": ["app/tables.ts", "app/events.ts"],
        "packages/p/a.ts": ["app/high/x.ts"],
        "app/high/b.ts": ["packages/p/a.ts"],
    });

    assertEquals(problems.backEdges.size, 0);
    assertEquals(problems.unknown, []);
});

Deno.test("the root files may import any module, but no module may import them", () => {
    const problems = check({
        "app/routes.ts": ["app/high/x.ts"],
        "app/low/a.ts": ["app/routes.ts"],
    });

    assertEquals([...problems.backEdges.keys()], ["low -> root"]);
});

Deno.test("the report is empty without problems and explains each kind otherwise", () => {
    const none = formatOrderProblems(check({ "app/high/a.ts": ["app/low/b.ts"] }));
    const report = formatOrderProblems(check({
        "app/low/a.ts": ["app/high/x.ts", "app/extra/y.ts"],
    }, ["mid -> high"]));

    assertEquals(none, "");
    assertStringIncludes(report, "app/low imports app/high");
    assertStringIncludes(report, "  app/low/a.ts imports app/high/x.ts");
    assertStringIncludes(report, 'add "low -> high" to `allowedBackEdges`');
    assertStringIncludes(report, "mid -> high");
    assertStringIncludes(report, "  app/extra");
});
