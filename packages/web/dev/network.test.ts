import { assertEquals, assertRejects } from "@std/assert";
import { devNetwork } from "./network.ts";

/** Runs `work` with `fetch` recording what it is asked, and answering 204. */
const recording = async (
    work: (asked: Request[]) => Promise<void>,
): Promise<void> => {
    const real = globalThis.fetch;
    const asked: Request[] = [];
    globalThis.fetch = (input, init) => {
        asked.push(new Request(input, init));
        return Promise.resolve(new Response(null, { status: 204 }));
    };

    try {
        await work(asked);
    } finally {
        globalThis.fetch = real;
    }
};

Deno.test("a request to an instance's domain goes to its port, whatever its scheme", async () => {
    await recording(async (asked) => {
        const network = devNetwork({ "remote.test": 8142 });

        await network("https://remote.test/api/v1/instance?a=1");
        await network(new Request("http://remote.test:8080/health"));

        assertEquals(asked.map((request) => request.url), [
            "http://localhost:8142/api/v1/instance?a=1",
            "http://localhost:8142/health",
        ]);
    });
});

Deno.test("a request keeps its method, headers and body", async () => {
    await recording(async (asked) => {
        const network = devNetwork({ "remote.test": 8142 });

        await network(
            new Request("https://remote.test/inbox", {
                method: "POST",
                headers: { "versia-signature": "abc" },
                body: "hello",
            }),
        );

        assertEquals(asked[0].method, "POST");
        assertEquals(asked[0].headers.get("versia-signature"), "abc");
        assertEquals(await asked[0].text(), "hello");
    });
});

Deno.test("a request to another host is refused", async () => {
    await recording(async (asked) => {
        await assertRejects(
            () => devNetwork({ "remote.test": 8142 })("https://example.com/"),
            TypeError,
            "example.com",
        );
        assertEquals(asked, []);
    });
});

Deno.test("a request to an instance's origin host goes to its port too", async () => {
    await recording(async (asked) => {
        await devNetwork({ localhost: 8141 })("http://localhost:5173/accounts/1/avatar.png");

        assertEquals(asked[0].url, "http://localhost:8141/accounts/1/avatar.png");
    });
});

Deno.test("a redirect is left for the caller to follow", async () => {
    await recording(async (asked) => {
        await devNetwork({ "remote.test": 8142 })(
            new Request("https://remote.test/", { redirect: "manual" }),
        );

        assertEquals(asked[0].redirect, "manual");
    });
});
