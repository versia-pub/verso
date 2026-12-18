/** Verso's own lint rules, for conventions `deno lint` has no built-in rule for. */

import { tableOwners } from "../app/db/owners.ts";

const builders = new Set(["selectFrom", "insertInto", "updateTable", "deleteFrom"]);

const writers = new Set(["insertInto", "updateTable", "deleteFrom"]);

/** Tests, the database layer and test helpers. */
const exemptFile = /\.test\.ts$|(^|\/)app\/db\/|(^|\/)testing(\.ts$|\/)/;

const repoRoot = new URL("../", import.meta.url).pathname;

/** The module an `app/<module>/` file is in, or `undefined` for a file elsewhere. */
const moduleOf = (filename: string): string | undefined => {
    const path = filename.replaceAll("\\", "/");
    const relative = path.startsWith(repoRoot) ? path.slice(repoRoot.length) : path;

    return /^app\/([^/]+)\//.exec(relative)?.[1];
};

/** Files that may build queries: query modules, and the exempt files. */
const mayQuery = (filename: string) =>
    /_queries\.ts$/.test(filename) || exemptFile.test(filename.replaceAll("\\", "/"));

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
