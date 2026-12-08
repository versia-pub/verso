import { assertEquals, assertRejects } from "@std/assert";
import { createLanguageLoader, languageName, languageOptions } from "./languages.ts";

const all = [
    { code: "fr", name: "French" },
    { code: "de", name: "German" },
    { code: "en", name: "English" },
    { code: "not a code", name: "Made Up" },
];

Deno.test("suggested languages keep their order and the rest are sorted by name", () => {
    const { suggested, others } = languageOptions(all, ["fr", "en"], "en");

    assertEquals(suggested.map((option) => option.code), ["fr", "en"]);
    assertEquals(others.map((option) => option.code), ["de", "not a code"]);
});

Deno.test("suggested codes that are empty, repeated or unknown are dropped", () => {
    const { suggested, others } = languageOptions(all, ["", "en", "en", "zz"], "en");

    assertEquals(suggested.map((option) => option.code), ["en"]);
    assertEquals(others.length, 3);
});

Deno.test("names come from the locale, and from the server when it has none", () => {
    const { others } = languageOptions(all, [], "de");

    assertEquals(others.find((option) => option.code === "fr")?.name, "Französisch");
    assertEquals(others.find((option) => option.code === "not a code")?.name, "Made Up");
});

Deno.test("the languages are requested once", async () => {
    let calls = 0;
    const api = { languages: () => (calls++, Promise.resolve(all)) };
    const load = createLanguageLoader();

    await load(api);
    const again = await load(api);

    assertEquals(again, all);
    assertEquals(calls, 1);
});

Deno.test("a failed request is tried again", async () => {
    let calls = 0;
    const api = {
        languages: () =>
            ++calls === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(all),
    };
    const load = createLanguageLoader();

    await assertRejects(() => load(api), Error, "offline");

    assertEquals(await load(api), all);
});

Deno.test("a language's name comes from the locale, or is the fallback when it has none", () => {
    assertEquals(languageName("fr", "de"), "Französisch");
    assertEquals(languageName("fr", "de", "French"), "Französisch");
    assertEquals(languageName("not a code", "en"), "not a code");
    assertEquals(languageName("not a code", "en", "Made Up"), "Made Up");
});

Deno.test("a code the locale doesn't know takes the server's name", () => {
    assertEquals(languageName("zz", "en", "Zed"), "Zed");
});

Deno.test("the other languages are sorted by name, not by the order given", () => {
    const { others } = languageOptions(
        [{ code: "zu", name: "Zulu" }, { code: "af", name: "Afrikaans" }],
        [],
        "en",
    );

    assertEquals(others.map((option) => option.code), ["af", "zu"]);
});
