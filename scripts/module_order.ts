/**
 * The order of the modules in `app/`, bottom first. A module may import only the modules before
 * it. `deno task import-cycles` checks this.
 */
export const order = [
    "kernel",
    "config",
    "db",
    "jobs",
    "adapters",
    "http",
    "media",
    "emojis",
    "tags",
    "markers",
    "federation",
    "accounts",
    "graph",
    "push",
    "previews",
    "auth",
    "instances",
    "polls",
    "suggestions",
    "filters",
    "lists",
    "schedules",
    "notes",
    "interactions",
    "reports",
    "search",
    "moderation",
    "announcements",
    "trends",
    "notifications",
    "admin",
    "web",
    "conversations",
    "streaming",
    "root",
];

/** Known imports of a later module, to remove over time. A new one needs a good reason. */
export const allowedBackEdges = new Set([
    "accounts -> instances",
    "accounts -> graph",
    "media -> notes",
    "media -> instances",
    "federation -> accounts",
    "federation -> instances",
    "federation -> graph",
    "federation -> notes",
    "instances -> notes",
    "graph -> lists",
    "tags -> search",
    "tags -> accounts",
    "previews -> notes",
    "notes -> interactions",
    "push -> notifications",
    "notifications -> conversations",
    "filters -> notes",
    "schedules -> notes",
    "polls -> notes",
    "kernel -> config",
    "admin -> root",
]);

export type OrderProblems = {
    /** Each disallowed "from -> to" pair, with the file imports that cause it. */
    backEdges: Map<string, string[]>;
    /** Allowed pairs that no longer happen. */
    stale: string[];
    /** Modules in imports that aren't in the order. */
    unknown: string[];
};

/** The module a path belongs to, `root` for files directly in `app/`, or undefined outside it. */
const moduleOf = (path: string): string | undefined => {
    if (!path.startsWith("app/")) return undefined;

    const [first, ...rest] = path.slice("app/".length).split("/");
    return rest.length === 0 ? "root" : first;
};

const isTestFile = (path: string) =>
    path.endsWith(".test.ts") || path.startsWith("app/testing/") || path.endsWith("/testing.ts");

/** Root files of types only, which list every module's tables and events for the kernel. */
const rootTypes = new Set(["app/tables.ts", "app/events.ts"]);

/** Finds the imports that break the module order, comparing them with the allowed ones. */
export const moduleOrderProblems = (
    graph: Map<string, Set<string>>,
    order: string[],
    allowed: Set<string>,
): OrderProblems => {
    const backEdges = new Map<string, string[]>();
    const unknown = new Set<string>();

    for (const [file, imports] of graph) {
        const from = moduleOf(file);
        if (from === undefined || isTestFile(file)) continue;

        for (const imported of imports) {
            const to = moduleOf(imported);
            if (to === undefined || to === from || rootTypes.has(imported)) continue;

            const known = [from, to].filter((name) => order.includes(name));
            for (const name of [from, to]) {
                if (!known.includes(name)) unknown.add(name);
            }
            if (known.length < 2 || order.indexOf(to) < order.indexOf(from)) continue;

            const key = `${from} -> ${to}`;
            backEdges.set(key, [...backEdges.get(key) ?? [], `${file} imports ${imported}`]);
        }
    }

    const stale = [...allowed].filter((key) => !backEdges.has(key));
    for (const key of allowed) backEdges.delete(key);

    return { backEdges, stale, unknown: [...unknown].toSorted() };
};

/** The root files are named `app/*.ts` in prose, and other modules `app/<name>`. */
const label = (name: string) => name === "root" ? "the root files (app/*.ts)" : `app/${name}`;

/** The report for the problems, or an empty string when there are none. */
export const formatOrderProblems = ({ backEdges, stale, unknown }: OrderProblems): string => {
    const sections: string[] = [];

    if (backEdges.size > 0) {
        const edges = [...backEdges].map(([key, files]) => {
            const [from, to] = key.split(" -> ");

            return `Module order: ${label(from)} imports ${
                label(to)
            }, which comes after it in \`order\` in scripts/module_order.ts.\n${
                files.map((file) => `  ${file}`).join("\n")
            }`;
        });
        const [example] = backEdges.keys();

        sections.push(
            `${edges.join("\n\n")}\n\n` +
                "A module may import only the modules before it in `order`, so features build on " +
                "each other in one direction. To fix it, move the code both need into the lower " +
                "module, or have the caller pass it in (the root files in app/ wire modules " +
                "together). If the order itself is wrong, move the module in `order`. If neither " +
                `works, add "${example}" to \`allowedBackEdges\` and say why in the pull request.`,
        );
    }

    if (stale.length > 0) {
        sections.push(
            "These entries in `allowedBackEdges` in scripts/module_order.ts no longer happen. " +
                "Remove them so the list only shrinks:\n" + stale.map((key) =>
                    `  ${key}`
                ).join("\n"),
        );
    }

    if (unknown.length > 0) {
        sections.push(
            "These modules aren't in `order` in scripts/module_order.ts. Add each one after the " +
                "modules it imports and before the modules that import it:\n" +
                unknown.map((name) => `  app/${name}`).join("\n"),
        );
    }

    return sections.join("\n\n");
};
