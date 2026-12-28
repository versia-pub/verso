import { assertEquals } from "@std/assert";
import { ApiError } from "../api/mod.ts";
import { settle } from "../live/testing.ts";
import { type Task, Toasts } from "./toasts.ts";

const messages = (toasts: Toasts): string[] => toasts.items.map(({ message }) => message);

const refuse = (): Promise<never> => Promise.reject(new Error("no"));
const unanswered = (): Promise<never> => Promise.reject(new TypeError("offline"));

/** A task whose calls each stay open until `work` or `fail` settles the latest one. */
const held = () => {
    const calls: PromiseWithResolvers<void>[] = [];

    return {
        run: (): Promise<void> => {
            const call = Promise.withResolvers<void>();
            calls.push(call);

            return call.promise;
        },
        work: (): void => calls.at(-1)?.resolve(),
        fail: (thrown: Error = new Error("no")): void => calls.at(-1)?.reject(thrown),
        calls: (): number => calls.length,
    };
};

const like = (id: string): Task => ({
    what: "like the post",
    id,
    many: (count) => `like ${count} posts`,
});

/** Presses the button of the oldest message. */
const press = (toasts: Toasts): void => toasts.press(toasts.items[0].id);

const connected = (reconnect?: () => Promise<boolean>): Toasts =>
    new Toasts({ server: () => "a.example", reconnect });

Deno.test("act resolves true and shows nothing when the call resolves, or there is none", async () => {
    const toasts = new Toasts();

    assertEquals(await toasts.act(() => Promise.resolve(), "save"), true);
    assertEquals(await toasts.act(() => undefined, "save"), true);
    assertEquals(messages(toasts), []);
});

Deno.test("act shows one error with Retry and resolves false when the call rejects", async () => {
    const toasts = new Toasts();

    const ok = await toasts.act(refuse, "save");

    assertEquals(ok, false);
    assertEquals(
        toasts.items.map(({ message, kind, action }) => [message, kind, action]),
        [["Couldn't save.", "error", { label: "Retry", busy: false }]],
    );
});

Deno.test("act calls run before it returns, and so does a Retry", async () => {
    const toasts = new Toasts();
    let calls = 0;

    const done = toasts.act(() => {
        calls++;

        return refuse();
    }, "copy");
    assertEquals(calls, 1);
    await done;
    press(toasts);

    assertEquals(calls, 2);
});

Deno.test("a Retry that works takes the toast away", async () => {
    const toasts = new Toasts();
    const task = held();
    const done = toasts.act(task.run, "save");
    task.fail();
    await done;

    press(toasts);
    task.work();
    await settle();

    assertEquals(messages(toasts), []);
});

Deno.test("a Retry that fails keeps the toast and its id, and is busy meanwhile", async () => {
    const toasts = new Toasts();
    const task = held();
    const done = toasts.act(task.run, "save");
    task.fail();
    await done;
    const [{ id }] = toasts.items;

    press(toasts);
    const during = toasts.items[0].action;
    press(toasts);
    task.fail();
    await settle();

    assertEquals(during, { label: "Retrying…", busy: true });
    assertEquals(task.calls(), 2);
    assertEquals(
        toasts.items.map((toast) => [toast.id, toast.action]),
        [[id, { label: "Retry", busy: false }]],
    );
});

Deno.test("failures on three posts share a toast, which counts what is left", async () => {
    const toasts = new Toasts();
    const posts = [held(), held(), held()];
    for (const [index, post] of posts.entries()) {
        const done = toasts.act(post.run, like(String(index)));
        post.fail();
        await done;
    }
    const all = messages(toasts);

    press(toasts);
    posts[0].work();
    posts[1].work();
    posts[2].fail();
    await settle();

    assertEquals([all, messages(toasts)], [
        ["Couldn't like 3 posts."],
        ["Couldn't like the post."],
    ]);
});

Deno.test("the same post failing again counts once, and its latest try is the one run", async () => {
    const toasts = new Toasts();
    const ran: string[] = [];
    const tried = (name: string) => () => {
        ran.push(name);

        return refuse();
    };
    await toasts.act(tried("first"), like("1"));
    await toasts.act(tried("second"), like("1"));

    press(toasts);

    assertEquals(messages(toasts), ["Couldn't like the post."]);
    assertEquals(ran, ["first", "second", "second"]);
});

Deno.test("doing by hand what failed takes it out of its toast", async () => {
    const toasts = new Toasts();
    await toasts.act(refuse, like("1"));
    await toasts.act(refuse, like("2"));

    await toasts.act(() => Promise.resolve(), like("1"));
    const one = messages(toasts);
    await toasts.act(() => Promise.resolve(), like("2"));

    assertEquals([one, messages(toasts)], [["Couldn't like the post."], []]);
});

Deno.test("a failure that joins during a Retry waits for the next one", async () => {
    const toasts = new Toasts();
    const first = held();
    const second = held();
    const done = toasts.act(first.run, like("1"));
    first.fail();
    await done;

    press(toasts);
    const joining = toasts.act(second.run, like("2"));
    second.fail();
    await joining;
    const during = toasts.items[0].action?.busy;
    first.work();
    await settle();

    assertEquals(during, true);
    assertEquals([second.calls(), messages(toasts)], [1, ["Couldn't like the post."]]);
});

Deno.test("a toast dismissed during its Retry doesn't come back", async () => {
    const toasts = new Toasts();
    const task = held();
    const done = toasts.act(task.run, "save");
    task.fail();
    await done;

    press(toasts);
    toasts.dismiss(toasts.items[0].id);
    task.fail(new TypeError("offline"));
    await settle();

    assertEquals(messages(toasts), []);
});

Deno.test("failures with no answer share the connection toast, and a 500 has its own", async () => {
    const toasts = connected();

    await toasts.act(unanswered, like("1"));
    await toasts.act(() => Promise.reject(new ApiError(503, "", undefined, undefined)), "save");
    await toasts.act(() => Promise.reject(new ApiError(500, "", undefined, undefined)), "vote");

    assertEquals(
        toasts.items.map(({ message, icon }) => [message, icon]),
        [["Can't reach a.example.", "offline"], ["Couldn't vote.", undefined]],
    );
});

Deno.test("a failure that next gets no answer moves to the connection toast", async () => {
    const toasts = connected();

    await toasts.act(refuse, like("1"));
    await toasts.act(unanswered, like("1"));

    assertEquals(messages(toasts), ["Can't reach a.example."]);
});

Deno.test("the connection toast's Retry checks again and sends an answered failure to its own", async () => {
    let checks = 0;
    const toasts = connected(() => Promise.resolve(++checks > 0));
    const answered = held();
    const worked = held();
    const lost = held();
    for (const [task, what] of [[answered, "save"], [worked, "vote"], [lost, "react"]] as const) {
        const done = toasts.act(task.run, what);
        task.fail(new TypeError("offline"));
        await done;
    }

    press(toasts);
    answered.fail();
    worked.work();
    lost.fail(new TypeError("offline"));
    await settle();

    assertEquals(checks, 1);
    assertEquals(messages(toasts), ["Can't reach a.example.", "Couldn't save."]);
    assertEquals([worked.calls(), lost.calls()], [2, 2]);
});

Deno.test("the connection toast stays while the server doesn't answer the check", async () => {
    let answers = false;
    const toasts = connected(() => Promise.resolve(answers));
    toasts.unreached();

    press(toasts);
    await settle();
    const still = messages(toasts);
    answers = true;
    press(toasts);
    await settle();

    assertEquals([still, messages(toasts)], [["Can't reach a.example."], []]);
});

Deno.test("reached() takes the connection toast away, but not during its Retry", async () => {
    const check = Promise.withResolvers<boolean>();
    const toasts = connected(() => check.promise);
    toasts.unreached();
    toasts.reached();
    const away = messages(toasts);

    toasts.unreached();
    press(toasts);
    toasts.reached();
    const during = messages(toasts);
    check.resolve(true);
    await settle();

    assertEquals([away, during, messages(toasts)], [[], ["Can't reach a.example."], []]);
});

Deno.test("what failed while the server was away keeps a Retry once it is back", async () => {
    const toasts = connected();
    const task = held();
    const done = toasts.act(task.run, "save");
    task.fail(new TypeError("offline"));
    await done;

    toasts.reached();
    const back = messages(toasts);
    press(toasts);
    task.work();
    await settle();

    assertEquals([back, task.calls(), messages(toasts)], [["Couldn't save."], 2, []]);
});

Deno.test("newer messages push out neither the connection toast nor a failed task", async () => {
    const toasts = connected();
    toasts.unreached();
    await toasts.act(refuse, "save");
    toasts.show("A plain error.", "error");

    toasts.show("One");
    const errors = messages(toasts);
    for (const what of ["vote", "react"]) await toasts.act(refuse, what);

    assertEquals(errors, ["Can't reach a.example.", "Couldn't save.", "One"]);
    assertEquals(messages(toasts), [
        "Can't reach a.example.",
        "Couldn't save.",
        "Couldn't vote.",
        "Couldn't react.",
    ]);
});

Deno.test("two failures with one sentence share a toast, whose Retry runs both", async () => {
    const toasts = connected();
    const ran: string[] = [];
    for (const id of ["1", "2"]) {
        const run = () => {
            ran.push(id);

            return ran.length > 2 ? Promise.resolve() : unanswered();
        };
        await toasts.act(run, { what: "delete the post", id });
    }

    toasts.reached();
    const back = messages(toasts);
    press(toasts);
    await settle();

    assertEquals([back, ran], [["Couldn't delete the post."], ["1", "2", "1", "2"]]);
    assertEquals(messages(toasts), []);
});

Deno.test("a message worded like a failed task leaves that its Retry", async () => {
    const toasts = connected();
    const task = held();
    const done = toasts.act(task.run, "delete the post");
    task.fail();
    await done;
    let others = 0;

    toasts.show("Couldn't delete the post.", "error", { label: "Retry", run: () => others++ });
    for (const { id } of toasts.items) toasts.press(id);

    assertEquals([task.calls(), others], [2, 1]);
});

Deno.test("an account change drops every Retry, and a call still running gets none", async () => {
    const toasts = connected();
    const running = held();
    await toasts.act(refuse, "save");
    await toasts.act(unanswered, like("1"));
    const done = toasts.act(running.run, "vote");

    toasts.forgetTasks();
    const after = messages(toasts);
    running.fail();
    await done;

    assertEquals(after, []);
    assertEquals(
        toasts.items.map(({ message, action }) => [message, action]),
        [["Couldn't vote.", undefined]],
    );
});

Deno.test("after an account change the connection toast stays if the server was unreached", async () => {
    const toasts = connected();
    const task = held();
    const done = toasts.act(task.run, "save");
    task.fail(new TypeError("offline"));
    await done;
    toasts.unreached();

    toasts.forgetTasks();
    press(toasts);
    await settle();

    assertEquals(task.calls(), 1);
    assertEquals(messages(toasts), []);
});

Deno.test("a Retry that fails again reads out what failed", async () => {
    const said: string[] = [];
    const toasts = new Toasts({ announce: (text) => said.push(text) });
    await toasts.act(refuse, "save");

    press(toasts);
    await settle();

    assertEquals(said, ["Retrying…", "Couldn't save."]);
});
