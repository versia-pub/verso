import { assertEquals } from "@std/assert";
import "../testing/media.ts";
import { importRunes } from "../testing/runes.ts";

const { nearEnd, onceNear } = await importRunes<typeof import("./near-end.ts")>(
    import.meta.resolve("./near-end.ts"),
);

/** Runs `test` with an `IntersectionObserver` that records what it is told. */
const observing = (
    test: (
        see: (...intersecting: boolean[]) => void,
        log: unknown[],
        roots: unknown[],
    ) => void,
) =>
() => {
    const log: unknown[] = [];
    const roots: unknown[] = [];
    let see = (..._: boolean[]): void => {};
    class Observer {
        constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
            log.push(options.rootMargin);
            roots.push(options.root);
            see = (...intersecting) =>
                callback(
                    intersecting.map((isIntersecting) =>
                        ({ isIntersecting }) as IntersectionObserverEntry
                    ),
                    this as unknown as IntersectionObserver,
                );
        }
        observe(element: unknown): void {
            log.push(element);
        }
        disconnect(): void {
            log.push("disconnected");
        }
    }
    const real = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = Observer as unknown as typeof IntersectionObserver;

    try {
        test((...intersecting) => see(...intersecting), log, roots);
    } finally {
        globalThis.IntersectionObserver = real;
    }
};

Deno.test(
    "the next page loads while the end of the list is near the screen",
    observing((see, log) => {
        const element = { parentElement: null } as Element;
        let loads = 0;

        nearEnd(() => loads++)(element);
        see(false);
        see(false, true);

        assertEquals(loads, 1);
        assertEquals(log, ["0px 0px 600px 0px", element]);
    }),
);

Deno.test(
    "detaching stops the watch",
    observing((_, log) => {
        const detach = nearEnd(() => {})({ parentElement: null } as Element);

        (detach as () => void)();

        assertEquals(log.at(-1), "disconnected");
    }),
);

Deno.test(
    "something near the screen loads once, however often it is seen",
    observing((see, log) => {
        const element = { parentElement: null } as Element;
        let loads = 0;

        onceNear(() => loads++)(element);
        see(false);
        assertEquals(loads, 0);

        see(true);
        see(true);

        assertEquals(loads, 1);
        assertEquals(log, ["600px 0px", element, "disconnected"]);
    }),
);

Deno.test(
    "the end of a list in a box that scrolls is watched against that box",
    observing((_, __, roots) => {
        const box = { overflowY: "auto", parentElement: null };
        const body = { overflowY: "visible", parentElement: box };
        const real = globalThis.getComputedStyle;
        globalThis.getComputedStyle = (element) => element as unknown as CSSStyleDeclaration;

        try {
            nearEnd(() => {})({ parentElement: body } as unknown as Element);
        } finally {
            globalThis.getComputedStyle = real;
        }

        assertEquals(roots, [box]);
    }),
);

Deno.test(
    "something that has loaded doesn't load again when it is watched for another scroller",
    observing((see) => {
        const element = { parentElement: null } as Element;
        let loads = 0;
        const attach = onceNear(() => loads++);

        attach(element);
        see(true);
        attach(element);
        see(true);

        assertEquals(loads, 1);
    }),
);
