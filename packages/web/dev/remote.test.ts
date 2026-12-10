import { assertEquals, assertRejects } from "@std/assert";
import { visitWith } from "./remote.ts";

/** A `fetch` that answers from `pages` by URL, and records the cookies it was sent. */
const pagesOf = (pages: Record<string, Response>) => {
    const cookies: (string | null)[] = [];
    const fetchPage: typeof fetch = (input, init) => {
        const request = new Request(input, init);
        cookies.push(request.headers.get("cookie"));

        return Promise.resolve(pages[request.url] ?? new Response(null, { status: 404 }));
    };

    return { fetchPage, cookies };
};

const redirect = (to: string, cookie?: string): Response =>
    new Response(null, {
        status: 302,
        headers: cookie === undefined
            ? { location: to }
            : [["location", to], ["set-cookie", cookie]],
    });

Deno.test("a visit follows redirects, sends the cookies they set, and gives where it ended", async () => {
    const { fetchPage, cookies } = pagesOf({
        "https://a.test/one": redirect("/two", "flow=abc; Path=/; HttpOnly"),
        "https://a.test/two": redirect("https://b.test/three"),
        "https://b.test/three": new Response("done"),
    });

    const ended = await visitWith(fetchPage)(new URL("https://a.test/one"));

    assertEquals(ended, "https://b.test/three");
    assertEquals(cookies, [null, "flow=abc", "flow=abc"]);
});

Deno.test("a cookie that is cleared is no longer sent", async () => {
    const { fetchPage, cookies } = pagesOf({
        "https://a.test/one": redirect("/two", "flow=abc; Path=/"),
        "https://a.test/two": redirect("/three", "flow=; Max-Age=0; Path=/"),
        "https://a.test/three": new Response("done"),
    });

    await visitWith(fetchPage)(new URL("https://a.test/one"));

    assertEquals(cookies, [null, "flow=abc", null]);
});

Deno.test("a visit gives up on a loop of redirects", async () => {
    const { fetchPage } = pagesOf({ "https://a.test/": redirect("/") });

    await assertRejects(
        () => visitWith(fetchPage)(new URL("https://a.test/")),
        Error,
        "redirected",
    );
});
