import { assertEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { PageRefresh } = await importRunes<typeof import("./page-refresh.svelte.ts")>(
    import.meta.resolve("./page-refresh.svelte.ts"),
);

/** A refresh that answers when told to, and counts its calls. */
const held = () => {
    const answer = Promise.withResolvers<string | undefined>();
    let calls = 0;

    return {
        run: () => {
            calls++;
            return answer.promise;
        },
        answer: answer.resolve,
        calls: () => calls,
    };
};

const setup = () => {
    const log: string[] = [];
    const retries: (() => void)[] = [];
    const waits: number[] = [];
    const waited = Promise.withResolvers<void>();
    const late = Promise.withResolvers<void>();
    const page = new PageRefresh({
        wake: () => log.push("wake"),
        announce: (text) => log.push(text),
        toasts: {
            show: (message, kind, action) => {
                if (action !== undefined) retries.push(action.run);

                return log.push(`${kind}: ${message}`);
            },
        },
        wait: (ms) => {
            waits.push(ms);
            return ms === 400 ? waited.promise : late.promise;
        },
    });

    return { page, log, waits, retries, elapse: waited.resolve, expire: late.resolve };
};

Deno.test("nothing happens on a page that offers no refresh", async () => {
    const { page, log, waits } = setup();

    await page.run();

    assertEquals([log, waits, page.running], [[], [], false]);
});

Deno.test("a refresh wakes the live connection and lasts at least 400 ms", async () => {
    const { page, log, waits, elapse } = setup();
    const feed = held();
    page.current = feed.run;

    const done = page.run();
    feed.answer(undefined);
    await settle();
    const early = [page.running, ...log];
    elapse();
    await done;

    assertEquals(waits, [30_000, 400]);
    assertEquals(early, [true, "wake", "Refreshing…"]);
    assertEquals([page.running, ...log], [false, "wake", "Refreshing…", "Refreshed."]);
});

Deno.test("a second run while one is going does nothing", async () => {
    const { page, log, elapse } = setup();
    const feed = held();
    page.current = feed.run;

    const first = page.run();
    await page.run();
    feed.answer(undefined);
    elapse();
    await first;

    assertEquals(feed.calls(), 1);
    assertEquals(log, ["wake", "Refreshing…", "Refreshed."]);
});

Deno.test("a failed refresh shows a toast and can run again", async () => {
    const { page, log, elapse } = setup();
    const feed = held();
    page.current = feed.run;
    elapse();
    feed.answer("offline");

    await page.run();
    await page.run();

    assertEquals(feed.calls(), 2);
    // The empty message takes "Refreshing…" out of the live region.
    assertEquals(log.slice(0, 4), [
        "wake",
        "Refreshing…",
        "",
        "error: Couldn't refresh.",
    ]);
});

Deno.test("a Retry refreshes the page again, unless another is open by then", async () => {
    const { page, retries, elapse } = setup();
    const feed = held();
    const next = held();
    page.current = feed.run;
    elapse();
    feed.answer("offline");
    await page.run();

    retries.at(-1)?.();
    await settle();
    page.current = next.run;
    retries.at(-1)?.();

    assertEquals([feed.calls(), next.calls()], [2, 0]);
});

Deno.test("a refresh that never answers fails after 30 seconds, and can run again", async () => {
    const { page, log, waits, elapse, expire } = setup();
    const feed = held();
    page.current = feed.run;
    elapse();

    const done = page.run();
    await settle();
    const early = page.running;
    expire();
    await done;

    assertEquals([early, page.running], [true, false]);
    assertEquals(waits, [30_000, 400]);
    assertEquals(log.at(-1), "error: Couldn't refresh.");
});

Deno.test("the outcome is dropped once the page has changed", async () => {
    const { page, log, elapse } = setup();
    const feed = held();
    page.current = feed.run;

    const done = page.run();
    page.current = held().run;
    const running = page.running;
    feed.answer("offline");
    elapse();
    await done;

    assertEquals(running, false);
    assertEquals(log, ["wake", "Refreshing…"]);
});

Deno.test("the next page can refresh while the last one's is still going", async () => {
    const { page, log, elapse } = setup();
    const left = held();
    const next = held();
    page.current = left.run;
    const first = page.run();
    page.current = next.run;

    const second = page.run();
    left.answer(undefined);
    elapse();
    await first;
    const running = page.running;
    next.answer(undefined);
    await second;

    assertEquals([next.calls(), running, page.running], [1, true, false]);
    assertEquals(log.filter((line) => line === "Refreshed."), ["Refreshed."]);
});
