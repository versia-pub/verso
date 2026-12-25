import { assertEquals } from "@std/assert";
import { nearEnd, onceNear } from "./near-end.ts";

/** Runs `test` with an `IntersectionObserver` that records what it is told. */
const observing = (
    test: (see: (...intersecting: boolean[]) => void, log: unknown[]) => void,
) =>
() => {
    const log: unknown[] = [];
    let see = (..._: boolean[]): void => {};
    class Observer {
        constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
            log.push(options.rootMargin);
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
        test((...intersecting) => see(...intersecting), log);
    } finally {
        globalThis.IntersectionObserver = real;
    }
};

Deno.test(
    "the next page loads while the end of the list is near the screen",
    observing((see, log) => {
        const element = {} as Element;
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
        const detach = nearEnd(() => {})({} as Element);

        (detach as () => void)();

        assertEquals(log.at(-1), "disconnected");
    }),
);

Deno.test(
    "something near the screen loads once, however often it is seen",
    observing((see, log) => {
        const element = {} as Element;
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
