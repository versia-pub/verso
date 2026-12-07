import { assertEquals, assertMatch } from "@std/assert";
import { fullTime, postedLabel, relativeTime, remaining } from "./time.ts";

const now = new Date("2026-06-15T12:00:00.000Z");
const ago = (ms: number): string => new Date(now.getTime() - ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

Deno.test("an age under a minute is now, even for a time in the future", () => {
    assertEquals(relativeTime(ago(0), now), "now");
    assertEquals(relativeTime(ago(59_999), now), "now");
    assertEquals(relativeTime(ago(-5 * MINUTE), now), "now");
});

Deno.test("an age is shown in its largest whole unit", () => {
    assertEquals(relativeTime(ago(MINUTE), now), "1m");
    assertEquals(relativeTime(ago(59 * MINUTE + 59_000), now), "59m");
    assertEquals(relativeTime(ago(HOUR), now), "1h");
    assertEquals(relativeTime(ago(23 * HOUR + 59 * MINUTE), now), "23h");
    assertEquals(relativeTime(ago(DAY), now), "1d");
    assertEquals(relativeTime(ago(6 * DAY + 23 * HOUR), now), "6d");
});

Deno.test("a week or more is a short date, with the year only if it isn't this one", () => {
    assertMatch(relativeTime("2026-03-15T12:00:00.000Z", now, "en-US"), /^Mar 1[45]$/);
    assertMatch(relativeTime("2025-03-15T12:00:00.000Z", now, "en-US"), /^Mar 1[45], 2025$/);
    assertMatch(relativeTime(ago(7 * DAY), now, "en-US"), /^Jun \d$/);
});

Deno.test("the full time has a date and a time", () => {
    assertMatch(fullTime("2026-03-15T12:00:00.000Z", "en-US"), /^Mar 1[45], 2026, \d{1,2}:\d{2}/);
});

Deno.test("what is left is in its largest whole unit, and at least a minute", () => {
    const left = (ms: number): string => remaining(new Date(now.getTime() + ms).toISOString(), now);

    assertEquals(left(30_000), "1m");
    assertEquals(left(-HOUR), "1m");
    assertEquals(left(90 * MINUTE), "1h");
    assertEquals(left(2 * DAY + HOUR), "2d");
});

Deno.test("a link to a status is named by its age and its full time", () => {
    const iso = ago(5 * MINUTE);

    assertEquals(postedLabel(iso, now, "en-US"), `5m, posted ${fullTime(iso, "en-US")}`);
});

Deno.test("a date over a week old is shown in the locale's short form", () => {
    const iso = "2026-03-15T12:00:00.000Z";

    assertEquals(relativeTime(iso, now, "de"), "15. März");
    assertEquals(postedLabel(iso, now, "de"), `15. März, posted ${fullTime(iso, "de")}`);
});
