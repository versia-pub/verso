import { assertEquals } from "@std/assert";
import { viewerLanguage } from "./languages.ts";

Deno.test("the lang parameter wins over Accept-Language", () => {
    assertEquals(viewerLanguage("de", "fr, en;q=0.5"), "de");
});

Deno.test("Accept-Language is read by weight, earlier first when equal", () => {
    assertEquals(viewerLanguage(undefined, "fr;q=0.5, en;q=0.9, de;q=0.9"), "en");
    assertEquals(viewerLanguage(undefined, "de, fr"), "de");
    assertEquals(viewerLanguage(undefined, "en;q=0.8, fr"), "fr");
});

Deno.test("a blank lang falls back to Accept-Language, and lang is trimmed", () => {
    assertEquals(viewerLanguage(" ", "de"), "de");
    assertEquals(viewerLanguage(" fr ", undefined), "fr");
});

Deno.test("wildcards, weight 0 and malformed tags are ignored", () => {
    assertEquals(viewerLanguage(undefined, "*, fr;q=0, en;q=0.1"), "en");
    assertEquals(viewerLanguage(undefined, "*"), null);
    assertEquals(viewerLanguage(undefined, "fr;q=0"), null);
    assertEquals(viewerLanguage(undefined, ""), null);
    assertEquals(viewerLanguage(undefined, "!!!, ;q=1, en;q=x, de;q=2"), null);
    assertEquals(viewerLanguage("", undefined), null);
    assertEquals(viewerLanguage(undefined, undefined), null);
});

Deno.test("a region is cut off, and the language lowered", () => {
    assertEquals(viewerLanguage("en-US", undefined), "en");
    assertEquals(viewerLanguage("pt_BR", undefined), "pt");
    assertEquals(viewerLanguage(undefined, "ZH-Hant-TW"), "zh");
});
