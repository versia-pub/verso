/**
 * Fails if the repository's TypeScript files import each other in a cycle, even through types, or
 * if a module in `app/` imports one after it in the order in `module_order.ts`. `deno info --json`
 * gives the graph as Deno resolves it, so this doesn't parse imports itself.
 */

import { moduleGraph, skipped, typeScriptFiles } from "./module_graph.ts";
import {
    allowedBackEdges,
    formatOrderProblems,
    moduleOrderProblems,
    order,
} from "./module_order.ts";

const root = new URL(`file://${Deno.cwd()}/`);

/** The repository's own files, by path from its root, leaving out dependencies. */
const ownPath = (specifier: string) => {
    if (!specifier.startsWith(root.href)) return undefined;

    const path = specifier.slice(root.href.length);
    return skipped.has(path.split("/")[0]) ? undefined : path;
};

/** Each file's imports of other files in the repository. */
const graph = new Map<string, Set<string>>();

for (const module of await moduleGraph(await typeScriptFiles("."))) {
    const from = ownPath(module.specifier);
    if (from === undefined) continue;

    const imports = (module.dependencies ?? [])
        .flatMap((dependency) => [dependency.code?.specifier, dependency.type?.specifier])
        .flatMap((specifier) => specifier === undefined ? [] : [ownPath(specifier)])
        .filter((path) => path !== undefined);
    graph.set(from, new Set(imports));
}

/**
 * Groups of files that each reach all the others: Tarjan's strongly connected components. Only
 * groups of more than one file are cycles, since nothing imports itself.
 */
const cycles = (): string[][] => {
    const index = new Map<string, number>();
    const lowest = new Map<string, number>();
    const stack: string[] = [];
    const found: string[][] = [];

    const visit = (file: string) => {
        index.set(file, index.size);
        lowest.set(file, index.get(file) ?? 0);
        stack.push(file);

        for (const imported of graph.get(file) ?? []) {
            if (!index.has(imported)) {
                visit(imported);
                lowest.set(file, Math.min(lowest.get(file) ?? 0, lowest.get(imported) ?? 0));
            } else if (stack.includes(imported)) {
                lowest.set(file, Math.min(lowest.get(file) ?? 0, index.get(imported) ?? 0));
            }
        }

        if (lowest.get(file) !== index.get(file)) return;

        const group: string[] = [];
        let member: string | undefined;
        do {
            member = stack.pop();
            if (member !== undefined) group.push(member);
        } while (member !== undefined && member !== file);

        if (group.length > 1) found.push(group.toSorted());
    };

    for (const file of graph.keys()) {
        if (!index.has(file)) visit(file);
    }

    return found;
};

// Test fixtures may form a cycle on purpose, to test code that loads modules.
const isFixture = (file: string) => /(^|\/)testing\/fixture-[^/]+\.ts$/.test(file);
const found = cycles().filter((group) => !group.every(isFixture));

const reports: string[] = [];

if (found.length > 0) {
    const report = found.map((group) =>
        group.map((file) => {
            const imports = [...graph.get(file) ?? []].filter((path) => group.includes(path));

            return `  ${file} imports ${imports.join(", ")}`;
        }).join("\n")
    );

    reports.push(`Import cycles:\n${report.join("\n\n")}`);
}

const orderReport = formatOrderProblems(moduleOrderProblems(graph, order, allowedBackEdges));
if (orderReport !== "") reports.push(orderReport);

if (reports.length > 0) {
    // deno-lint-ignore no-console -- this script's whole output is its report
    console.error(reports.join("\n\n"));
    Deno.exit(1);
}
