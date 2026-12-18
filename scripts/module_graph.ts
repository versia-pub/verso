/**
 * The module graph of the repository's TypeScript files, as `deno info --json` lists it.
 * Used by the scripts that check imports.
 */

/** Directories that hold no code of the repository's own. */
export const skipped = new Set([
    "vendor",
    "node_modules",
    ".git",
    ".direnv",
    ".svelte-kit",
    "build",
]);

/** One import of a module; `specifier` is the text as written. */
export type Dependency = {
    readonly specifier: string;
    readonly code?: { readonly specifier: string };
    readonly type?: { readonly specifier: string };
};

/** A module with the imports it makes. */
export type Module = { readonly specifier: string; readonly dependencies?: Dependency[] };

/** The paths of the `.ts` files under `directory`, leaving out `skipped` directories. */
export const typeScriptFiles = async (directory: string): Promise<string[]> => {
    const files: string[] = [];

    for await (const entry of Deno.readDir(directory)) {
        const path = `${directory}/${entry.name}`;
        if (entry.isDirectory && !skipped.has(entry.name)) {
            files.push(...await typeScriptFiles(path));
        } else if (entry.isFile && entry.name.endsWith(".ts")) {
            files.push(path);
        }
    }

    return files;
};

const root = new URL(`file://${Deno.cwd()}/`);
const prefix = "data:application/typescript,";
// Linux caps one argument at 128 KiB.
const maxUrlLength = 64 * 1024;

const importOf = (file: string) =>
    encodeURIComponent(`import ${JSON.stringify(new URL(file, root).href)};`);

const modulesOf = async (files: string[]): Promise<Module[]> => {
    const rootSpecifier = prefix + files.map(importOf).join("");
    const output = await new Deno.Command("deno", { args: ["info", "--json", rootSpecifier] })
        .output();
    if (!output.success) {
        throw new Error(`deno info failed: ${new TextDecoder().decode(output.stderr)}`);
    }

    const info: { modules: Module[] } = JSON.parse(new TextDecoder().decode(output.stdout));

    return info.modules.filter((module) => module.specifier !== rootSpecifier);
};

/** Every module the `files` reach, including themselves, once each. */
export const moduleGraph = async (files: string[]): Promise<Module[]> => {
    const modules = new Map<string, Module>();
    const reached = (file: string) => modules.has(new URL(file, root).href);

    let chunk: string[] = [];
    let length = prefix.length;
    const flush = async () => {
        for (const module of await modulesOf(chunk)) modules.set(module.specifier, module);
        chunk = [];
        length = prefix.length;
    };

    for (const file of files) {
        if (reached(file)) continue;

        const size = importOf(file).length;
        if (chunk.length > 0 && length + size > maxUrlLength) await flush();
        chunk.push(file);
        length += size;
    }
    if (chunk.length > 0) await flush();

    return [...modules.values()];
};
