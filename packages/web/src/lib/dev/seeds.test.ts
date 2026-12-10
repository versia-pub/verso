import { assertEquals } from "@std/assert";
import { runEverything, type Seed, type SeedGroup, seedGroups, type Stage } from "./seeds.ts";

const stage = {} as Stage;

const seed = (id: string, run: Seed["run"] = () => Promise.resolve()): Seed => ({
    id,
    label: id,
    run,
});

Deno.test("running everything goes through the seeds in order, past one that fails", async () => {
    const ran: string[] = [];
    const boom = new Error("boom");
    const groups: SeedGroup[] = [
        { id: "a", label: "A", seeds: [seed("one", () => (ran.push("one"), Promise.resolve()))] },
        {
            id: "b",
            label: "B",
            seeds: [
                seed("two", () => (ran.push("two"), Promise.reject(boom))),
                seed("three", () => (ran.push("three"), Promise.resolve())),
            ],
        },
    ];
    const started: string[] = [];

    const failures = await runEverything(stage, (started_) => started.push(started_.id), groups);

    assertEquals(ran, ["one", "two", "three"]);
    assertEquals(started, ["one", "two", "three"]);
    assertEquals(failures.map((failure) => [failure.seed.id, failure.error]), [["two", boom]]);
});

Deno.test("every seed has its own id and a short label", () => {
    const seeds = seedGroups.flatMap((group) => group.seeds);

    assertEquals(new Set(seeds.map((s) => s.id)).size, seeds.length);
    for (const { label } of seeds) assertEquals(label.length > 0 && label.length <= 20, true);
});
