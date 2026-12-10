import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { importRunes } from "../../testing/runes.ts";
import { HOLD_MS, SETTLE_MS } from "./media-drag-geometry.ts";
import { grab, putBack, rigOf } from "./media-drag-testing.ts";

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

Deno.test("Escape during a drag puts the tile back where it was, and stops the key", async () => {
    using r = rig();

    grab(r);
    r.move(160, 80);
    await r.flush();

    assertEquals(r.ids, ["b", "a", "c"]);

    assertEquals(r.key("Escape"), { prevented: true, stopped: true });
    await r.flush();

    assertEquals(r.moves.at(-1), ["a", 0]);
    assertEquals(r.ids, ["a", "b", "c"]);
    assertEquals(r.drag.id, "a");

    await putBack(r);

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, "a");
    assertEquals([r.drag.x, r.drag.y], [0, 0]);
    assertEquals(r.captured.size, 0);
    assertEquals(r.drops, []);
});

Deno.test("Escape puts the tile back among the tiles that are left", async () => {
    using r = rig();

    grab(r);
    r.move(160, 80);
    await r.flush();
    r.remove("c");
    r.key("Escape");
    await putBack(r);

    assertEquals(r.ids, ["a", "b"]);
    assertEquals(r.moves.at(-1), ["a", 0]);
});

Deno.test("Escape counts a tile removed from before the dragged one", async () => {
    using r = rig();

    r.down("b", { x: 150 });
    r.move(160, 50);
    r.remove("a");
    r.key("Escape");
    await putBack(r);

    assertEquals(r.moves.at(-1), ["b", 0]);
    assertEquals(r.ids, ["b", "c"]);
});

Deno.test("a tile being put back is drawn in its place before it lands", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await r.flush();
    await r.frame();

    assertEquals(r.drag.id, "a");
    assertEquals(r.drag.settling, null);

    await r.frame();

    assertEquals(r.drag.settling, "a");
});

Deno.test("the click after Escape is swallowed until the pointer goes up, and for the rest of that task", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await putBack(r);
    r.time.tick(SETTLE_MS * 10);

    assertEquals(r.click(), true);

    r.up();

    assertEquals(r.click(), true);

    r.time.tick(0);

    assertEquals(r.click(), false);
});

Deno.test("a second finger doesn't end the swallowing of the first one's click", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await putBack(r);
    r.down("b", { pointerId: 2, primary: false, type: "touch" });
    r.up(2);
    r.time.tick(0);

    assertEquals(r.click(), true);
});

Deno.test("Escape when nothing is being dragged does nothing", () => {
    using r = rig();

    assertEquals(r.key("Escape"), { prevented: false, stopped: false });

    r.down("a");

    assertEquals(r.key("Escape"), { prevented: false, stopped: false });
    assertEquals(r.click(), false);
    assertEquals(r.moves, []);
});

Deno.test("other keys during a drag do nothing", () => {
    using r = rig();

    grab(r);

    assertEquals(r.key("Enter"), { prevented: false, stopped: false });
    assertEquals(r.drag.id, "a");
});

Deno.test("moves, a release and a second Escape while the tile is put back change nothing", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await r.flush();

    const place = [r.drag.x, r.drag.y];
    const moves = r.moves.length;
    r.move(250, 150);
    r.up();
    await r.flush();

    assertEquals(r.key("Escape"), { prevented: false, stopped: false });
    assertEquals(r.drag.id, "a");
    assertEquals([r.drag.x, r.drag.y], place);
    assertEquals(r.moves.length, moves);
    assertEquals(r.drops, []);

    await putBack(r);

    assertEquals(r.drag.id, null);
    assertEquals(r.drops, []);
});

Deno.test("pointercancel during a drag puts the tile back, and no click is swallowed", async () => {
    using r = rig();

    grab(r);
    r.move(160, 80);
    await r.flush();
    r.cancel();
    await putBack(r);

    assertEquals(r.ids, ["a", "b", "c"]);
    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, "a");
    assertEquals(r.captured.size, 0);
    assertEquals(r.drops, []);
    assertEquals(r.click(), false);
});

Deno.test("pointercancel during a press just ends the press", () => {
    using r = rig();

    r.down("a");
    r.cancel();
    r.move(100, 50);

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, null);
    assertEquals(r.click(), false);

    r.down("a", { type: "touch" });
    r.cancel();
    r.time.tick(HOLD_MS);

    assertEquals(r.drag.id, null);
    assertEquals(r.time.next(), false);
});

Deno.test("the dragged tile being removed lets it land at the next move", async () => {
    using r = rig();

    grab(r);
    r.remove("a");
    r.move(70, 50);
    await r.flush();

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, "a");
    assertEquals([r.drag.x, r.drag.y], [0, 0]);
    assertEquals(r.captured.size, 0);
    assertEquals(r.drops, []);

    r.up();

    assertEquals(r.drops, []);
    assertEquals(r.click(), false);
});

Deno.test("Escape after the dragged tile was removed lands it where it is", async () => {
    using r = rig();

    grab(r);
    r.remove("a");

    assertEquals(r.key("Escape").prevented, true);
    await r.flush();

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, "a");
    assertEquals(r.moves, []);
    assertEquals(r.captured.size, 0);
    assertEquals(r.drops, []);
    assertEquals(r.click(), true);

    r.up();
    r.time.tick(0);

    assertEquals(r.click(), false);
});

Deno.test("detaching during a drag resets everything, and the list can be attached again", async () => {
    using r = rig();

    grab(r);
    r.move(160, 80);
    await r.flush();
    r.detach();

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, null);
    assertEquals([r.drag.x, r.drag.y], [0, 0]);
    assertEquals(r.captured.size, 0);
    assertEquals(r.time.next(), false);

    r.move(70, 50);
    r.up();

    assertEquals(r.drops, []);
    assertEquals(r.drag.id, null);

    r.attach();
    r.down("a", { x: 150 });
    r.move(160, 50);

    assertEquals(r.drag.id, "a");

    r.up();

    assertEquals(r.drops, ["a"]);
});

Deno.test("detaching during a drop leaves no settle timer", () => {
    using r = rig();

    grab(r);
    r.up();
    r.detach();

    assertEquals(r.drag.settling, null);
    assertEquals(r.time.next(), false);
});

Deno.test("detaching while the tile is put back resets everything and leaves nothing to land", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await r.flush();
    r.detach();

    assertEquals(r.drag.id, null);
    assertEquals(r.captured.size, 0);

    await r.frame();
    await r.frame();

    assertEquals(r.drag.id, null);
    assertEquals(r.drag.settling, null);
    assertEquals(r.time.next(), false);
});

Deno.test("a drag begun after a re-attach isn't landed by the put back it interrupted", async () => {
    using r = rig();

    grab(r);
    r.key("Escape");
    await r.flush();
    r.detach();
    r.attach();
    grab(r);
    await r.frame();
    await r.frame();

    assertEquals(r.drag.id, "a");
    assertEquals(r.drag.settling, null);
    assertEquals(r.captured.size, 1);

    r.up();

    assertEquals(r.drops, ["a"]);
});
