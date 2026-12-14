import { assertEquals } from "@std/assert";
import { type Move, POST_ROUTE, travellingPost } from "./post-transition.ts";

const post = (id: string) => ({ route: { id: POST_ROUTE }, params: { acct: "@a", id } });
const timeline = { route: { id: "/explore" }, params: {} };

const move = (from: Move["from"], to: Move["to"], delta?: number): Move => ({ from, to, delta });

Deno.test("the post opened from a page that isn't a post's travels", () => {
    assertEquals(travellingPost(move(timeline, post("7"))), "7");
    assertEquals(travellingPost(move(timeline, post("7"), -1)), "7");
});

Deno.test("the post left for a page that isn't a post's travels", () => {
    assertEquals(travellingPost(move(post("7"), timeline, -1)), "7");
    assertEquals(travellingPost(move(post("7"), timeline)), "7");
});

Deno.test("between two posts' pages the post opened travels", () => {
    assertEquals(travellingPost(move(post("7"), post("8"))), "8");
    assertEquals(travellingPost(move(post("7"), post("8"), 1)), "8");
});

Deno.test("going back between two posts' pages reverses the way in with the post left", () => {
    assertEquals(travellingPost(move(post("8"), post("7"), -1)), "8");
});

Deno.test("a navigation between pages that aren't posts' moves no post", () => {
    assertEquals(
        travellingPost(move(timeline, { route: { id: "/lists/[id]" }, params: { id: "7" } })),
        undefined,
    );
});

Deno.test("a navigation to the same post moves no post", () => {
    assertEquals(travellingPost(move(post("7"), post("7"))), undefined);
});

Deno.test("a post's page without its id moves no post", () => {
    const bare = { route: { id: POST_ROUTE }, params: null };

    assertEquals(travellingPost(move(timeline, bare)), undefined);
    assertEquals(travellingPost(move(bare, timeline)), undefined);
    assertEquals(
        travellingPost(move(timeline, { route: { id: POST_ROUTE }, params: {} })),
        undefined,
    );
});

Deno.test("a side with no route id or no target moves no post", () => {
    assertEquals(travellingPost(move({ route: { id: null }, params: {} }, post("7"))), "7");
    assertEquals(travellingPost(move({ route: { id: null }, params: null }, timeline)), undefined);
    assertEquals(travellingPost(move(null, null)), undefined);
    assertEquals(travellingPost(move(post("7"), null)), "7");
});
