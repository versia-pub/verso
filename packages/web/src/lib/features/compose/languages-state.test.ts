import { assertEquals, assertStrictEquals } from "@std/assert";
import type { Client, Language } from "../../api/mod.ts";
import { importRunes } from "../../testing/runes.ts";

const { Languages } = await importRunes<typeof import("./languages.svelte.ts")>(
    new URL("./languages.svelte.ts", import.meta.url),
);

const all: Language[] = [
    { code: "de", name: "German" },
    { code: "en", name: "English" },
    { code: "fr", name: "French" },
];

type Setup = {
    current?: string;
    accountLanguage?: string;
    instanceLanguages?: string[];
    client?: Client | null;
    load?: (api: unknown) => Promise<Language[]>;
};

const setup = (
    {
        current = "",
        accountLanguage = "",
        instanceLanguages = [],
        client = { instance: {} } as Client,
        load = () => Promise.resolve(all),
    }: Setup = {},
) => {
    const calls = { load: 0, errors: 0 };
    const languages = new Languages({
        client: () => client ?? undefined,
        current: () => current,
        accountLanguage: () => accountLanguage,
        instanceLanguages: () => instanceLanguages,
        locale: "en",
        onError: () => calls.errors++,
        load: (api) => {
            calls.load++;

            return load(api);
        },
    });
    const codes = () => ({
        suggested: languages.choices.suggested.map(({ code }) => code),
        others: languages.choices.others.map(({ code }) => code),
    });

    return { languages, calls, codes };
};

Deno.test("the account's, the instance's and the draft's languages are suggested", async () => {
    const { languages, codes } = setup({
        current: "de",
        accountLanguage: "fr",
        instanceLanguages: ["en"],
    });

    await languages.load();

    assertEquals(codes(), { suggested: ["fr", "en", "de"], others: [] });
});

Deno.test("the draft's language is listed before the list arrives", async () => {
    const { languages, codes } = setup({ current: "de" });

    assertEquals(codes(), { suggested: ["de"], others: [] });

    await languages.load();

    assertEquals(codes(), { suggested: ["de"], others: ["en", "fr"] });
});

Deno.test("a draft language the list lacks is still listed", async () => {
    const { languages, codes } = setup({ current: "zu" });

    await languages.load();

    assertEquals(codes(), { suggested: ["zu"], others: ["en", "fr", "de"] });
});

Deno.test("a listed draft language Intl can't name keeps the server's name", async () => {
    const { languages } = setup({
        current: "qaa",
        load: () => Promise.resolve([{ code: "qaa", name: "Reserved" }]),
    });

    await languages.load();

    assertEquals(languages.choices.suggested, [{ code: "qaa", name: "Reserved" }]);
});

Deno.test("the default is named after the account's language", () => {
    assertEquals(setup().languages.defaultLabel, "Default");
    assertEquals(setup({ accountLanguage: "fr" }).languages.defaultLabel, "Default (French)");
});

Deno.test("the list is requested once, however often it is asked for", async () => {
    const { languages, calls } = setup();

    await Promise.all([languages.load(), languages.load()]);
    await languages.load();

    assertEquals(calls, { load: 1, errors: 0 });
});

Deno.test("the list comes from the client's instance API", async () => {
    const client = { instance: {} } as Client;
    let asked: unknown;
    const { languages } = setup({
        client,
        load: (api) => {
            asked = api;

            return Promise.resolve(all);
        },
    });

    await languages.load();

    assertStrictEquals(asked, client.instance);
});

Deno.test("a failed request is reported and can be tried again", async () => {
    let fail = true;
    const { languages, calls, codes } = setup({
        load: () => fail ? Promise.reject(new Error("offline")) : Promise.resolve(all),
    });

    await languages.load();
    fail = false;
    await languages.load();

    assertEquals(calls, { load: 2, errors: 1 });
    assertEquals(codes().others, ["en", "fr", "de"]);
});

Deno.test("nothing is requested without a client", async () => {
    const { languages, calls } = setup({ client: null });

    await languages.load();

    assertEquals(calls.load, 0);
});
