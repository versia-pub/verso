import { assertEquals } from "@std/assert";
import { createTestContext } from "../testing/context.ts";
import { instanceGauges } from "./metrics.ts";
import { addFailure, setParkedUntil } from "./reachability_queries.ts";
import { createInstance } from "./testing.ts";

Deno.test("the instance gauges count parked and unreachable instances", async () => {
    await using test = await createTestContext();
    await createInstance(test.ctx, "b.example");
    await createInstance(test.ctx, "c.example");
    await createInstance(test.ctx, "d.example");
    await addFailure(test.ctx, "b.example");
    await addFailure(test.ctx, "c.example");
    await setParkedUntil(test.ctx, "b.example", new Date(test.clock.now().getTime() + 1));
    await setParkedUntil(test.ctx, "d.example", test.clock.now());

    const gauges = await instanceGauges(test.ctx, test.clock.now());

    assertEquals(gauges.map((gauge) => [gauge.name, gauge.samples]), [
        ["verso_instances_parked", [{ value: 1 }]],
        ["verso_instances_unreachable", [{ value: 2 }]],
    ]);
});
