import { assertEquals } from "@std/assert";
import { SkeletonRun } from "./run.ts";

/** A run on a clock that only `at` moves. */
const setUp = () => {
    let time = 1000;
    const run = new SkeletonRun(() => time);
    const at = (ms: number) => (time = 1000 + ms);

    return { run, at };
};

Deno.test("the first skeleton begins a run", () => {
    const { run } = setUp();

    const age = run.enter();

    assertEquals(age, 0);
});

Deno.test("a skeleton just after the page opens begins a run of its own", () => {
    const run = new SkeletonRun(() => 50);

    const age = run.enter();

    assertEquals(age, 0);
});

Deno.test("a skeleton joins the run of one still mounted", () => {
    const { run, at } = setUp();
    run.enter();
    at(500);

    const age = run.enter();

    assertEquals(age, 500);
});

for (const [gap, expected] of [[50, 250], [100, 300], [101, 0]]) {
    Deno.test(`a skeleton mounted ${gap} ms after the last one left has age ${expected}`, () => {
        const { run, at } = setUp();
        run.enter();
        at(200);
        run.leave();
        at(200 + gap);

        const age = run.enter();

        assertEquals(age, expected);
    });
}

Deno.test("a run goes on while one of two skeletons stays mounted", () => {
    const { run, at } = setUp();
    run.enter();
    run.enter();
    run.leave();
    at(5000);

    const age = run.enter();

    assertEquals(age, 5000);
});

Deno.test("a run ends once every skeleton has left", () => {
    const { run, at } = setUp();
    run.enter();
    run.enter();
    run.leave();
    run.leave();
    at(500);

    const age = run.enter();

    assertEquals(age, 0);
});

Deno.test("the gap is measured from the last skeleton to leave", () => {
    const { run, at } = setUp();
    run.enter();
    run.enter();
    run.leave();
    at(300);
    run.leave();
    at(380);

    const age = run.enter();

    assertEquals(age, 380);
});
