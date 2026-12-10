/**
 * Imports a `.svelte.ts` module in a test, compiling its runes, which Deno doesn't.
 * @module
 */
import { compileModule } from "svelte/compiler";
import ts from "typescript";
import { fileURLToPath } from "node:url";

/** The web package, whose import map resolves `svelte/internal/client` for the output. */
const root = new URL("../../../", import.meta.url);
const output = new URL(".runes/", root);

/** The output of each source, so that a module is compiled once however often it is imported. */
const built = new Map<string, Promise<string>>();

/** `code` with the relative imports and exports pointing at the files that hold them. */
const pointImports = async (code: string, source: URL): Promise<string> => {
    const file = ts.createSourceFile("module.js", code, ts.ScriptTarget.ESNext);
    const edits: { start: number; end: number; text: string }[] = [];

    await Promise.all(file.statements.map(async (statement) => {
        if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return;

        const specifier = statement.moduleSpecifier;
        if (specifier === undefined || !ts.isStringLiteral(specifier)) return;
        if (!specifier.text.startsWith(".")) return;

        const url = new URL(specifier.text, source);
        const target = url.pathname.endsWith(".svelte.ts") ? await compile(url) : url.href;
        edits.push({
            start: specifier.getStart(file),
            end: specifier.getEnd(),
            text: JSON.stringify(target),
        });
    }));

    return edits
        .sort((a, b) => b.start - a.start)
        .reduce(
            (text, { start, end, text: edit }) => text.slice(0, start) + edit + text.slice(end),
            code,
        );
};

const build = async (source: URL): Promise<string> => {
    if (!source.href.startsWith(root.href)) {
        throw new Error(`Can't compile ${source.href}: it isn't in the web package`);
    }

    const target = new URL(source.href.slice(root.href.length).replace(/\.ts$/, ".js"), output);
    const { outputText } = ts.transpileModule(await Deno.readTextFile(source), {
        compilerOptions: {
            target: ts.ScriptTarget.ESNext,
            module: ts.ModuleKind.ESNext,
            verbatimModuleSyntax: true,
        },
    });
    const { js } = compileModule(await pointImports(outputText, source), {
        filename: fileURLToPath(source),
        generate: "client",
    });

    // Test files in other processes write the same files, and a rename never shows half of one.
    const temporary = new URL(`${target.href}.${crypto.randomUUID()}.tmp`);
    await Deno.mkdir(new URL("./", target), { recursive: true });
    await Deno.writeTextFile(temporary, js.code);
    await Deno.rename(temporary, target);

    return target.href;
};

/** The URL of the compiled `source`, which compiles what it imports too. */
const compile = (source: URL): Promise<string> => {
    const key = source.href;
    const cached = built.get(key);
    if (cached !== undefined) return cached;

    const started = build(source);
    built.set(key, started);

    return started;
};

/**
 * The module at `url`, a `.svelte.ts` file in the web package, with its runes compiled. Its
 * `.svelte.ts` imports are compiled too and the rest are the real files. Write the type of the
 * module as `typeof import("./x.svelte.ts")`. The output is in `.runes/`, which git ignores.
 * Tests need `--conditions=browser`, or `svelte` is its server build, where nothing is tracked.
 * Dynamic imports and `import.meta` in a compiled module resolve against `.runes/`, and a plain
 * `.ts` file's `.svelte.ts` imports stay uncompiled.
 */
export const importRunes = async <T>(url: string | URL): Promise<T> =>
    await import(await compile(new URL(url))) as T;
