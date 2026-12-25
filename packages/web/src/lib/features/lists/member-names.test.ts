import { assertEquals } from "@std/assert";
import { memberLine } from "./member-names.ts";

const parts = (members: readonly string[], more = false): [string, string] => {
    const { named, rest } = memberLine(members, more);

    return [named.map((piece) => piece.type === "name" ? piece.member : piece.text).join(""), rest];
};

const line = (members: readonly string[], more = false): string => parts(members, more).join("");

const people = (count: number): string[] => Array.from({ length: count }, (_, n) => `P${n + 1}`);

Deno.test("says a list with nobody in it has no members yet", () => {
    assertEquals(line([]), "No members yet");
});

Deno.test("names up to three members, without a comma before the and", () => {
    assertEquals(line(["Lino"]), "Lino");
    assertEquals(line(["Lino", "Noor"]), "Lino and Noor");
    assertEquals(line(["Lino", "Noor", "Ada"]), "Lino, Noor and Ada");
});

Deno.test("counts the members after the third", () => {
    assertEquals(line(people(4)), "P1, P2, P3 and 1 other");
    assertEquals(line(people(14)), "P1, P2, P3 and 11 others");
    assertEquals(line(people(40)), "P1, P2, P3 and 37 others");
});

Deno.test("gives no number when there are more members than were fetched", () => {
    assertEquals(line(people(40), true), "P1, P2, P3 and others");
    assertEquals(line(["Lino"], true), "Lino and others");
});

Deno.test("splits off what counts the others, with the and before it", () => {
    assertEquals(parts(people(14)), ["P1, P2, P3", " and 11 others"]);
    assertEquals(parts(["Lino"], true), ["Lino", " and others"]);
    assertEquals(parts(["Lino", "Noor"]), ["Lino and Noor", ""]);
    assertEquals(parts([]), ["No members yet", ""]);
});

Deno.test("keeps each member apart from the text, even one whose name reads like it", () => {
    const { named } = memberLine(["and", "others", ", "], false);

    assertEquals(named.map((piece) => piece.type), ["name", "text", "name", "text", "name"]);
});
