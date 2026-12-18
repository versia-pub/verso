import { assertEquals, assertExists } from "@std/assert";
import { tableOwners } from "./owners.ts";

Deno.test("docs/modules.md lists the owner of every table", async () => {
    const docs = await Deno.readTextFile(new URL("../../docs/modules.md", import.meta.url));
    const after = docs.split("## Who owns which table")[1];
    assertExists(after, 'docs/modules.md has no "Who owns which table" section');
    const section = after.split(/^## /m)[0];
    const listed: string[] = [];

    for (const row of section.split("\n").filter((line) => line.startsWith("| `"))) {
        const [tables, module] = row.split("|").slice(1, 3).map((cell) => cell.trim());

        for (const [, table] of tables.matchAll(/`([^`]+)`/g)) {
            listed.push(`${table}: ${module.replaceAll("`", "")}`);
        }
    }
    const owned = Object.entries(tableOwners).map(([table, module]) => `${table}: ${module}`);

    assertEquals(listed.sort(), owned.sort());
});
