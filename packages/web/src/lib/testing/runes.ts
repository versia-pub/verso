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

/** `source` as JavaScript, with the types gone. */
const transpile = (source: URL): string =>
    ts.transpileModule(Deno.readTextFileSync(source), {
        compilerOptions: {
            target: ts.ScriptTarget.ESNext,
            module: ts.ModuleKind.ESNext,
            verbatimModuleSyntax: true,
        },
    }).outputText;

/** The specifiers of the relative imports and exports of `file`. */
const relativeImports = (file: ts.SourceFile): ts.StringLiteral[] =>
    file.statements.flatMap((statement) => {
        if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return [];

        const specifier = statement.moduleSpecifier;
        if (specifier === undefined || !ts.isStringLiteral(specifier)) return [];

        return specifier.text.startsWith(".") ? [specifier] : [];
    });

/** Whether each source reaches a `.svelte.ts` module through plain imports. */
const reaching = new Map<string, boolean>();

/**
 * Whether the plain module `url` imports a `.svelte.ts` module, directly or through other plain
 * ones. Cycles among compiled modules aren't supported, as `compile` would wait on itself.
 */
const reachesRunes = (url: URL): boolean => {
    const cached = reaching.get(url.href);
    if (cached !== undefined) return cached;

    reaching.set(url.href, false);

    const file = ts.createSourceFile("module.js", transpile(url), ts.ScriptTarget.ESNext);
    const reached = relativeImports(file).some((specifier) => {
        const target = new URL(specifier.text, url);

        return target.pathname.endsWith(".svelte.ts") ||
            target.href.startsWith(root.href) && reachesRunes(target);
    });
    reaching.set(url.href, reached);

    return reached;
};

/** `code` with the relative imports and exports pointing at the files that hold them. */
const pointImports = async (code: string, source: URL): Promise<string> => {
    const file = ts.createSourceFile("module.js", code, ts.ScriptTarget.ESNext);
    const edits: { start: number; end: number; text: string }[] = [];

    await Promise.all(
        relativeImports(file).map(async (specifier) => {
            const url = new URL(specifier.text, source);
            const compiled = url.pathname.endsWith(".svelte.ts") ||
                url.href.startsWith(root.href) && reachesRunes(url);
            const target = compiled ? await compile(url) : url.href;
            edits.push({
                start: specifier.getStart(file),
                end: specifier.getEnd(),
                text: JSON.stringify(target),
            });
        }),
    );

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
    const { js } = compileModule(await pointImports(transpile(source), source), {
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
 * The module at `url`, a `.svelte.ts` file in the web package, with its runes compiled. Import a
 * module that reaches runes only through this, or a test gets a second copy. Tests need
 * `--conditions=browser`. Write the type as `typeof import("./x.svelte.ts")`.
 */
export const importRunes = async <T>(url: string | URL): Promise<T> =>
    await import(await compile(new URL(url))) as T;
