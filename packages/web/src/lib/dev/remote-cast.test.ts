import { assertEquals, assertRejects } from "@std/assert";
import { signInThrough, throughControl } from "./remote-cast.ts";

/** A `fetch` that records what it is asked and answers `answer`. */
const recording = (answer: () => Response) => {
    const asked: Request[] = [];
    const fetchPage: typeof fetch = (input, init) => {
        asked.push(new Request(input, init));

        return Promise.resolve(answer());
    };

    return { fetchPage, asked };
};

Deno.test("a request to the second instance goes to the control server with its method, headers and body", async () => {
    const { fetchPage, asked } = recording(() => new Response(null, { status: 204 }));

    await throughControl("http://control.test:1", fetchPage)(
        "https://remote.test/api/v1/statuses?a=1",
        {
            method: "POST",
            headers: { authorization: "Bearer t", "content-type": "application/json" },
            body: '{"status":"hi"}',
        },
    );

    assertEquals(asked.length, 1);
    assertEquals(asked[0].url, "http://control.test:1/remote/api/v1/statuses?a=1");
    assertEquals(asked[0].method, "POST");
    assertEquals(asked[0].headers.get("authorization"), "Bearer t");
    assertEquals(await asked[0].text(), '{"status":"hi"}');
});

Deno.test("a HEAD has no body and a redirect is left to the caller", async () => {
    const { fetchPage, asked } = recording(() => new Response());

    await throughControl("http://control.test:1", fetchPage)("https://remote.test/x", {
        method: "HEAD",
        redirect: "manual",
    });

    assertEquals(asked[0].method, "HEAD");
    assertEquals(asked[0].redirect, "manual");
});

Deno.test("a request to any other origin is refused", async () => {
    const { fetchPage, asked } = recording(() => new Response());

    await assertRejects(
        () => throughControl("http://control.test:1", fetchPage)("https://elsewhere.test/x"),
        TypeError,
    );
    assertEquals(asked, []);
});

Deno.test("a sign-in asks the control server for the token of the user", async () => {
    const { fetchPage, asked } = recording(() => Response.json({ token: "abc" }));

    const token = await signInThrough("http://control.test:1", fetchPage)("a/b c");

    assertEquals(token, "abc");
    assertEquals(asked[0].url, "http://control.test:1/token/a%2Fb%20c");
    assertEquals(asked[0].method, "POST");
});

Deno.test("a sign-in the control server refuses says why", async () => {
    const { fetchPage } = recording(() => Response.json({ token: "x" }, { status: 502 }));

    await assertRejects(
        () => signInThrough("http://control.test:1", fetchPage)("ada"),
        Error,
        "couldn't sign ada in",
    );
});
