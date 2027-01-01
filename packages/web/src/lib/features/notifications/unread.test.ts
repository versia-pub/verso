import { assertEquals } from "@std/assert";
import { settle } from "../../live/testing.ts";
import { importRunes } from "../../testing/runes.ts";
import type { UnreadContext } from "./unread.svelte.ts";

const { Unread } = await importRunes<typeof import("./unread.svelte.ts")>(
    import.meta.resolve("./unread.svelte.ts"),
);

type Marker = { readonly notifications?: { readonly last_read_id: string } };

/** An `Unread` over fakes, with the calls they got, and the answers they give set per test. */
const setup = (marker?: string, count = 3) => {
    const calls = { gets: 0, counts: 0, sets: [] as string[] };
    const answers = {
        get: (): Promise<Marker> =>
            Promise.resolve(
                marker === undefined ? {} : { notifications: { last_read_id: marker } },
            ),
        count: (): Promise<number> => Promise.resolve(count),
        set: (_id: string): Promise<unknown> => Promise.resolve({}),
    };
    const context: UnreadContext = {
        markers: {
            get: () => {
                calls.gets++;
                return answers.get();
            },
            set: ({ notifications }) => {
                calls.sets.push(notifications.last_read_id);
                return answers.set(notifications.last_read_id);
            },
        },
        unreadCount: (query) => {
            calls.counts++;
            assertEquals(query.grouped_types, ["favourite", "follow", "reblog", "reaction"]);
            return answers.count();
        },
    };

    return { unread: new Unread(context), calls, answers };
};

Deno.test("load gets the marker and the count, and an absent marker means nothing is read", async () => {
    const withMarker = setup("5", 4);
    const without = setup(undefined, 2);

    await withMarker.unread.load();
    await without.unread.load();

    assertEquals([withMarker.unread.marker, withMarker.unread.count], ["5", 4]);
    assertEquals([without.unread.marker, without.unread.count], [undefined, 2]);
});

Deno.test("loaded is false before load and true after it succeeds", async () => {
    const { unread } = setup("5");

    assertEquals(unread.loaded, false);
    await unread.load();

    assertEquals(unread.loaded, true);
});

Deno.test("loaded is true after a load that failed", async () => {
    const { unread, answers } = setup();
    answers.get = () => Promise.reject(new Error("offline"));

    await unread.load();

    assertEquals([unread.loaded, unread.error], [true, "offline"]);
});

Deno.test("load asks for the marker and the count together", async () => {
    const { unread, answers } = setup();
    const marker = Promise.withResolvers<Marker>();
    answers.get = () => marker.promise;
    let counted = false;
    answers.count = () => {
        counted = true;
        return Promise.resolve(1);
    };

    const loaded = unread.load();
    assertEquals(counted, true);
    marker.resolve({});
    await loaded;
});

Deno.test("a failed load keeps what was there and sets the error", async () => {
    const { unread, answers } = setup("5", 4);
    await unread.load();
    answers.count = () => Promise.reject(new Error("down"));

    await unread.load();

    assertEquals([unread.marker, unread.count, unread.error], ["5", 4, "down"]);
});

Deno.test("refresh gets the count and calls during a request share one more", async () => {
    const { unread, calls, answers } = setup();
    const pending: PromiseWithResolvers<number>[] = [];
    answers.count = () => {
        const next = Promise.withResolvers<number>();
        pending.push(next);
        return next.promise;
    };

    const first = unread.refresh();
    const second = unread.refresh();
    const third = unread.refresh();
    const fourth = unread.refresh();
    pending[0]?.resolve(5);
    await settle();
    assertEquals(calls.counts, 2);
    pending[1]?.resolve(7);
    await Promise.all([first, second, third, fourth]);

    assertEquals(calls.counts, 2);
    assertEquals(unread.count, 7);
});

Deno.test("a refresh during a load waits for it, so the older count doesn't replace the newer", async () => {
    const { unread, calls, answers } = setup("5");
    const { promise, resolve } = Promise.withResolvers<number>();
    answers.count = () => promise;
    const loading = unread.load();

    const refreshed = unread.refresh();
    await settle();

    assertEquals(calls.counts, 1);

    answers.count = () => Promise.resolve(8);
    resolve(3);
    await Promise.all([loading, refreshed]);

    assertEquals(calls.counts, 2);
    assertEquals(unread.count, 8);
});

Deno.test("a refresh waits for the later of two loads", async () => {
    const { unread, calls, answers } = setup("5");
    const second = Promise.withResolvers<number>();
    const loading = unread.load();
    answers.count = () => second.promise;
    const later = unread.load();
    await loading;

    const refreshed = unread.refresh();
    await settle();

    assertEquals(calls.counts, 2);

    second.resolve(4);
    await Promise.all([later, refreshed]);

    assertEquals(calls.counts, 3);
});

Deno.test("refresh after one finished makes a new request", async () => {
    const { unread, calls } = setup();

    await unread.refresh();
    await unread.refresh();

    assertEquals(calls.counts, 2);
});

Deno.test("a failed refresh keeps the count and sets the error", async () => {
    const { unread, answers } = setup("5", 4);
    await unread.load();
    answers.count = () => Promise.reject(new Error("down"));

    await unread.refresh();

    assertEquals([unread.count, unread.error], [4, "down"]);
});

Deno.test("a refresh that works leaves the error of a failed markRead", async () => {
    const { unread, answers } = setup("5", 4);
    await unread.load();
    answers.set = () => Promise.reject(new Error("refused"));
    await unread.markRead("9");

    await unread.refresh();

    assertEquals(unread.error, "refused");
});

/** A setup whose first load waits, and whose later ones give `after`. */
const slowLoad = (after: { marker: string; count: number }) => {
    const made = setup("1", 4);
    const first = Promise.withResolvers<Marker>();
    let gets = 0;
    made.answers.get = () =>
        ++gets === 1
            ? first.promise
            : Promise.resolve({ notifications: { last_read_id: after.marker } });
    made.answers.count = () => Promise.resolve(gets > 1 ? after.count : 4);

    return { ...made, answerFirst: () => first.resolve({ notifications: { last_read_id: "1" } }) };
};

Deno.test("a load that answers after markRead doesn't undo it", async () => {
    const { unread, answerFirst } = slowLoad({ marker: "9", count: 0 });

    const loaded = unread.load();
    await unread.markRead("9");
    answerFirst();
    await loaded;

    assertEquals([unread.marker, unread.count, unread.error], ["9", 0, undefined]);
});

Deno.test("a load that answers while a mark is sending waits for it and asks again", async () => {
    const { unread, calls, answers, answerFirst } = slowLoad({ marker: "9", count: 0 });
    const sent = Promise.withResolvers<unknown>();
    answers.set = () => sent.promise;

    const loaded = unread.load();
    const marked = unread.markRead("9");
    answerFirst();
    await settle();
    assertEquals([unread.marker, unread.count, calls.gets], ["9", 0, 1]);
    sent.resolve({});
    await Promise.all([loaded, marked]);

    assertEquals([unread.marker, unread.count, calls.gets], ["9", 0, 2]);
});

Deno.test("a load that answers during a failed markRead ends with what the server has", async () => {
    const { unread, answers, answerFirst } = slowLoad({ marker: "1", count: 4 });
    answers.set = () => Promise.reject(new Error("refused"));

    const loaded = unread.load();
    await unread.markRead("9");
    answerFirst();
    await loaded;

    assertEquals([unread.marker, unread.count, unread.error], ["1", 4, "refused"]);
});

/** Makes the first get and count answer `before`, and the later ones `after`. */
const answerBeforeAndAfter = (
    made: ReturnType<typeof setup>,
    before: { marker: string; count: number },
    after: { marker: string; count: number },
) => {
    const pick = (calls: number) => calls <= 1 ? before : after;
    made.answers.get = () =>
        Promise.resolve({ notifications: { last_read_id: pick(made.calls.gets).marker } });
    made.answers.count = () => Promise.resolve(pick(made.calls.counts).count);
};

Deno.test("a load started while a mark is sending waits for it, even if it answers first", async () => {
    const made = setup("1", 4);
    answerBeforeAndAfter(made, { marker: "1", count: 4 }, { marker: "9", count: 0 });
    const sent = Promise.withResolvers<unknown>();
    made.answers.set = () => sent.promise;

    const marked = made.unread.markRead("9");
    const loaded = made.unread.load();
    await settle();
    sent.resolve({});
    await Promise.all([marked, loaded]);

    assertEquals([made.unread.marker, made.unread.count], ["9", 0]);
});

Deno.test("a refresh started while a mark is sending waits for it and counts again", async () => {
    const made = setup("1", 4);
    answerBeforeAndAfter(made, { marker: "1", count: 4 }, { marker: "9", count: 2 });
    const sent = Promise.withResolvers<unknown>();
    made.answers.set = () => sent.promise;

    const marked = made.unread.markRead("9");
    const refreshed = made.unread.refresh();
    await settle();
    sent.resolve({});
    await Promise.all([marked, refreshed]);

    assertEquals(made.calls.counts, 2);
    assertEquals(made.unread.count, 2);
});

Deno.test("a load that works clears the error of a failed load", async () => {
    const { unread, answers } = setup("5", 4);
    answers.count = () => Promise.reject(new Error("down"));
    await unread.load();
    answers.count = () => Promise.resolve(4);

    await unread.load();

    assertEquals([unread.marker, unread.count, unread.error], ["5", 4, undefined]);
});

Deno.test("a load started during a mark and answering after it is discarded", async () => {
    const made = setup("1", 4);
    answerBeforeAndAfter(made, { marker: "1", count: 4 }, { marker: "9", count: 0 });
    const sent = Promise.withResolvers<unknown>();
    const first = Promise.withResolvers<Marker>();
    made.answers.set = () => sent.promise;
    const get = made.answers.get;
    made.answers.get = () => made.calls.gets === 1 ? first.promise : get();

    const marked = made.unread.markRead("9");
    const loaded = made.unread.load();
    sent.resolve({});
    await marked;
    first.resolve({ notifications: { last_read_id: "1" } });
    await loaded;

    assertEquals([made.unread.marker, made.unread.count, made.calls.gets], ["9", 0, 2]);
});

Deno.test("markRead sets the marker and count at once, then tells the server", async () => {
    const { unread, calls, answers } = setup("5", 4);
    await unread.load();
    const sent = Promise.withResolvers<unknown>();
    answers.set = () => sent.promise;

    const marked = unread.markRead("9");

    await settle();
    assertEquals([unread.marker, unread.count], ["9", 0]);
    assertEquals(calls.sets, ["9"]);
    sent.resolve({});
    await marked;
    assertEquals([unread.marker, unread.count, unread.error], ["9", 0, undefined]);
});

Deno.test("markRead with an id that isn't newer does nothing", async () => {
    const { unread, calls } = setup("5", 4);
    await unread.load();

    await unread.markRead("5");
    await unread.markRead("4");

    assertEquals([unread.marker, unread.count, calls.sets], ["5", 4, []]);
});

Deno.test("markRead with no marker marks any id", async () => {
    const { unread, calls } = setup(undefined, 4);
    await unread.load();

    await unread.markRead("1");

    assertEquals([unread.marker, unread.count, calls.sets], ["1", 0, ["1"]]);
});

Deno.test("markRead compares ids as strings, so a longer id is not newer unless it sorts after", async () => {
    const { unread, calls } = setup("0A", 1);
    await unread.load();

    await unread.markRead("09");
    await unread.markRead("0B");

    assertEquals(calls.sets, ["0B"]);
});

Deno.test("a failed markRead puts back the marker and count and sets the error", async () => {
    const { unread, answers } = setup("5", 4);
    await unread.load();
    answers.set = () => Promise.reject(new Error("refused"));

    await unread.markRead("9");

    assertEquals([unread.marker, unread.count, unread.error], ["5", 4, "refused"]);
});

Deno.test("two quick markReads send the older first, and the newer wins", async () => {
    const { unread, calls, answers } = setup("1", 4);
    await unread.load();
    const sent: PromiseWithResolvers<unknown>[] = [];
    answers.set = () => {
        const next = Promise.withResolvers<unknown>();
        sent.push(next);
        return next.promise;
    };

    const older = unread.markRead("5");
    const newer = unread.markRead("7");
    const stale = unread.markRead("6");
    await settle();
    assertEquals(calls.sets, ["5"]);
    sent[0]?.resolve({});
    await older;
    sent[1]?.resolve({});
    await Promise.all([newer, stale]);

    assertEquals(calls.sets, ["5", "7"]);
    assertEquals(unread.marker, "7");
});

Deno.test("when the older markRead fails and the newer one is sent, the newer one stays", async () => {
    const { unread, calls, answers } = setup("1", 4);
    await unread.load();
    answers.set = (id) => id === "5" ? Promise.reject(new Error("refused")) : Promise.resolve({});

    const results = await Promise.all([unread.markRead("5"), unread.markRead("7")]);

    assertEquals(calls.sets, ["5", "7"]);
    assertEquals([unread.marker, unread.count, unread.error], ["7", 0, undefined]);
    assertEquals(results, [undefined, undefined]);
});

Deno.test("when the newer markRead fails after the older one worked, the older one stays", async () => {
    const { unread, answers } = setup("1", 4);
    await unread.load();
    answers.set = (id) => id === "7" ? Promise.reject(new Error("refused")) : Promise.resolve({});

    const [older, newer] = await Promise.all([unread.markRead("5"), unread.markRead("7")]);

    assertEquals([unread.marker, unread.count, unread.error], ["5", 0, "refused"]);
    assertEquals([older === undefined, newer === undefined], [true, false]);
});

Deno.test("a markRead refused after an earlier one worked goes back to the earlier one", async () => {
    const { unread, answers } = setup("1", 4);
    await unread.load();
    await unread.markRead("5");
    answers.set = () => Promise.reject(new Error("refused"));

    await unread.markRead("7");

    assertEquals([unread.marker, unread.count], ["5", 0]);
});

Deno.test("a second refused markRead puts back the count refreshed since the first", async () => {
    const { unread, answers } = setup("1", 4);
    await unread.load();
    answers.set = () => Promise.reject(new Error("refused"));
    await unread.markRead("5");
    answers.count = () => Promise.resolve(6);
    await unread.refresh();

    await unread.markRead("7");

    assertEquals([unread.marker, unread.count], ["1", 6]);
});

Deno.test("when both markReads fail, the state before them comes back", async () => {
    const { unread, answers } = setup("1", 4);
    await unread.load();
    answers.set = () => Promise.reject(new Error("refused"));

    const results = await Promise.all([unread.markRead("5"), unread.markRead("7")]);

    assertEquals([unread.marker, unread.count, unread.error], ["1", 4, "refused"]);
    assertEquals(results.map((result) => result !== undefined), [true, true]);
});

Deno.test("markRead of what is already being sent is told when that fails, without sending again", async () => {
    const { unread, calls, answers } = setup("1", 4);
    await unread.load();
    const sent = Promise.withResolvers<unknown>();
    answers.set = () => sent.promise;
    const refusal = new Error("refused");

    const automatic = unread.markRead("9");
    const pressed = unread.markRead("9");
    await settle();
    sent.reject(refusal);

    assertEquals(await pressed, { error: refusal });
    assertEquals(await automatic, { error: refusal });
    assertEquals(calls.sets, ["9"]);
});

Deno.test("a count asked for before markRead doesn't undo it", async () => {
    const { unread, answers } = setup("1", 4);
    await unread.load();
    const counts: PromiseWithResolvers<number>[] = [];
    answers.count = () => {
        const next = Promise.withResolvers<number>();
        counts.push(next);
        return next.promise;
    };

    const refreshed = unread.refresh();
    await unread.markRead("9");
    counts[0]?.resolve(4);
    await settle();
    counts[1]?.resolve(0);
    await refreshed;

    assertEquals(unread.count, 0);
});
