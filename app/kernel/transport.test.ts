import { assertEquals, assertRejects } from "@std/assert";
import { timedTransport, timeoutSignal, type Transport } from "./transport.ts";

Deno.test("a timed transport gives up on a server that takes too long, but not on others", async () => {
    // Responds at once, or never, but for when the request is given up on.
    const transport: Transport = (request) =>
        request.url.includes("slow")
            ? new Promise((_, reject) => {
                request.signal.addEventListener("abort", () => reject(request.signal.reason));
            })
            : Promise.resolve(new Response("Hi"));
    const timed = timedTransport(transport, 20);

    await assertRejects(() => timed(new Request("https://slow.example/")));
    assertEquals(await (await timed(new Request("https://fast.example/"))).text(), "Hi");

    // Its own signal still counts, at once.
    const stopping = new AbortController();
    const asked = timedTransport(transport, 60 * 60_000)(
        new Request("https://slow.example/", { signal: stopping.signal }),
    ).then(() => "answered", () => "stopped");
    stopping.abort();

    const soon = new Promise((resolve) => setTimeout(() => resolve("waiting"), 1000));
    assertEquals(await Promise.race([asked, soon]), "stopped");
});

Deno.test("a timeout signal aborts with a TimeoutError, or as the signal it was given does", async () => {
    const timedOut = timeoutSignal(10);
    await new Promise((resolve) => timedOut.addEventListener("abort", resolve));
    assertEquals(timedOut.reason.name, "TimeoutError");

    const stopping = new AbortController();
    const stopped = timeoutSignal(60 * 60_000, stopping.signal);
    assertEquals(stopped.aborted, false);
    stopping.abort(new Error("Stopping"));
    assertEquals([stopped.aborted, stopped.reason.message], [true, "Stopping"]);
});
