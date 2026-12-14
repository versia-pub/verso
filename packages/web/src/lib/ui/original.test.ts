import { assertEquals } from "@std/assert";
import { originalUrl } from "./original.ts";

const ORIGIN = "https://verso.test";

Deno.test("there is no original without a url", () => {
    assertEquals(originalUrl(null, ORIGIN), undefined);
    assertEquals(originalUrl(undefined, ORIGIN), undefined);
    assertEquals(originalUrl("", ORIGIN), undefined);
});

Deno.test("a url on this origin is not an original, whatever its path", () => {
    assertEquals(originalUrl("https://verso.test/@a", ORIGIN), undefined);
    assertEquals(originalUrl("https://verso.test/@a@b.test/1?x=1#y", ORIGIN), undefined);
    assertEquals(originalUrl("https://VERSO.test/@a", ORIGIN), undefined);
    assertEquals(originalUrl("https://verso.test/@a", `${ORIGIN}/`), undefined);
});

Deno.test("a url on another host, port or scheme is an original", () => {
    assertEquals(originalUrl("https://remote.test/@a", ORIGIN), "https://remote.test/@a");
    assertEquals(originalUrl("https://verso.test:1234/@a", ORIGIN), "https://verso.test:1234/@a");
    assertEquals(originalUrl("http://verso.test/@a", ORIGIN), "http://verso.test/@a");
});

Deno.test("the original keeps its query, fragment and non-ASCII parts unchanged", () => {
    const url = "https://remote.test/@a/1?x=1&y=%F0%9F%98%80#top";

    assertEquals(originalUrl(url, ORIGIN), url);
    assertEquals(originalUrl("https://bücher.example/@ü", ORIGIN), "https://bücher.example/@ü");
});

Deno.test("only a web url is an original", () => {
    assertEquals(originalUrl("javascript:alert(1)", ORIGIN), undefined);
    assertEquals(originalUrl("mailto:a@remote.test", ORIGIN), undefined);
    assertEquals(originalUrl("data:text/plain,x", ORIGIN), undefined);
});

Deno.test("an explicit default port is the same origin", () => {
    assertEquals(originalUrl("https://x.example:443/@a", "https://x.example"), undefined);
});

Deno.test("a value that is not a url is not an original", () => {
    assertEquals(originalUrl("not a url", ORIGIN), undefined);
    assertEquals(originalUrl("/@a@remote.test", ORIGIN), undefined);
    assertEquals(originalUrl("https://remote.test/@a", "not an origin"), undefined);
});
