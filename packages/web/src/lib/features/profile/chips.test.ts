import { assertEquals } from "@std/assert";
import {
    birthdayText,
    differenceText,
    offsetMinutes,
    profileChips,
    pronounsOf,
    timezoneChip,
} from "./chips.ts";

const noon = new Date("2026-01-15T12:00:00Z");
const context = { language: "en-GB", now: new Date("2026-01-15T13:32:00Z"), viewerZone: "UTC" };

Deno.test("no pronouns, or only blank ones, give nothing", () => {
    assertEquals(pronounsOf({}, "en"), undefined);
    assertEquals(pronounsOf({ en: "  ", fr: "" }, "en"), undefined);
});

Deno.test("the only pronouns are shown whatever the viewer's language", () => {
    assertEquals(pronounsOf({ de: "sie/ihr" }, "en-US"), "sie/ihr");
});

Deno.test("the pronouns of the viewer's language win, by tag then by primary language", () => {
    const pronouns = { fr: "elle", "en-GB": "they/them", en: "she/her" };

    assertEquals(pronounsOf(pronouns, "en-GB"), "they/them");
    assertEquals(pronounsOf(pronouns, "EN-gb"), "they/them");
    assertEquals(pronounsOf(pronouns, "en-AU"), "she/her");
    assertEquals(pronounsOf({ "en-GB": "they/them", fr: "elle" }, "en-US"), "they/them");
});

Deno.test("pronouns fall back to the first with a value when none match", () => {
    assertEquals(pronounsOf({ de: " ", fr: "elle", ja: "彼女" }, "en"), "elle");
    assertEquals(pronounsOf({ fr: "elle" }, ""), "elle");
});

Deno.test("pronouns of a variant of the viewer's primary language win over the first", () => {
    assertEquals(pronounsOf({ "en-GB": "x", fr: "y" }, "en-AU"), "x");
    assertEquals(pronounsOf({ fr: "y", "en-GB": "x" }, "en-AU"), "x");
});

Deno.test("a birthday shows the day and month in the viewer's locale and never the year", () => {
    assertEquals(birthdayText("2000-05-12", "en-GB"), "12 May");
    assertEquals(birthdayText("2000-05-12", "en-US"), "May 12");
    assertEquals(birthdayText("--05-12", "en-GB"), "12 May");
    assertEquals(birthdayText("2000-12-31", "en-GB"), "31 December");
});

Deno.test("a birthday of the 29th of February is real without a year or in a leap year", () => {
    assertEquals(birthdayText("--02-29", "en-GB"), "29 February");
    assertEquals(birthdayText("2000-02-29", "en-GB"), "29 February");
    assertEquals(birthdayText("1900-02-29", "en-GB"), undefined);
    assertEquals(birthdayText("2001-02-29", "en-GB"), undefined);
});

Deno.test("a malformed birthday gives nothing", () => {
    for (
        const birthday of [
            null,
            "",
            "tomorrow",
            "2000-13-01",
            "2000-00-10",
            "2000-04-31",
            "--04-00",
            "-05-12",
            "20000-05-12",
            "2000-5-12",
            "2000-05-12T00:00:00Z",
        ]
    ) assertEquals(birthdayText(birthday, "en-GB"), undefined, String(birthday));
});

Deno.test("the offset of a zone is its minutes ahead of UTC, with half and three quarter hours", () => {
    assertEquals(offsetMinutes("UTC", noon), 0);
    assertEquals(offsetMinutes("Europe/Amsterdam", noon), 60);
    assertEquals(offsetMinutes("Asia/Kolkata", noon), 330);
    assertEquals(offsetMinutes("Asia/Kathmandu", noon), 345);
    assertEquals(offsetMinutes("America/New_York", noon), -300);
});

Deno.test("the offset of a zone follows its daylight saving at the time asked", () => {
    const summer = new Date("2026-07-15T12:00:00.789Z");

    assertEquals(offsetMinutes("Europe/Amsterdam", summer), 120);
    assertEquals(offsetMinutes("America/New_York", summer), -240);
});

Deno.test("a name that is not a zone has no offset", () => {
    assertEquals(offsetMinutes("Nowhere/Bad", noon), undefined);
    assertEquals(offsetMinutes("", noon), undefined);
});

Deno.test("a difference says how far ahead or behind in hours and minutes", () => {
    assertEquals(differenceText(0), "same time as you");
    assertEquals(differenceText(60), "1 h ahead of you");
    assertEquals(differenceText(-120), "2 h behind you");
    assertEquals(differenceText(150), "2 h 30 min ahead of you");
    assertEquals(differenceText(-45), "45 min behind you");
    assertEquals(differenceText(345), "5 h 45 min ahead of you");
});

Deno.test("a time zone chip has the time there and how far it is from the viewer", () => {
    assertEquals(timezoneChip("Europe/Amsterdam", context), {
        kind: "timezone",
        text: "14:32",
        detail: "Europe/Amsterdam · 1 h ahead of you",
    });
    assertEquals(timezoneChip("UTC", context).detail, "UTC · same time as you");
    assertEquals(
        timezoneChip("America/New_York", context).detail,
        "America/New_York · 5 h behind you",
    );
    assertEquals(timezoneChip("Asia/Kolkata", context), {
        kind: "timezone",
        text: "19:02",
        detail: "Asia/Kolkata · 5 h 30 min ahead of you",
    });
    assertEquals(
        timezoneChip("Asia/Kathmandu", context).detail,
        "Asia/Kathmandu · 5 h 45 min ahead of you",
    );
});

Deno.test("the difference of two zones is the one at the time, where only one has changed its clocks", () => {
    // The US changed on 8 March 2026 and Europe on 29 March.
    const between = {
        ...context,
        now: new Date("2026-03-15T12:00:00Z"),
        viewerZone: "America/New_York",
    };
    const after = {
        ...context,
        now: new Date("2026-04-15T12:00:00Z"),
        viewerZone: "America/New_York",
    };

    assertEquals(
        timezoneChip("Europe/Amsterdam", between).detail?.endsWith("5 h ahead of you"),
        true,
    );
    assertEquals(
        timezoneChip("Europe/Amsterdam", after).detail?.endsWith("6 h ahead of you"),
        true,
    );
});

Deno.test("a zone that is not one shows just its name, and an unknown viewer zone just the time and name", () => {
    assertEquals(timezoneChip(" Nowhere/Bad ", context), { kind: "timezone", text: "Nowhere/Bad" });
    assertEquals(
        timezoneChip("Europe/Amsterdam", { ...context, viewerZone: "Nope" }).detail,
        "Europe/Amsterdam",
    );
});

Deno.test("an account without any fact has no chips, and blank ones are left out", () => {
    const none = { pronouns: {}, birthday: null, location: null, timezone: null };

    assertEquals(profileChips(none, context), []);
    assertEquals(profileChips({ ...none, location: "  ", timezone: "" }, context), []);
});

Deno.test("the chips come in order, with text of any script kept as it is", () => {
    const chips = profileChips({
        pronouns: { en: "she/her" },
        birthday: "--02-29",
        location: "مدينة 🏳️‍🌈\nsecond line",
        timezone: "Europe/Amsterdam",
    }, context);

    assertEquals(chips.map((chip) => chip.kind), ["pronouns", "birthday", "location", "timezone"]);
    assertEquals(chips[2].text, "مدينة 🏳️‍🌈\nsecond line");
    assertEquals(chips[1].text, "29 February");
});

Deno.test("a blank time zone gives no time zone chip", () => {
    const chips = profileChips(
        { pronouns: {}, birthday: null, location: null, timezone: "   " },
        context,
    );

    assertEquals(chips, []);
});
