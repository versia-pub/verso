import { assertEquals } from "@std/assert";
import { nextIndex, rove } from "./roving.ts";

Deno.test("the next key moves forward and wraps past the end", () => {
    assertEquals(nextIndex(1, 4, "ArrowRight", "horizontal"), 2);
    assertEquals(nextIndex(3, 4, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(0, 3, "ArrowDown", "vertical"), 1);
    assertEquals(nextIndex(2, 3, "ArrowDown", "vertical"), 0);
});

Deno.test("the previous key moves back and wraps past the start", () => {
    assertEquals(nextIndex(2, 4, "ArrowLeft", "horizontal"), 1);
    assertEquals(nextIndex(0, 4, "ArrowLeft", "horizontal"), 3);
    assertEquals(nextIndex(1, 3, "ArrowUp", "vertical"), 0);
    assertEquals(nextIndex(0, 3, "ArrowUp", "vertical"), 2);
});

Deno.test("a set of one stays put", () => {
    assertEquals(nextIndex(0, 1, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(0, 1, "ArrowLeft", "horizontal"), 0);
    assertEquals(nextIndex(0, 1, "ArrowDown", "vertical"), 0);
    assertEquals(nextIndex(0, 1, "ArrowUp", "vertical"), 0);
});

Deno.test("home and end go to the first and last", () => {
    assertEquals(nextIndex(2, 5, "Home", "vertical"), 0);
    assertEquals(nextIndex(2, 5, "End", "horizontal"), 4);
    assertEquals(nextIndex(1, 3, "Home", "horizontal"), 0);
    assertEquals(nextIndex(1, 3, "End", "vertical"), 2);
});

Deno.test("with focus on no item, next goes to the first and previous to the last", () => {
    assertEquals(nextIndex(-1, 3, "ArrowDown", "vertical"), 0);
    assertEquals(nextIndex(-1, 3, "ArrowUp", "vertical"), 2);
    assertEquals(nextIndex(-1, 3, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(-1, 3, "ArrowLeft", "horizontal"), 2);
    assertEquals(nextIndex(-1, 1, "ArrowLeft", "horizontal"), 0);
});

Deno.test("the other axis's arrows and other keys move nowhere", () => {
    assertEquals(nextIndex(0, 3, "ArrowRight", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowLeft", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowDown", "horizontal"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowUp", "horizontal"), undefined);
    assertEquals(nextIndex(0, 3, "a", "vertical"), undefined);
    assertEquals(nextIndex(1, 3, "Enter", "horizontal"), undefined);
});

Deno.test("an empty set moves nowhere", () => {
    assertEquals(nextIndex(0, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(-1, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(-1, 0, "Home", "vertical"), undefined);
});

/** An item that records focus calls into a shared log. */
class FakeItem {
    constructor(readonly name: string, private readonly log: string[]) {}

    focus(): void {
        this.log.push(`focus ${this.name}`);
    }
}

/** A container that holds items and dispatches the events it is given. */
class FakeContainer extends EventTarget {
    items: FakeItem[] = [];
    listeners = 0;

    querySelectorAll(): FakeItem[] {
        return this.items;
    }

    override addEventListener(type: string, listener: EventListener): void {
        this.listeners++;
        super.addEventListener(type, listener);
    }

    override removeEventListener(type: string, listener: EventListener): void {
        this.listeners--;
        super.removeEventListener(type, listener);
    }
}

/** Runs `test` with a `getComputedStyle` that reports `direction`. */
const withDirection = (direction: string, test: () => void) => () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, "getComputedStyle");
    Object.defineProperty(globalThis, "getComputedStyle", {
        value: () => ({ direction }),
        configurable: true,
    });

    try {
        test();
    } finally {
        if (real === undefined) {
            delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
        } else Object.defineProperty(globalThis, "getComputedStyle", real);
    }
};

const setupRove = (
    orientation: "horizontal" | "vertical" = "horizontal",
    onMove?: (item: HTMLElement) => void,
) => {
    const log: string[] = [];
    const container = new FakeContainer();
    container.items = [new FakeItem("a", log), new FakeItem("b", log), new FakeItem("c", log)];
    const cleanup = rove("item", orientation, onMove)(container as unknown as HTMLElement);

    return { log, container, cleanup: cleanup as () => void };
};

type Modifiers = { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };

/** A cancelable keydown event, which Deno has no `KeyboardEvent` for. */
const keyEvent = (key: string, target: unknown, modifiers: Modifiers = {}): Event => {
    const event = new Event("keydown", { cancelable: true });
    Object.defineProperties(event, {
        key: { value: key },
        target: { value: target },
        ...Object.fromEntries(Object.entries(modifiers).map(([name, value]) => [name, { value }])),
    });

    return event;
};

/** Dispatches a key press on `target` and returns the event. */
const press = (
    container: FakeContainer,
    target: unknown,
    key: string,
    modifiers: Modifiers = {},
): Event => {
    const event = keyEvent(key, target, modifiers);
    container.dispatchEvent(event);

    return event;
};

Deno.test(
    "rove focuses the next item and prevents the default",
    withDirection("ltr", () => {
        const { log, container } = setupRove();

        const event = press(container, container.items[0], "ArrowRight");

        assertEquals(log, ["focus b"]);
        assertEquals(event.defaultPrevented, true);
    }),
);

Deno.test(
    "rove wraps past the ends",
    withDirection("ltr", () => {
        const { log, container } = setupRove();

        press(container, container.items[2], "ArrowRight");
        press(container, container.items[0], "ArrowLeft");

        assertEquals(log, ["focus a", "focus c"]);
    }),
);

Deno.test(
    "rove calls onMove with the item after it is focused",
    withDirection("ltr", () => {
        const calls: string[] = [];
        const { log, container } = setupRove("horizontal", (item) => {
            calls.push(`${(item as unknown as FakeItem).name} after ${log.length} focus`);
        });

        press(container, container.items[0], "End");

        assertEquals(calls, ["c after 1 focus"]);
    }),
);

Deno.test(
    "rove ignores a target that is not an item",
    withDirection("ltr", () => {
        const { log, container } = setupRove();

        const event = press(container, new FakeItem("field", log), "ArrowRight");

        assertEquals(log, []);
        assertEquals(event.defaultPrevented, false);
    }),
);

Deno.test(
    "rove enters the items at either end from the container itself",
    withDirection("ltr", () => {
        const { log, container } = setupRove("vertical");

        press(container, container, "ArrowDown");
        press(container, container, "ArrowUp");

        assertEquals(log, ["focus a", "focus c"]);
    }),
);

Deno.test(
    "rove ignores an event that is already handled",
    withDirection("ltr", () => {
        const { log, container } = setupRove();
        const handled = keyEvent("ArrowRight", container.items[0]);
        handled.preventDefault();

        container.dispatchEvent(handled);

        assertEquals(log, []);
    }),
);

for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"] as const) {
    Deno.test(
        `rove ignores a key pressed with ${modifier}`,
        withDirection("ltr", () => {
            const { log, container } = setupRove();

            const event = press(container, container.items[0], "ArrowRight", { [modifier]: true });

            assertEquals(log, []);
            assertEquals(event.defaultPrevented, false);
        }),
    );
}

Deno.test(
    "rove leaves another key alone",
    withDirection("ltr", () => {
        const { log, container } = setupRove();

        const event = press(container, container.items[0], "a");

        assertEquals(log, []);
        assertEquals(event.defaultPrevented, false);
    }),
);

Deno.test(
    "rove swaps the horizontal arrows in a right-to-left container",
    withDirection("rtl", () => {
        const { log, container } = setupRove();

        press(container, container.items[1], "ArrowLeft");
        press(container, container.items[1], "ArrowRight");

        assertEquals(log, ["focus c", "focus a"]);
    }),
);

Deno.test(
    "rove does not swap the vertical arrows in a right-to-left container",
    withDirection("rtl", () => {
        const { log, container } = setupRove("vertical");

        press(container, container.items[1], "ArrowDown");
        press(container, container.items[1], "ArrowLeft");

        assertEquals(log, ["focus c"]);
    }),
);

Deno.test(
    "rove finds items added after attaching",
    withDirection("ltr", () => {
        const { log, container } = setupRove();
        container.items.push(new FakeItem("d", log));

        press(container, container.items[2], "ArrowRight");

        assertEquals(log, ["focus d"]);
    }),
);

Deno.test("rove's cleanup removes the listener", () => {
    const { log, container, cleanup } = setupRove();

    cleanup();
    press(container, container.items[0], "ArrowRight");

    assertEquals(container.listeners, 0);
    assertEquals(log, []);
});
