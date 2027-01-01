import { assertEquals } from "@std/assert";
import { settle } from "../live/testing.ts";
import { failedToLoad } from "./failed-to-load.ts";

Deno.test("a Retry asks again unless what asked for it has gone since the failure", async () => {
    const asked: string[] = [];
    const failing = (name: string, isConnected: boolean) => {
        const opener = { isConnected, focus: () => {} };
        let run = () => {};
        failedToLoad({
            failure: "Couldn’t open it",
            load: () => Promise.resolve(),
            opener: opener as unknown as Element,
            again: () => asked.push(name),
            toasts: { show: (_text, _kind, action) => (run = action?.run ?? run, 1) },
        });

        return { opener, run };
    };
    const there = failing("there", true);
    const left = failing("left", true);
    const goneBefore = failing("gone before", false);

    left.opener.isConnected = false;
    for (const { run } of [there, left, goneBefore]) run();
    await settle();

    assertEquals(asked, ["there", "gone before"]);
});
