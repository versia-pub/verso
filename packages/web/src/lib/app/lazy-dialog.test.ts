import { assertEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { lazyDialog } = await importRunes<typeof import("./lazy-dialog.svelte.ts")>(
    import.meta.resolve("./lazy-dialog.svelte.ts"),
);
const { Cell, inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

/** A dialog that is asked for, whose imports wait to be settled. `log` has its toasts and closes. */
const setup = async () => {
    const asked = new Cell(true);
    const imports: PromiseWithResolvers<{ default: string }>[] = [];
    const log: string[] = [];
    const retries: (() => void)[] = [];

    const dispose = inRoot(() => {
        lazyDialog({
            asked: () => asked.value === true,
            load: () => {
                const pending = Promise.withResolvers<{ default: string }>();
                imports.push(pending);

                return pending.promise;
            },
            failure: "Couldn't open it",
            close: () => log.push("close"),
            again: () => () => log.push("again"),
            toasts: {
                show: (text, _, action) => {
                    if (action !== undefined) retries.push(action.run);

                    return log.push(text);
                },
            },
        });
    });
    await settle();

    return { asked, imports, log, retries, [Symbol.dispose]: dispose };
};

Deno.test("a dialog that fails to load says so and closes", async () => {
    using dialog = await setup();

    dialog.imports[0]?.reject(new Error("offline"));
    await settle();

    assertEquals(dialog.log, ["Couldn't open it.", "close"]);
});

Deno.test("a Retry loads the code again, and asks for the dialog once it has", async () => {
    using dialog = await setup();
    dialog.imports[0]?.reject(new Error("offline"));
    await settle();

    dialog.retries[0]?.();
    dialog.imports[1]?.reject(new Error("offline"));
    await settle();
    dialog.retries[1]?.();
    dialog.imports[2]?.resolve({ default: "dialog" });
    await settle();

    assertEquals(dialog.log, ["Couldn't open it.", "close", "Couldn't open it.", "again"]);
});

// The media viewer closes by going back in the history, so a second close leaves the page.
Deno.test("a dialog closed while it loads isn't closed again when that fails", async () => {
    using dialog = await setup();

    dialog.asked.value = false;
    await settle();
    dialog.imports[0]?.reject(new Error("offline"));
    await settle();

    assertEquals(dialog.log, []);
});
