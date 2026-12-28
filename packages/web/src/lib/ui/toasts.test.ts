import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { flushSync } from "svelte";
import { importRunes } from "../testing/runes.ts";
import { ACTION_LIFETIME, LIFETIME, Toasts } from "./toasts.ts";

const { observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const messages = (toasts: Toasts): string[] => toasts.items.map(({ message }) => message);

/** Runs `test` with the clock under its control, and puts the real one back after. */
const timed = (test: (time: FakeTime, toasts: Toasts) => void) => () => {
    using time = new FakeTime();
    test(time, new Toasts());
};

Deno.test(
    "a message shows, and is gone after its lifetime",
    timed((time, toasts) => {
        toasts.show("Saved");
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(LIFETIME - 1);
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(1);
        assertEquals(messages(toasts), []);
    }),
);

Deno.test(
    "a fourth message drops the oldest, and the dropped one's timer is gone",
    timed((time, toasts) => {
        for (const message of ["a", "b", "c", "d"]) toasts.show(message);
        assertEquals(messages(toasts), ["b", "c", "d"]);

        for (const { id } of toasts.items) toasts.dismiss(id);
        assertEquals(time.next(), false);
    }),
);

Deno.test(
    "dismissing one message leaves the others",
    timed((_time, toasts) => {
        for (const message of ["a", "b", "c"]) toasts.show(message);

        toasts.dismiss(toasts.items[1].id);

        assertEquals(messages(toasts), ["a", "c"]);
    }),
);

Deno.test(
    "the same message again restarts its time instead of showing twice",
    timed((time, toasts) => {
        toasts.show("Saved");
        time.tick(LIFETIME - 1000);

        toasts.show("Saved");
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(LIFETIME - 1);
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(1);
        assertEquals(messages(toasts), []);
    }),
);

Deno.test(
    "showing a message returns its id, which is the same while it is already shown",
    timed((_time, toasts) => {
        const first = toasts.show("Saved");
        const again = toasts.show("Saved");
        const other = toasts.show("Deleted");

        assertEquals(toasts.items.map(({ id }) => id), [first, other]);
        assertEquals(again, first);
    }),
);

Deno.test(
    "a held message stays, and two holds need two releases",
    timed((time, toasts) => {
        toasts.show("Saved");
        const [{ id }] = toasts.items;
        toasts.hold(id);
        toasts.hold(id);

        time.tick(LIFETIME * 2);
        assertEquals(messages(toasts), ["Saved"]);

        toasts.release(id);
        time.tick(LIFETIME * 2);
        assertEquals(messages(toasts), ["Saved"]);

        toasts.release(id);
        time.tick(LIFETIME - 1);
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(1);
        assertEquals(messages(toasts), []);
    }),
);

Deno.test(
    "a release gives the message its whole lifetime again",
    timed((time, toasts) => {
        toasts.show("Saved");
        const [{ id }] = toasts.items;

        time.tick(LIFETIME - 1);
        toasts.hold(id);
        toasts.release(id);

        time.tick(LIFETIME - 1);
        assertEquals(messages(toasts), ["Saved"]);

        time.tick(1);
        assertEquals(messages(toasts), []);
    }),
);

Deno.test(
    "showing a held message again does not start its time",
    timed((time, toasts) => {
        toasts.show("Saved");
        const [{ id }] = toasts.items;
        toasts.hold(id);

        toasts.show("Saved");
        time.tick(LIFETIME * 2);

        assertEquals(messages(toasts), ["Saved"]);
    }),
);

Deno.test(
    "a dismissed message leaves no timer, and a hold it had is forgotten",
    timed((time, toasts) => {
        toasts.show("Saved");
        const [{ id }] = toasts.items;

        toasts.dismiss(id);
        assertEquals(messages(toasts), []);
        assertEquals(time.next(), false);

        toasts.show("Held");
        const [{ id: held }] = toasts.items;
        toasts.hold(held);
        toasts.dismiss(held);
        toasts.release(held);
        assertEquals(time.next(), false);
    }),
);

Deno.test(
    "a release of a message that is gone starts nothing",
    timed((time, toasts) => {
        toasts.release(99);

        assertEquals(time.next(), false);
    }),
);

Deno.test("an effect reading the messages reruns when they change", () => {
    const toasts = new Toasts();
    const { seen, stop } = observe(() => messages(toasts));
    flushSync();

    const id = toasts.show("Failed", "error");
    flushSync();
    toasts.dismiss(id);
    flushSync();
    stop();

    assertEquals(seen, [[], ["Failed"], []]);
});

Deno.test(
    "an error message stays long after the lifetime, until it is dismissed",
    timed((time, toasts) => {
        toasts.show("Failed", "error");

        time.tick(LIFETIME * 10);
        assertEquals(messages(toasts), ["Failed"]);

        toasts.dismiss(toasts.items[0].id);
        assertEquals(messages(toasts), []);
    }),
);

Deno.test(
    "holding and releasing an error message, or showing it again, starts no timer",
    timed((time, toasts) => {
        toasts.show("Failed", "error");
        const [{ id }] = toasts.items;

        toasts.hold(id);
        toasts.release(id);
        toasts.show("Failed", "error");

        assertEquals(time.next(), false);
        assertEquals(messages(toasts), ["Failed"]);
    }),
);

Deno.test(
    "an info message still expires beside an error message",
    timed((time, toasts) => {
        toasts.show("Failed", "error");
        toasts.show("Saved");

        time.tick(LIFETIME);

        assertEquals(messages(toasts), ["Failed"]);
    }),
);

Deno.test(
    "a message's button dismisses it and runs the newest action",
    timed((_time, toasts) => {
        const ran: string[] = [];
        toasts.show("Deleted", "info", { label: "Undo", run: () => ran.push("first") });
        const id = toasts.show("Deleted", "info", {
            label: "Undo",
            run: () => ran.push(`second, with ${toasts.items.length} shown`),
        });

        toasts.press(id);

        assertEquals(ran, ["second, with 0 shown"]);
    }),
);

Deno.test(
    "an info message with a button stays longer, until it is told again without one",
    timed((time, toasts) => {
        const undo = { label: "Undo", run: () => {} };
        toasts.show("Deleted", "info", undo);
        time.tick(ACTION_LIFETIME - 1);
        const kept = messages(toasts);

        toasts.show("Deleted");
        const button = toasts.items[0].action;
        time.tick(LIFETIME);

        assertEquals([kept, button, messages(toasts)], [["Deleted"], undefined, []]);
    }),
);

Deno.test("an account change drops what offers an Undo, and no other message", () => {
    const toasts = new Toasts();
    toasts.show("Deleted", "info", { label: "Undo", run: () => {} });
    toasts.show("Saved");

    toasts.forgetTasks();

    assertEquals(messages(toasts), ["Saved"]);
    for (const { id } of toasts.items) toasts.dismiss(id);
});
