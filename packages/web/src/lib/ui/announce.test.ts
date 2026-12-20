import { assertEquals, assertNotEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";

const { announce, announcement } = await importRunes<typeof import("./announce.svelte.ts")>(
    import.meta.resolve("./announce.svelte.ts"),
);

Deno.test("announce sets the text, with an id the empty start doesn't have", () => {
    const start = announcement.current.id;

    announce("Draft deleted.");

    assertEquals(announcement.current.text, "Draft deleted.");
    assertNotEquals(announcement.current.id, start);
});

Deno.test("the same text twice gets a new id", () => {
    announce("Saved");
    const first = announcement.current.id;
    announce("Saved");

    assertEquals(announcement.current.text, "Saved");
    assertNotEquals(announcement.current.id, first);
});
