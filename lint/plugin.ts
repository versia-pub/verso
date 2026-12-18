/** Verso's own lint rules, for conventions `deno lint` has no built-in rule for. */

const builders = new Set(["selectFrom", "insertInto", "updateTable", "deleteFrom"]);

/** Files that may build queries: query modules, the database layer and test helpers. */
const mayQuery = (filename: string) =>
    /(_queries|\.test)\.ts$|(^|\/)app\/db\/|(^|\/)testing(\.ts$|\/)/.test(
        filename.replaceAll("\\", "/"),
    );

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
