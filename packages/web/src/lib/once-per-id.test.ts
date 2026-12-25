import { assertEquals, assertRejects } from "@std/assert";
import { oncePerId } from "./once-per-id.ts";

/** A wrapped function whose calls stay open until the test settles them. */
const wrapped = () => {
    const calls: (PromiseWithResolvers<void> & { id: string })[] = [];
    const run = oncePerId((id) => {
        const call = { id, ...Promise.withResolvers<void>() };
        calls.push(call);

        return call.promise;
    });

    return { run, calls };
};

Deno.test("the function is called in the same tick, so a click can still write", () => {
    const { run, calls } = wrapped();

    void run("1");

    assertEquals(calls.length, 1);
    calls[0].resolve();
});

Deno.test("a call for one id doesn't block a call for another", async () => {
    const { run, calls } = wrapped();

    const both = [run("1"), run("2")];
    for (const call of calls) call.resolve();
    await Promise.all(both);

    assertEquals(calls.map(({ id }) => id), ["1", "2"]);
});

Deno.test("a call that fails rejects, and can be made again", async () => {
    const { run, calls } = wrapped();

    const failed = run("1");
    calls[0].reject(new Error("offline"));
    await assertRejects(() => failed, Error, "offline");
    const again = run("1");
    calls[1]?.resolve();
    await again;

    assertEquals(calls.length, 2);
});
