import { assertEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { importRunes } from "../testing/runes.ts";
import { Store } from "./store.ts";

const { StoreState } = await importRunes<typeof import("./state.svelte.ts")>(
    import.meta.resolve("./state.svelte.ts"),
);
const { observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

Deno.test("an effect that reads whether a feed is cached reruns after a refresh", async () => {
    const store = new Store();
    const state = new StoreState(store).feed("home", () => Promise.resolve([]));
    store.existingFeed("home")?.seed(["1"]);
    const { seen, stop } = observe(() => state.cached);
    await settle();

    await state.refresh();
    await settle();
    stop();

    assertEquals(seen, [true, false]);
});
