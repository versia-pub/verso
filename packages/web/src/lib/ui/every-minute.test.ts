import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { everyMinute } from "./every-minute.ts";

Deno.test("the time is told every minute until stopped", () => {
    using time = new FakeTime(0);
    const told: number[] = [];

    const stop = everyMinute((now) => told.push(now.getTime()));
    time.tick(59_999);
    assertEquals(told, []);
    time.tick(60_001);
    stop();
    time.tick(60_000);

    assertEquals(told, [60_000, 120_000]);
});
