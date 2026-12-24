import { assertEquals } from "@std/assert";
import { memoryStore } from "../../session/testing.ts";
import { createAutosave } from "./autosave.ts";
import { type Draft, draftIdFor, emptyDraft, listDrafts } from "./drafts.ts";

const draft = (text: string): Draft => ({ ...emptyDraft("public"), id: draftIdFor(), text });

/** A timer that runs only when the test says so. */
const manualTimer = () => {
    let run: (() => void) | undefined;
    let current: ReturnType<typeof setTimeout> | undefined;
    const delays: number[] = [];

    return {
        delays,
        setTimer: (callback: () => void, ms: number) => {
            run = callback;
            delays.push(ms);
            current = setTimeout(callback, 0);
            clearTimeout(current);

            return current;
        },
        clearTimer: (timer: ReturnType<typeof setTimeout>) => {
            if (current === timer) run = undefined;
        },
        fire: () => run?.(),
        get waiting() {
            return run !== undefined;
        },
    };
};

const setup = (store = memoryStore()) => {
    const timer = manualTimer();
    const errors: unknown[] = [];
    const autosave = createAutosave({
        store,
        accountId: "1",
        onError: (error) => errors.push(error),
        setTimer: timer.setTimer,
        clearTimer: timer.clearTimer,
    });

    return { store, timer, errors, autosave };
};

Deno.test("a draft is saved after the delay, and only the last one scheduled", () => {
    const { store, timer, autosave } = setup();

    autosave.schedule(draft("Hel"));
    autosave.schedule(draft("Hello"));

    assertEquals(listDrafts(store, "1"), []);
    assertEquals(timer.delays, [500, 500]);

    timer.fire();

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Hello"]);
});

Deno.test("flushing saves the waiting draft at once and cancels the timer", () => {
    const { store, timer, autosave } = setup();

    autosave.schedule(draft("Hello"));
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Hello"]);
    assertEquals(timer.waiting, false);

    autosave.flush();

    assertEquals(listDrafts(store, "1").length, 1);
});

Deno.test("cancelling drops the waiting draft", () => {
    const { store, timer, autosave } = setup();

    autosave.schedule(draft("Hello"));
    autosave.cancel();
    autosave.flush();

    assertEquals(timer.waiting, false);
    assertEquals(listDrafts(store, "1"), []);
});

Deno.test("saving an empty draft deletes the saved one", () => {
    const { store, autosave } = setup();
    autosave.schedule(draft("Hello"));
    autosave.flush();

    autosave.schedule(draft("  \n"));
    autosave.flush();

    assertEquals(listDrafts(store, "1"), []);
});

Deno.test("a storage error goes to onError and the next save still works", () => {
    const failing = memoryStore();
    const { setItem } = failing;
    let full = true;
    failing.setItem = (key, value) => {
        if (full) throw new DOMException("Full", "QuotaExceededError");
        setItem(key, value);
    };
    const { store, errors, autosave } = setup(failing);

    autosave.schedule(draft("Hello"));
    autosave.flush();

    assertEquals(errors.length, 1);
    assertEquals((errors[0] as DOMException).name, "QuotaExceededError");

    full = false;
    autosave.schedule(draft("Hello again"));
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Hello again"]);
});

Deno.test("a draft with a spoiler but no text is saved, not deleted", () => {
    const { store, autosave } = setup();
    const spoiler = { ...draft(""), spoiler: "Spoiler" };

    autosave.schedule(spoiler);
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ id }) => id), [spoiler.id]);
});

Deno.test("a draft with only one media entry is saved, not deleted", () => {
    const { store, autosave } = setup();
    const withMedia = {
        ...draft(""),
        media: [{
            id: "1",
            description: "",
            previewUrl: null,
            type: "image",
            url: "",
            accountId: "1",
            focus: null,
        }],
    };

    autosave.schedule(withMedia);
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ id }) => id), [withMedia.id]);
});

Deno.test("a draft with only a poll is saved, not deleted", () => {
    const { store, autosave } = setup();
    const withPoll = {
        ...draft(""),
        poll: { options: ["a", "b"], expiresIn: 300, multiple: false },
    };

    autosave.schedule(withPoll);
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ id }) => id), [withPoll.id]);
});

Deno.test("rescheduling clears the timer that was waiting for the previous draft", () => {
    const store = memoryStore();
    type Handle = ReturnType<typeof setTimeout>;
    const waiting = new Map<Handle, () => void>();
    const started: Handle[] = [];
    const cleared: Handle[] = [];
    const autosave = createAutosave({
        store,
        accountId: "1",
        onError: () => {},
        setTimer: (run) => {
            const handle = setTimeout(() => {}, 0);
            clearTimeout(handle);
            waiting.set(handle, run);
            started.push(handle);

            return handle;
        },
        clearTimer: (timer) => {
            cleared.push(timer);
            waiting.delete(timer);
        },
    });

    autosave.schedule(draft("First"));
    autosave.schedule(draft("Second"));
    for (const run of waiting.values()) run();

    assertEquals(cleared.includes(started[0]), true);
    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Second"]);
});

Deno.test("flushing twice writes the draft to the store once", () => {
    const store = memoryStore();
    const { setItem } = store;
    let writes = 0;
    store.setItem = (key, value) => {
        writes += 1;
        setItem(key, value);
    };
    const timer = manualTimer();
    const autosave = createAutosave({
        store,
        accountId: "1",
        onError: () => {},
        setTimer: timer.setTimer,
        clearTimer: timer.clearTimer,
    });

    autosave.schedule(draft("Hello"));
    autosave.flush();
    autosave.flush();

    assertEquals(writes, 1);
});

Deno.test("a saved draft is stamped with the time from the injected clock", () => {
    const store = memoryStore();
    const timer = manualTimer();
    const autosave = createAutosave({
        store,
        accountId: "1",
        onError: () => {},
        setTimer: timer.setTimer,
        clearTimer: timer.clearTimer,
        now: () => new Date("2026-01-02T03:04:05Z"),
    });

    autosave.schedule(draft("Hello"));
    autosave.flush();

    assertEquals(listDrafts(store, "1").map(({ updatedAt }) => updatedAt), [
        "2026-01-02T03:04:05.000Z",
    ]);
});

Deno.test("the caller says which drafts aren't worth keeping", () => {
    const store = memoryStore();
    const autosave = createAutosave({
        store,
        accountId: "1",
        onError: () => {},
        discards: ({ text }) => text === "as before",
    });
    const texts = (): string[] => listDrafts(store, "1").map(({ text }) => text);

    autosave.schedule(draft(""));
    autosave.flush();
    const emptied = texts();
    autosave.schedule(draft("as before"));
    autosave.flush();

    assertEquals(emptied, [""]);
    assertEquals(texts(), []);
});
