/** Verso's own lint rules, for conventions `deno lint` has no built-in rule for. */

import { tableOwners } from "../app/db/owners.ts";

const builders = new Set(["selectFrom", "insertInto", "updateTable", "deleteFrom"]);

const writers = new Set(["insertInto", "updateTable", "deleteFrom"]);

/** Tests, the database layer and test helpers. */
const exemptFile = /\.test\.ts$|(^|\/)app\/db\/|(^|\/)testing(\.ts$|\/)/;

const repoRoot = new URL("../", import.meta.url).pathname;

/** The repo-relative path of a file, or the path as given when it isn't under the repo. */
const repoPath = (filename: string): string => {
    const path = filename.replaceAll("\\", "/");

    return path.startsWith(repoRoot) ? path.slice(repoRoot.length) : path;
};

/** The module an `app/<module>/` file is in, or `undefined` for a file elsewhere. */
const moduleOf = (filename: string): string | undefined =>
    /^app\/([^/]+)\//.exec(repoPath(filename))?.[1];

/** Files that may build queries: query modules, and the exempt files. */
const mayQuery = (filename: string) =>
    /_queries\.ts$/.test(filename) || exemptFile.test(filename.replaceAll("\\", "/"));

/** The shared layers, which may import only each other, the kernel, config and adapters. */
const sharedLayerFile = /^app\/(db|http|jobs)\//;

const sharedLayerTarget = /^app\/(adapters|config|db|http|jobs|kernel)\//;

/** Whether an import or export brings in types only. */
const isTypeOnly = (node: Deno.lint.Node): boolean => {
    if (node.type === "ImportDeclaration") {
        return node.importKind === "type" ||
            (node.specifiers.length > 0 &&
                node.specifiers.every((item) =>
                    item.type === "ImportSpecifier" && item.importKind === "type"
                ));
    }

    return node.type === "ExportNamedDeclaration" && node.exportKind === "type";
};

const plugin: Deno.lint.Plugin = {
    name: "verso",
    rules: {
        // Queries live in `*_queries.ts`, so every query a module runs is in one place.
        "queries-only": {
            create(context) {
                if (mayQuery(context.filename)) return {};

                return {
                    CallExpression(node) {
                        const callee = node.callee;

                        if (
                            callee.type === "MemberExpression" &&
                            callee.property.type === "Identifier" &&
                            builders.has(callee.property.name)
                        ) {
                            context.report({
                                node,
                                message:
                                    `Move \`${callee.property.name}\` into a \`*_queries.ts\` file.`,
                            });
                        }
                    },

                    ImportDeclaration(node) {
                        const values = node.specifiers.filter((specifier) =>
                            specifier.type !== "ImportSpecifier" || specifier.importKind !== "type"
                        );

                        if (
                            node.source.value === "kysely" && node.importKind !== "type" &&
                            values.length > 0
                        ) {
                            context.report({
                                node,
                                message:
                                    "Import only types from `kysely` here, and build queries in a `*_queries.ts` file.",
                            });
                        }
                    },
                };
            },
        },

        // A module writes only to the tables it owns, as `app/db/owners.ts` lists them. Kysely's
        // types already reject a table name that isn't a literal in `Database`.
        "own-tables": {
            create(context) {
                const module = moduleOf(context.filename);

                if (
                    module === undefined || exemptFile.test(context.filename.replaceAll("\\", "/"))
                ) {
                    return {};
                }

                return {
                    CallExpression(node) {
                        const callee = node.callee;
                        const [table] = node.arguments;

                        if (
                            callee.type !== "MemberExpression" ||
                            callee.property.type !== "Identifier" ||
                            !writers.has(callee.property.name) ||
                            table?.type !== "Literal" || typeof table.value !== "string"
                        ) return;

                        const name = table.value.trim().split(/\s+as\s+/i)[0];
                        const owner = Object.hasOwn(tableOwners, name)
                            ? tableOwners[name as keyof typeof tableOwners]
                            : module;

                        if (owner !== module) {
                            context.report({
                                node,
                                message:
                                    `\`${module}\` doesn't own \`${name}\`; call a function from \`${owner}\` instead.`,
                            });
                        }
                    },
                };
            },
        },

        // `app/db/`, `app/http/` and `app/jobs/` are shared layers every module builds on, so they
        // mustn't depend on the modules.
        "no-feature-imports": {
            create(context) {
                const from = repoPath(context.filename);

                if (
                    !sharedLayerFile.test(from) ||
                    /\.test\.tsx?$|(^|\/)testing(\.ts$|\/)/.test(from)
                ) {
                    return {};
                }

                const check = (node: Deno.lint.Node, source: Deno.lint.Node | null) => {
                    const specifier = source?.type === "Literal" ? source.value : undefined;

                    if (typeof specifier !== "string" || !/^\.\.?\//.test(specifier)) return;

                    const target = new URL(specifier, `file:///${from}`).pathname.slice(1);

                    // Data such as `deno.json` isn't a module.
                    if (target.endsWith(".json") || sharedLayerTarget.test(target)) return;
                    if (target === "app/tables.ts" && isTypeOnly(node)) return;

                    context.report({
                        node,
                        message:
                            `\`${specifier}\` is outside the infrastructure layers, which don't import feature modules. Wire it at the app root and pass it in through \`AppServices\` or the root files.`,
                    });
                };

                return {
                    ImportDeclaration: (node) => check(node, node.source),
                    ExportNamedDeclaration: (node) => check(node, node.source),
                    ExportAllDeclaration: (node) => check(node, node.source),
                    ImportExpression: (node) => check(node, node.source),
                };
            },
        },

        // Arrow functions only, so there's one way to write a function. Methods and generators are
        // left alone, since they have no arrow form.
        "prefer-arrow-functions": {
            create(context) {
                const message = "Use an arrow function instead of `function`.";

                return {
                    FunctionDeclaration(node) {
                        if (!node.generator) context.report({ node, message });
                    },

                    FunctionExpression(node) {
                        const parent = node.parent;
                        const isMethod = parent.type === "MethodDefinition" ||
                            (parent.type === "Property" &&
                                (parent.method || parent.kind !== "init"));

                        if (!node.generator && !isMethod) {
                            context.report({ node, message });
                        }
                    },
                };
            },
        },

        // One way to declare an object type. Enums emit runtime code, and a union of string
        // literals does the same job without any.
        "prefer-type-aliases": {
            create(context) {
                return {
                    TSInterfaceDeclaration(node) {
                        context.report({
                            node,
                            message: "Use a `type` alias instead of `interface`.",
                        });
                    },

                    TSEnumDeclaration(node) {
                        context.report({
                            node,
                            message: "Use a union of string literals instead of `enum`.",
                        });
                    },
                };
            },
        },
    },
};

export default plugin;
