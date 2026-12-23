import { assertEquals, assertRejects } from "@std/assert";
import { answeredTransport, timedTransport, timeoutSignal, type Transport } from "./transport.ts";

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

Deno.test("an answered transport gives up on a server that doesn't answer, but not on a slow body", async () => {
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    // Never responds, or responds at once with a body that ends when the request is given up on.
    const transport: Transport = (request) =>
        new Promise((resolve, reject) => {
            const { signal } = request;
            if (request.url.includes("slow")) {
                signal.addEventListener("abort", () => reject(signal.reason));
                return;
            }

            const body = ReadableStream.from((async function* () {
                yield new TextEncoder().encode("Hi");
                await pause(60);
                signal.throwIfAborted();
                yield new TextEncoder().encode(" there");
            })());
            resolve(new Response(body));
        });
    const answered = answeredTransport(transport, 20);

    await assertRejects(
        () => answered(new Request("https://slow.example/")),
        DOMException,
        "too long to answer",
    );
    assertEquals(
        await (await answered(new Request("https://fast.example/"))).text(),
        "Hi there",
    );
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
