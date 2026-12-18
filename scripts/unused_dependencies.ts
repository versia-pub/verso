/**
 * Fails if an import in deno.json isn't used by any TypeScript file in the repository.
 * `deno info --json` lists each file's imports exactly as written, like "zod".
 */
import denoConfig from "../deno.json" with { type: "json" };

import { moduleGraph, typeScriptFiles } from "./module_graph.ts";

const used = new Set<string>();

for (const module of await moduleGraph(await typeScriptFiles("."))) {
    for (const dependency of module.dependencies ?? []) used.add(dependency.specifier);
}

const isUsed = (name: string) =>
    used.has(name) ||
    [...used].some((specifier) => specifier.startsWith(`${name}/`));

// Deno finds @types/<name> for <name> by itself, so nothing imports it directly.
const unused = Object.keys(denoConfig.imports).filter((name) =>
    !isUsed(name.startsWith("@types/") ? name.slice("@types/".length) : name)
);

if (unused.length > 0) {
    // deno-lint-ignore no-console -- this script's whole output is its report
    console.error(`Unused dependencies in deno.json: ${unused.join(", ")}`);
    Deno.exit(1);
}
