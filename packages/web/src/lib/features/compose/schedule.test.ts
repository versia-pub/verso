import { assert, assertEquals } from "@std/assert";
import {
    formatScheduled,
    fromLocalInput,
    SCHEDULE_LEAD_MS,
    scheduleProblem,
    toLocalInput,
} from "./schedule.ts";

const now = new Date("2026-12-08T12:00:00Z");
const at = (ms: number): string => new Date(now.getTime() + ms).toISOString();

Deno.test("a time less than the lead ahead, or past, is too soon", () => {
    assertEquals(scheduleProblem(at(SCHEDULE_LEAD_MS - 1), now), "soon");
    assertEquals(scheduleProblem(at(-60_000), now), "soon");
});

Deno.test("no time, or one at least the lead ahead, has no problem", () => {
    assertEquals(scheduleProblem(null, now), undefined);
    assertEquals(scheduleProblem(at(SCHEDULE_LEAD_MS), now), undefined);
});

Deno.test("a local input value is the local time of the date", () => {
    const local = new Date(2026, 11, 9, 14, 5);

    assertEquals(toLocalInput(local.toISOString()), "2026-12-09T14:05");
    assertEquals(fromLocalInput("2026-12-09T14:05"), local.toISOString());
    assertEquals(fromLocalInput(toLocalInput(local.toISOString())), local.toISOString());
});

Deno.test("an empty or invalid input value has no date", () => {
    assertEquals(fromLocalInput(""), null);
    assertEquals(fromLocalInput("soon"), null);
});

Deno.test("a scheduled time shows its day and time", () => {
    const text = formatScheduled(new Date(2026, 11, 9, 14, 30).toISOString(), "en-GB");

    assert(text.includes("9 Dec"), text);
    assert(text.includes("14:30"), text);
});

Deno.test("the lead is five minutes", () => {
    assertEquals(scheduleProblem(at(299_999), now), "soon");
    assertEquals(scheduleProblem(at(300_000), now), undefined);
});

Deno.test("a scheduled time shows its weekday", () => {
    const text = formatScheduled(new Date(2026, 11, 9, 14, 30).toISOString(), "en-GB");

    assert(text.includes("Wed"), text);
});
