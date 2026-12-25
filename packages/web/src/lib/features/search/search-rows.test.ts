import { assertEquals } from "@std/assert";
import { account } from "../../../../../client-api/testing.ts";
import { tag as tagOf } from "../../api/testing.ts";
import { quoted } from "../../ui/status/plain-text.ts";
import { readText } from "./query.ts";
import { countsText, highlightedRow, movedRow, rowsOf, searchList } from "./search-rows.ts";

const tag = tagOf();

const found = (text: string) => readText(text, "https://social.example", "social.example");

const suggestions = (q: string, people = [account], tags = [tag]) => ({ for: q, people, tags });

const nothing = (q: string) => suggestions(q, [], []);

const idsOf = (list: ReturnType<typeof searchList>): string[] => rowsOf(list).map(({ id }) => id);

Deno.test("a blank field has no rows and no note", () => {
    const list = searchList(found("  "), undefined, true);

    assertEquals(rowsOf(list), []);
    assertEquals(list.note, undefined);
});

Deno.test("people, then tags, then the search itself, each with where it goes", () => {
    const list = searchList(found("lino"), suggestions("lino"), true);

    assertEquals(
        rowsOf(list).map(({ kind, href }) => [kind, href]),
        [
            ["person", `/@${account.acct}`],
            ["tag", "/tags/linocut"],
            ["search", "/explore/search?q=lino"],
        ],
    );
    assertEquals(
        list.last?.kind === "search" && list.last.label,
        `Search posts for ${quoted("lino")}`,
    );
});

Deno.test("a visitor searches for the text, not for posts", () => {
    for (const text of ["lino", "mira@tiny.garden", "https://tiny.garden/notes/1"]) {
        const { last } = searchList(found(text), undefined, false);

        assertEquals(last?.kind === "search" && last.label, `Search for ${quoted(text)}`);
    }
});

Deno.test("an address is looked up on its server, under the person once found", () => {
    const list = searchList(
        found("@mira@tiny.garden"),
        suggestions("@mira@tiny.garden", [account], []),
        true,
    );

    assertEquals(idsOf(list), [`person-${account.id}`, "last"]);
    assertEquals(list.last?.kind === "lookup" && list.last.host, "tiny.garden");
});

Deno.test("an address that isn't known is one row, with no note", () => {
    const list = searchList(found("mira@tiny.garden"), nothing("mira@tiny.garden"), true);

    assertEquals(idsOf(list), ["last"]);
    assertEquals(list.note, undefined);
});

Deno.test("a link is looked up, and one to this server is opened", () => {
    const link = searchList(found("https://tiny.garden/notes/1"), suggestions("x"), true);
    const page = searchList(found("https://social.example/tags/a"), suggestions("x"), false);

    assertEquals(rowsOf(link).map(({ kind }) => kind), ["lookup"]);
    assertEquals(rowsOf(page).map(({ kind, href }) => [kind, href]), [["page", "/tags/a"]]);
});

Deno.test("a search that found nothing says so, naming the text it was for", () => {
    const done = searchList(found("zzyx"), nothing("zzyx"), true);
    const typedOn = searchList(found("zzyxx"), nothing("zzyx"), true);
    const unfinished = searchList(found("zzyx"), undefined, true);

    assertEquals(done.note, `No people or tags match ${quoted("zzyx")}.`);
    assertEquals(typedOn.note, `No people or tags match ${quoted("zzyx")}.`);
    assertEquals(unfinished.note, undefined);
});

Deno.test("a search that found only people or only tags has no note", () => {
    for (const some of [suggestions("lino", [account], []), suggestions("lino", [], [tag])]) {
        assertEquals(searchList(found("lino"), some, true).note, undefined);
    }
});

Deno.test("a visitor is told how many characters find people, until they have typed them", () => {
    assertEquals(
        searchList(found("@lino"), nothing("@lino"), false).note,
        `No tags match ${quoted("@lino")}. Type 5 characters to find people.`,
    );
    assertEquals(
        searchList(found("linoc"), nothing("linoc"), false).note,
        `No people or tags match ${quoted("linoc")}.`,
    );
});

Deno.test("the last row is highlighted unless the chosen one is there", () => {
    const rows = rowsOf(searchList(found("lino"), suggestions("lino"), true));

    assertEquals(highlightedRow(rows, undefined)?.id, "last");
    assertEquals(highlightedRow(rows, "tag-linocut")?.id, "tag-linocut");
    assertEquals(highlightedRow(rows, "tag-gone")?.id, "last");
    assertEquals(highlightedRow([], undefined), undefined);
});

Deno.test("Up and Down move from the highlighted row and wrap, and no other key does", () => {
    const rows = rowsOf(searchList(found("lino"), suggestions("lino"), true));

    assertEquals(movedRow(rows, undefined, "ArrowDown"), `person-${account.id}`);
    assertEquals(movedRow(rows, undefined, "ArrowUp"), "tag-linocut");
    assertEquals(movedRow(rows, `person-${account.id}`, "ArrowUp"), "last");
    assertEquals(movedRow(rows, undefined, "Home"), undefined);
    assertEquals(movedRow(rows, undefined, "End"), undefined);
    assertEquals(movedRow([], undefined, "ArrowDown"), undefined);
});

Deno.test("the counts read out name only what there is", () => {
    const three = [account, account, account];

    assertEquals(countsText(suggestions("a", three, [tag, tag])), "3 people, 2 tags");
    assertEquals(countsText(suggestions("a", [account], [])), "1 person");
    assertEquals(countsText(suggestions("a", [], [tag])), "1 tag");
    assertEquals(countsText(nothing("a")), "No people or tags");
});
