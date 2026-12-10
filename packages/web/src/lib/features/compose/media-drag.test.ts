import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { importRunes } from "../../testing/runes.ts";
import { HOLD_MS, SETTLE_MS } from "./media-drag-geometry.ts";
import { type Down, grab, type Rig, rigOf } from "./media-drag-testing.ts";

const { TileDrag } = await importRunes<typeof import("./media-drag.svelte.ts")>(
    import.meta.resolve("./media-drag.svelte.ts"),
);

/** A rig with the clock under the test's control, which `using` puts back. */
const rig = (ids?: string[]) => {
    const time = new FakeTime();
    const r = rigOf(TileDrag, ids);

    return {
        ...r,
        time,
        [Symbol.dispose]: (): void => {
            r[Symbol.dispose]();
            time[Symbol.dispose]();
        },
    };
};

Deno.test("a press that moves less than the threshold isn't a drag, and its click passes", () => {
    using r = rig();

    r.down("a");
    r.move(53, 50);

    assertEquals(r.drag.id, null);
    assertEquals(r.captured.size, 0);

    r.up();

    assertEquals(r.drops, []);
    assertEquals(r.click(), false);
});

Deno.test("a mouse press that moves past the threshold drags the tile, which follows the pointer", () => {
    using r = rig();

    grab(r);

    assertEquals(r.drag.id, "a");
    assertEquals([...r.captured], [1]);
    assertEquals([r.drag.x, r.drag.y], [10, 0]);

    r.move(80, 90);

    assertEquals([r.drag.x, r.drag.y], [30, 40]);
});

Deno.test("the dragged tile stays inside the list", () => {
    using r = rig();

    grab(r);
    r.move(-500, 900);

    assertEquals([r.drag.x, r.drag.y], [0, 100]);
});

Deno.test("crossing another tile moves the dragged tile there", async () => {
    using r = rig();

    grab(r);
    r.move(160, 80);
    await r.flush();

    assertEquals(r.moves, [["a", 1]]);
    assertEquals(r.ids, ["b", "a", "c"]);
    assertEquals([r.drag.x, r.drag.y], [10, 30]);

    r.move(165, 80);
    await r.flush();

    assertEquals(r.moves, [["a", 1]]);
});

Deno.test("a drop calls onDrop, then the tile settles for the settle time", () => {
    using r = rig();

    grab(r);
    r.move(80, 90);
    r.up();

    assertEquals(r.drops, ["a"]);
    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, "a");
    assertEquals([r.drag.x, r.drag.y], [0, 0]);
    assertEquals(r.captured.size, 0);

    r.time.tick(SETTLE_MS - 1);

    assertEquals(r.drag.settling, "a");

    r.time.tick(1);

    assertEquals(r.drag.settling, null);
});

Deno.test("the click that ends a drag is swallowed, and the next one passes", () => {
    using r = rig();

    grab(r);
    r.up();

    assertEquals(r.click(), true);

    r.time.tick(0);

    assertEquals(r.click(), false);
});

Deno.test("a touch press drags only after the hold, and drops on release", () => {
    using r = rig();

    r.down("a", { type: "touch" });
    r.time.tick(HOLD_MS - 1);

    assertEquals(r.drag.id, null);

    r.time.tick(1);

    assertEquals(r.drag.id, "a");
    assertEquals([...r.captured], [1]);

    r.move(70, 50);

    assertEquals(r.drag.x, 20);

    r.up();

    assertEquals(r.drops, ["a"]);
});

Deno.test("a finger that moves before the hold is over is scrolling, and the press is dropped", () => {
    using r = rig();

    r.down("a", { type: "touch" });
    r.move(60, 50);
    r.time.tick(HOLD_MS);

    assertEquals(r.drag.id, null);
    assertEquals(r.captured.size, 0);
    assertEquals(r.time.next(), false);

    r.down("a");
    r.move(60, 50);

    assertEquals(r.drag.id, "a");
});

Deno.test("the context menu is prevented while a finger is down, and not for a mouse", () => {
    using r = rig();

    assertEquals(r.contextmenu(), false);

    r.down("a", { type: "touch" });

    assertEquals(r.contextmenu(), true);

    r.up();

    assertEquals(r.contextmenu(), false);

    r.down("a");

    assertEquals(r.contextmenu(), false);
});

const refused: [string, Down, (r: Rig) => void][] = [
    ["with a secondary button", { button: 2 }, () => {}],
    ["from a pointer that isn't the primary one", { primary: false }, () => {}],
    ["on an element marked data-no-drag", { noDrag: true }, () => {}],
    ["while dragging is blocked", {}, (r) => r.block(true)],
];

for (const [name, init, prepare] of refused) {
    for (const type of ["mouse", "touch"]) {
        Deno.test(`a ${type} press ${name} doesn't start a drag`, () => {
            using r = rig();

            prepare(r);
            r.down("a", { ...init, type });
            if (type === "mouse") r.move(100, 50);
            else r.time.tick(HOLD_MS);

            assertEquals(r.drag.id, null);
            assertEquals(r.captured.size, 0);
            assertEquals(r.contextmenu(), false);
        });
    }
}

Deno.test("a hold doesn't start a drag when dragging got blocked meanwhile", () => {
    using r = rig();

    r.down("a", { type: "touch" });
    r.block(true);
    r.time.tick(HOLD_MS);

    assertEquals(r.drag.id, null);
    assertEquals(r.captured.size, 0);
    assertEquals(r.contextmenu(), false);
});

Deno.test("a second pointer's press, moves and release are ignored during a press and a drag", async () => {
    using r = rig();

    r.down("a");
    r.down("b", { pointerId: 2, x: 150 });
    r.move(60, 50);

    assertEquals(r.drag.id, "a");

    r.down("b", { pointerId: 3, x: 150 });
    r.move(250, 50, 2);
    r.up(2);
    r.cancel(2);
    await r.flush();

    assertEquals(r.drag.id, "a");
    assertEquals(r.drag.x, 10);
    assertEquals(r.moves, []);
    assertEquals(r.drops, []);

    r.move(160, 50);
    await r.flush();

    assertEquals(r.moves, [["a", 1]]);
});

Deno.test("the keys, text selection and touch scrolling are only held off during a drag", () => {
    using r = rig();

    assertEquals(r.selectstart(), false);
    assertEquals(r.touchmove(), false);

    r.down("a");

    assertEquals(r.selectstart(), false);

    r.move(60, 50);

    assertEquals(r.selectstart(), true);
    assertEquals(r.touchmove(), true);
});
