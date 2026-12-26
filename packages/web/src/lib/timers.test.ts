import { assertRejects } from "@std/assert";
import { within } from "./timers.ts";

Deno.test("within passes on a rejection that comes in time", async () => {
    await assertRejects(() => within(Promise.reject(new Error("offline")), 1000), Error, "offline");
});
