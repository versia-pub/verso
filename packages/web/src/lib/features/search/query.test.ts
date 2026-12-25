import { assertEquals } from "@std/assert";
import {
    findsPeople,
    lookupOf,
    readText,
    searchHref,
    type SearchText,
    tabOf,
    tagHref,
} from "./query.ts";

const ORIGIN = "https://social.example";

const read = (text: string): SearchText | undefined => readText(text, ORIGIN, "example.org");

const textOf = (q: string): SearchText => ({ kind: "text", q });

const addressOf = (q: string, host: string): SearchText => ({ kind: "address", q, host });

const linkOf = (q: string, host = "tiny.garden"): SearchText => ({ kind: "link", q, host });

Deno.test("blank text is no search", () => {
    assertEquals(read(""), undefined);
    assertEquals(read(" \n\t"), undefined);
});

Deno.test("words are trimmed text, in any script and with emoji", () => {
    assertEquals(read("  lino  "), textOf("lino"));
    assertEquals(read("שלום עולם"), textOf("שלום עולם"));
    assertEquals(read("🌱 garden 👩‍🌾"), textOf("🌱 garden 👩‍🌾"));
});

Deno.test("an address on another server loses its @ and has its host lower-cased", () => {
    const expected = addressOf("Lino@Tiny.Garden", "tiny.garden");

    assertEquals(read("@Lino@Tiny.Garden"), expected);
    assertEquals(read("Lino@Tiny.Garden"), expected);
    assertEquals(read("lino@localhost:8000"), addressOf("lino@localhost:8000", "localhost:8000"));
    assertEquals(read("נועה@מקום.דוגמה"), addressOf("נועה@מקום.דוגמה", "מקום.דוגמה"));
});

Deno.test("what only looks like an address is text", () => {
    const texts = [
        "foo@bar",
        "@lino",
        "lino@localhost",
        "lino@tiny.",
        "lino@tiny..garden",
        "a lino@tiny.garden",
        "lino@tiny garden.example",
        "@@tiny.garden",
        "mailto:lino@tiny.garden",
        "lino@tiny.garden/about",
    ];

    for (const text of texts) assertEquals(read(text), textOf(text), text);
});

Deno.test("an address on this server is text as typed", () => {
    for (const text of ["@lino@SOCIAL.example", "lino@example.org"]) {
        assertEquals(read(text), textOf(text), text);
    }

    assertEquals(readText("lino@example.org", ORIGIN, "Example.ORG"), textOf("lino@example.org"));
});

Deno.test("a link to an account or a post of this server is its page", () => {
    const paths = [
        "/@lino",
        "/@lino@tiny.garden",
        "/@lino/0190-ab_C",
        "/@lino@tiny.garden/12",
        "/tags/garden",
    ];

    for (const path of paths) {
        const q = `${ORIGIN}${path}/?lang=en#top`;

        assertEquals(read(q), { kind: "page", q, path }, path);
    }
    assertEquals(read("http://example.org/@lino"), {
        kind: "page",
        q: "http://example.org/@lino",
        path: "/@lino",
    });
});

Deno.test("any other link to this server is text", () => {
    for (const path of ["", "/", "/settings", "/@lino/1.2", "/tags", "/@"]) {
        assertEquals(read(`${ORIGIN}${path}`), textOf(`${ORIGIN}${path}`), path);
    }
});

Deno.test("a server with a port is this one only on that port", () => {
    const origin = "http://localhost:8637";

    assertEquals(readText("http://localhost:8637/@lino", origin, undefined), {
        kind: "page",
        q: "http://localhost:8637/@lino",
        path: "/@lino",
    });
    assertEquals(
        readText("http://localhost:9999/@lino", origin, undefined),
        addressOf("lino@localhost:9999", "localhost:9999"),
    );
    assertEquals(readText("lino@localhost:8637", origin, undefined), textOf("lino@localhost:8637"));
});

Deno.test("a link to an account of another server is its address", () => {
    const expected = addressOf("lino@tiny.garden", "tiny.garden");

    assertEquals(read("https://tiny.garden/@lino"), expected);
    assertEquals(read("https://Tiny.Garden/@lino/?tab=media"), expected);
    assertEquals(
        read("https://tiny.garden/@lino@Third.Example/"),
        addressOf("lino@Third.Example", "third.example"),
    );
});

Deno.test("a link to a tab of a profile of another server is the account's address", () => {
    for (const tab of ["with_replies", "media", "followers", "following"]) {
        assertEquals(
            read(`https://tiny.garden/@lino/${tab}/`),
            addressOf("lino@tiny.garden", "tiny.garden"),
            tab,
        );
    }
});

Deno.test("a link to a post of another server is its entity URL, on the same port", () => {
    assertEquals(
        read("https://tiny.garden/@lino/0190-ab_C/"),
        linkOf("https://tiny.garden/.versia/v0.7/entities/pub.versia:social/Note/0190-ab_C"),
    );
    assertEquals(
        read("http://localhost:9999/@lino/12?x=1"),
        linkOf(
            "http://localhost:9999/.versia/v0.7/entities/pub.versia:social/Note/12",
            "localhost:9999",
        ),
    );
});

Deno.test("a link to a tag of another server is that tag", () => {
    assertEquals(read("https://tiny.garden/tags/garden/"), textOf("#garden"));
    assertEquals(read("https://tiny.garden/tags/%D7%92%D7%9F"), textOf("#גן"));
    assertEquals(read("https://tiny.garden/tags/100%"), textOf("#100%"));
});

Deno.test("any other link to another server is sent as typed", () => {
    const links = [
        "https://tiny.garden",
        "https://tiny.garden/about",
        "https://tiny.garden/@lino@third.example/12",
        "https://tiny.garden/@lino/1.2",
        "https://tiny.garden/.versia/v0.7/entities/User/1",
        "https://tiny.garden/@lino/posts/12?x=1#y",
    ];

    for (const link of links) assertEquals(read(link), linkOf(link), link);
    assertEquals(read("HTTPS://tiny.garden/About"), linkOf("https://tiny.garden/About"));
});

Deno.test("a host without a scheme, another scheme or a link in a sentence is text", () => {
    const texts = [
        "tiny.garden/@lino",
        "ftp://tiny.garden/@lino",
        "see https://tiny.garden/@lino",
        "https://tiny.garden is down",
        "http://[",
    ];

    for (const text of texts) assertEquals(read(text), textOf(text), text);
});

Deno.test("text is cut to 500 characters without splitting an emoji", () => {
    assertEquals(read("a".repeat(500)), textOf("a".repeat(500)));
    assertEquals(read("a".repeat(501)), textOf("a".repeat(500)));
    assertEquals(read(`${"a".repeat(499)}🌱`), textOf("a".repeat(499)));
});

Deno.test("a visitor's text finds people from five characters, not counting a leading @", () => {
    for (const [q, finds] of [["lino", false], ["@lino", false], ["linoc", true]] as const) {
        assertEquals(findsPeople(textOf(q), false), finds, q);
        assertEquals(findsPeople(textOf(q), true), true, q);
    }

    assertEquals(findsPeople({ kind: "address", q: "a@b" }, false), true);
});

Deno.test("only a signed-in viewer's address is looked up", () => {
    const address: SearchText = { kind: "address", q: "a@b.example", host: "b.example" };

    assertEquals(lookupOf(address, true), address);
    assertEquals(lookupOf(address, false), undefined);
    assertEquals(lookupOf(textOf("lino"), true), undefined);
    assertEquals(lookupOf(linkOf("https://tiny.garden/about"), true), undefined);
});

Deno.test("a tag's href escapes its name", () => {
    assertEquals(tagHref("lino"), "/tags/lino");
    assertEquals(tagHref("café"), "/tags/caf%C3%A9");
});

Deno.test("the results href holds the query and the tab, but none for all", () => {
    assertEquals(searchHref("lino"), "/explore/search?q=lino");
    assertEquals(searchHref("lino", "all"), "/explore/search?q=lino");
    assertEquals(searchHref("a b&#c", "people"), "/explore/search?q=a+b%26%23c&type=people");
});

Deno.test("a type names its tab, and an unknown one is all", () => {
    assertEquals(["people", "posts", "tags"].map(tabOf), ["people", "posts", "tags"]);
    assertEquals([null, "", "all", "accounts", "People"].map(tabOf), [
        "all",
        "all",
        "all",
        "all",
        "all",
    ]);
});
