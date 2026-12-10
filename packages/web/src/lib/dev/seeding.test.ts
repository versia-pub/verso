import { assertEquals } from "@std/assert";
import type { Seed, SeedGroup, Stage } from "./seeds.ts";
import { importRunes } from "../testing/runes.ts";

const { Seeding } = await importRunes<typeof import("./seeding.svelte.ts")>(
    import.meta.resolve("./seeding.svelte.ts"),
);

const stage = {} as unknown as Stage;

const seed = (id: string, run: Seed["run"] = () => Promise.resolve()): Seed => ({
    id,
    label: id,
    run,
});

const group = (label: string, ...seeds: Seed[]): SeedGroup => ({ id: label, label, seeds });

const gate = () => {
    const { promise: opened, resolve: open } = Promise.withResolvers<void>();

    return { opened, open };
};

Deno.test("a run of several seeds names the one that runs, with its group and how far it is", async () => {
    const seeding = new Seeding();
    const first = gate();
    const second = gate();

    const done = seeding.run([
        group("Posts", seed("a", () => first.opened)),
        group("Notifications", seed("b", () => second.opened)),
    ], stage);
    assertEquals(seeding.running, true);
    assertEquals(seeding.status, "Seeding Posts: a (1 of 2)…");

    first.open();
    await new Promise((resolve) => setTimeout(resolve));
    assertEquals(seeding.status, "Seeding Notifications: b (2 of 2)…");

    second.open();
    await done;
    assertEquals(seeding.running, false);
    assertEquals(seeding.status, "Seeded everything.");
});

Deno.test("a run of one seed shows no count", async () => {
    const seeding = new Seeding();
    const wait = gate();

    const done = seeding.run([group("Posts", seed("a", () => wait.opened))], stage);
    assertEquals(seeding.status, "Seeding Posts: a…");

    wait.open();
    await done;
    assertEquals(seeding.status, "Seeded Posts: a.");
});

Deno.test("a second run is ignored while one runs", async () => {
    const seeding = new Seeding();
    const wait = gate();
    let second = 0;

    const done = seeding.run([group("Posts", seed("a", () => wait.opened))], stage);
    await seeding.run([group("Posts", seed("b", () => (second++, Promise.resolve())))], stage);
    wait.open();
    await done;

    assertEquals(second, 0);
    assertEquals(seeding.status, "Seeded Posts: a.");
});

Deno.test("failures are listed with their group and message, whatever was thrown, until the next run", async () => {
    const seeding = new Seeding();
    const boosts = (id: string, thrown: unknown): Seed => ({
        ...seed(id, () => Promise.reject(thrown)),
        label: "Boosts",
    });

    await seeding.run([
        group("Posts", boosts("boosts", new Error("Too long\nand on two lines")), seed("c")),
        group("Notifications", boosts("boosted", "plain text")),
    ], stage);
    assertEquals(seeding.failures, [
        { id: "boosts", label: "Posts: Boosts", message: "Too long\nand on two lines" },
        { id: "boosted", label: "Notifications: Boosts", message: "plain text" },
    ]);
    assertEquals(seeding.status, "Seeded everything, 2 failed.");

    const wait = gate();
    const done = seeding.run([group("Posts", seed("c", () => wait.opened))], stage);
    assertEquals(seeding.failures, []);

    wait.open();
    await done;
});
