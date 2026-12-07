import { assertEquals } from "@std/assert";
import { type Box, dragged, offsetWithin, targetIndex } from "./reorder.ts";

/** Three tiles of 100 by 100 in a row, 10 apart, then one below the first. */
const boxes: Box[] = [
    { left: 0, top: 0, width: 100, height: 100 },
    { left: 110, top: 0, width: 100, height: 100 },
    { left: 220, top: 0, width: 100, height: 100 },
    { left: 0, top: 110, width: 100, height: 100 },
];

Deno.test("a point inside a tile is that tile's index", () => {
    assertEquals(targetIndex({ x: 150, y: 50 }, boxes), 1);
    assertEquals(targetIndex({ x: 10, y: 150 }, boxes), 3);
});

Deno.test("a point in a gap or outside the grid is the nearest tile's index", () => {
    assertEquals(targetIndex({ x: 105, y: 50 }, boxes), 0);
    assertEquals(targetIndex({ x: 109, y: 50 }, boxes), 1);
    assertEquals(targetIndex({ x: 900, y: -40 }, boxes), 2);
    assertEquals(targetIndex({ x: 300, y: 400 }, boxes), 3);
});

Deno.test("a tile's far edges are outside it, so a point on one belongs to its neighbour", () => {
    assertEquals(targetIndex({ x: 110, y: 0 }, boxes), 1);
});

Deno.test("there is no index without tiles", () => {
    assertEquals(targetIndex({ x: 0, y: 0 }, []), -1);
});

Deno.test("a move counts as a drag from the threshold on, in any direction", () => {
    assertEquals(dragged({ x: 0, y: 0 }, { x: 5, y: 0 }, 6), false);
    assertEquals(dragged({ x: 0, y: 0 }, { x: 0, y: -6 }, 6), true);
    assertEquals(dragged({ x: 0, y: 0 }, { x: 4, y: 4 }, 6), false);
    assertEquals(dragged({ x: 0, y: 0 }, { x: 5, y: 5 }, 6), true);
});

Deno.test("a tile follows the pointer by the point it was grabbed at", () => {
    const area = { width: 400, height: 300 };
    const tile = { left: 110, top: 0, width: 100, height: 100 };

    assertEquals(offsetWithin({ x: 200, y: 80 }, { x: 40, y: 30 }, tile, area), { x: 50, y: 50 });
});

Deno.test("a tile dragged past the area's edges stops at them", () => {
    const area = { width: 400, height: 300 };
    const tile = { left: 110, top: 0, width: 100, height: 100 };

    assertEquals(offsetWithin({ x: 900, y: 900 }, { x: 40, y: 30 }, tile, area), {
        x: 190,
        y: 200,
    });
    assertEquals(offsetWithin({ x: -50, y: -50 }, { x: 40, y: 30 }, tile, area), { x: -110, y: 0 });
});

Deno.test("a tile bigger than the area stays at its start", () => {
    const tile = { left: 20, top: 10, width: 100, height: 100 };

    assertEquals(
        offsetWithin({ x: 300, y: 300 }, { x: 0, y: 0 }, tile, { width: 80, height: 80 }),
        {
            x: -20,
            y: -10,
        },
    );
});

Deno.test("a point on a tile's near edges is inside it, even when a neighbour's centre is nearer", () => {
    const left: Box[] = [
        { left: 20, top: 0, width: 80, height: 100 },
        { left: 100, top: 0, width: 300, height: 100 },
    ];
    const top: Box[] = [
        { left: 0, top: 20, width: 100, height: 80 },
        { left: 0, top: 100, width: 100, height: 300 },
    ];

    assertEquals(targetIndex({ x: 100, y: 50 }, left), 1);
    assertEquals(targetIndex({ x: 50, y: 100 }, top), 1);
});

Deno.test("a point on the far edge of a tile that touches the next one is in the next", () => {
    const row: Box[] = [
        { left: 0, top: 0, width: 100, height: 100 },
        { left: 100, top: 0, width: 300, height: 100 },
    ];
    const column: Box[] = [
        { left: 0, top: 0, width: 100, height: 100 },
        { left: 0, top: 100, width: 100, height: 300 },
    ];

    assertEquals(targetIndex({ x: 100, y: 50 }, row), 1);
    assertEquals(targetIndex({ x: 50, y: 100 }, column), 1);
});

Deno.test("a point inside a big tile is that tile, though a small one's centre is nearer", () => {
    const big: Box[] = [
        { left: 0, top: 0, width: 400, height: 100 },
        { left: 400, top: 0, width: 20, height: 100 },
    ];

    assertEquals(targetIndex({ x: 390, y: 50 }, big), 0);
});

Deno.test("the nearest tile outside them all is the one with the nearest centre", () => {
    const tall: Box[] = [
        { left: 0, top: 0, width: 100, height: 200 },
        { left: 110, top: 0, width: 100, height: 50 },
    ];
    const wide: Box[] = [
        { left: 0, top: 0, width: 200, height: 100 },
        { left: 210, top: 0, width: 100, height: 100 },
    ];

    assertEquals(targetIndex({ x: 105, y: 110 }, tall), 0);
    assertEquals(targetIndex({ x: 105, y: 30 }, tall), 1);
    assertEquals(targetIndex({ x: 205, y: 50 }, wide), 1);
    assertEquals(targetIndex({ x: 150, y: 150 }, wide), 0);
});
