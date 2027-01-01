import { assertEquals } from "@std/assert";
import type { Rule } from "../../api/mod.ts";
import { ruleIn, versoVersion } from "./about.ts";

const rule: Rule = {
    id: "1",
    text: "Add alt text.",
    hint: "Ask if unsure.",
    translations: {
        fr: { text: "Décrivez les images.", hint: "Demandez." },
        "pt-BR": { text: "Descreva as imagens.", hint: "" },
        de: { text: "Bilder beschreiben.", hint: "Frag nach." },
    },
};

const own = { text: "Add alt text.", hint: "Ask if unsure." };
const french = { text: "Décrivez les images.", hint: "Demandez.", lang: "fr" };

Deno.test("a rule is translated for a language with a region", () => {
    assertEquals(ruleIn(rule, ["fr-CA"]), french);
});

Deno.test("a rule's translation is found whatever the case of the language code", () => {
    assertEquals(ruleIn(rule, ["FR"]), french);
    assertEquals(ruleIn(rule, ["pt-br"]).text, "Descreva as imagens.");
});

Deno.test("a rule is in the first of the reader's languages it has", () => {
    assertEquals(ruleIn(rule, ["nl", "de", "fr"]).lang, "de");
    assertEquals(ruleIn(rule, ["fr", "de"]).lang, "fr");
    assertEquals(ruleIn(rule, ["fr", "en"]), french);
});

Deno.test("a reader who has English before a translation gets the rule's own words", () => {
    assertEquals(ruleIn(rule, ["en-GB", "fr"]), own);
    assertEquals(ruleIn(rule, ["en", "fr"]), own);
});

Deno.test("a rule without a translation for the reader is in its own words", () => {
    assertEquals(ruleIn({ ...rule, translations: {} }, ["fr"]), own);
    assertEquals(ruleIn(rule, ["nl"]), own);
});

Deno.test("a translation without a hint doesn't borrow the rule's own", () => {
    assertEquals(ruleIn(rule, ["pt-BR"]).hint, "");
});

Deno.test("the version names Verso's own, or nothing for another form", () => {
    assertEquals(versoVersion("4.7.0 (compatible; Verso 2026.11-dev)"), "Verso 2026.11-dev");
    assertEquals(versoVersion("4.7.0"), undefined);
    assertEquals(versoVersion("4.7.0 (compatible; Akkoma 3.0)"), undefined);
});
