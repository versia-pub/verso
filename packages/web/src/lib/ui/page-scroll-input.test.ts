import { assert, assertEquals } from "@std/assert";
import "../testing/media.ts";
import { importRunes } from "../testing/runes.ts";

const { keyTop, wheelDistance } = await importRunes<typeof import("./page-scroll-input.ts")>(
    import.meta.resolve("./page-scroll-input.ts"),
);

const box = { scrollTop: 1000, clientHeight: 800, scrollHeight: 5000 };

Deno.test("a wheel counting in lines or pages moves further than its number says", () => {
    const [pixels, lines, pages] = [0, 1, 2].map((deltaMode) =>
        wheelDistance({ deltaY: 3, deltaMode }, 800)
    );

    assertEquals([pixels, pages], [3, 2400]);
    assert(lines > 3 && lines < 2400);
});

Deno.test("arrows move a little, and paging keeps some of what was in view", () => {
    const moved = (key: string): number => (keyTop(key, false, box) ?? 0) - box.scrollTop;

    assert(moved("ArrowDown") > 0 && moved("ArrowDown") < moved("PageDown"));
    assert(moved("PageDown") < box.clientHeight);
    assertEquals(moved("ArrowUp"), -moved("ArrowDown"));
    assertEquals(moved("PageUp"), -moved("PageDown"));
    assertEquals([keyTop("Home", false, box), keyTop("End", false, box)], [0, 5000]);
});

Deno.test("Space pages on, and back with Shift, which leaves the other keys to select", () => {
    assertEquals(keyTop(" ", false, box), keyTop("PageDown", false, box));
    assertEquals(keyTop(" ", true, box), keyTop("PageUp", false, box));
    assertEquals(keyTop("ArrowDown", true, box), undefined);
    assertEquals(keyTop("Home", true, box), undefined);
});
Deno.test("another key doesn't scroll", () => {
    assertEquals(keyTop("a", false, box), undefined);
});
