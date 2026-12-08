import { assertEquals } from "@std/assert";
import {
    clampExtra,
    dragExtra,
    heightKey,
    keyExtra,
    keyStep,
    keyStepLarge,
    maxExtra,
    maxExtraFor,
    parseExtra,
    readExtra,
    writeExtra,
} from "./composer-height.ts";

const memory = (initial?: string) => {
    const items = new Map<string, string>(initial === undefined ? [] : [[heightKey, initial]]);

    return {
        items,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
    };
};

const refusing = {
    getItem: (): string | null => {
        throw new DOMException("denied", "SecurityError");
    },
    setItem: (): void => {
        throw new DOMException("full", "QuotaExceededError");
    },
    removeItem: (): void => {
        throw new DOMException("denied", "SecurityError");
    },
};

Deno.test("a height stays between the default and the most", () => {
    assertEquals(clampExtra(-5), 0);
    assertEquals(clampExtra(40.6), 41);
    assertEquals(clampExtra(maxExtra + 1), maxExtra);
    assertEquals(clampExtra(5000), 1200);
});

Deno.test("a height is kept within a smaller most when one is given", () => {
    assertEquals(clampExtra(500, 404), 404);
    assertEquals(clampExtra(300, 404), 300);
    assertEquals(clampExtra(10, 0), 0);
});

Deno.test("a height that isn't a number is the default", () => {
    assertEquals(clampExtra(Number.NaN), 0);
    assertEquals(clampExtra(Number.POSITIVE_INFINITY), 0);
});

Deno.test("a stored number is read, rounded and kept in range", () => {
    assertEquals(parseExtra("64"), 64);
    assertEquals(parseExtra(" 12.4 "), 12);
    assertEquals(parseExtra("99999"), maxExtra);
});

Deno.test("a stored value that isn't a non-negative number is ignored", () => {
    for (const raw of [null, "", "  ", "-4", "abc", "12px", "0x10", "1e3", "NaN", "Infinity"]) {
        assertEquals(parseExtra(raw), 0, String(raw));
    }
});

Deno.test("down grows and up shrinks by a step, and shift by a larger one", () => {
    assertEquals(keyExtra(100, "ArrowDown", false), 132);
    assertEquals(keyExtra(100, "ArrowUp", false), 100 - keyStep);
    assertEquals(keyExtra(100, "ArrowDown", true), 100 + keyStepLarge);
    assertEquals(keyExtra(100, "ArrowUp", true), 4);
});

Deno.test("a key can't shrink below the default or grow past the most", () => {
    assertEquals(keyExtra(10, "ArrowUp", false), 0);
    assertEquals(keyExtra(maxExtra - 1, "ArrowDown", true), maxExtra);
});

Deno.test("a key can't grow past the most the window allows", () => {
    assertEquals(keyExtra(380, "ArrowDown", false, 404), 404);
    assertEquals(keyExtra(0, "End", false, 404), 404);
    assertEquals(keyExtra(404, "ArrowUp", false, 404), 372);
});

Deno.test("home is the default, end is the most, other keys don't resize", () => {
    assertEquals(keyExtra(200, "Home", false), 0);
    assertEquals(keyExtra(0, "End", false), maxExtra);
    assertEquals(keyExtra(200, "ArrowLeft", false), undefined);
    assertEquals(keyExtra(200, "Enter", false), undefined);
});

Deno.test("a drag follows the pointer's travel from where it began", () => {
    assertEquals(dragExtra(50, 300, 340), 90);
    assertEquals(dragExtra(50, 300, 280), 30);
});

Deno.test("a drag can't pass the default or the most", () => {
    assertEquals(dragExtra(50, 300, 100), 0);
    assertEquals(dragExtra(50, 300, 5000), maxExtra);
});

Deno.test("a drag can't pass the most the window allows", () => {
    assertEquals(dragExtra(300, 100, 900, 404), 404);
    assertEquals(dragExtra(300, 100, 150, 404), 350);
});

Deno.test("a window gives the room left once the dialog's margins and body minimum are kept", () => {
    assertEquals(maxExtraFor(900, 16), 404);
    assertEquals(maxExtraFor(1000, 20), 380);
});

Deno.test("a tall window gives no more than the fixed most", () => {
    assertEquals(maxExtraFor(5000, 16), maxExtra);
});

Deno.test("a window too short to grow in gives nothing", () => {
    assertEquals(maxExtraFor(496, 16), 0);
    assertEquals(maxExtraFor(300, 16), 0);
});

Deno.test("the remembered height is written and read back", () => {
    const storage = memory();

    writeExtra(96, storage);

    assertEquals(storage.items.get(heightKey), "96");
    assertEquals(readExtra(storage), 96);
});

Deno.test("the default is remembered by forgetting", () => {
    const storage = memory("96");

    writeExtra(0, storage);

    assertEquals(storage.items.has(heightKey), false);
    assertEquals(readExtra(storage), 0);
});

Deno.test("a storage that refuses, or holds junk, costs only the memory", () => {
    assertEquals(readExtra(refusing), 0);
    writeExtra(96, refusing);
    writeExtra(0, refusing);
    assertEquals(readExtra(memory("junk")), 0);
});
