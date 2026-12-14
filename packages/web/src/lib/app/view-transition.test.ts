import { assertEquals } from "@std/assert";
import {
    type Move,
    POST_ROUTE,
    PROFILE_ROUTES,
    travelling,
    travellingPost,
} from "./view-transition.ts";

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

const profile = (acct: string, route = PROFILE_ROUTES[0]) => ({
    route: { id: route },
    params: { acct },
});

Deno.test("opening a profile moves the avatar of its account", () => {
    assertEquals(travelling(move(timeline, profile("@Alice"))), { avatar: "alice" });
    assertEquals(travelling(move(timeline, profile("@a@b.example"), 1)), { avatar: "a@b.example" });
});

Deno.test("going back from a profile moves its avatar, whatever page it returns to", () => {
    assertEquals(travelling(move(profile("@a"), timeline, -1)), { avatar: "a" });
    assertEquals(travelling(move(profile("@a"), post("7"), -1)), { avatar: "a" });
});

Deno.test("from a post's page to a profile the avatar travels, not the post", () => {
    assertEquals(travelling(move(post("7"), profile("@a"))), { avatar: "a" });
});

Deno.test("going back between two profiles moves the avatar of the one left", () => {
    assertEquals(travelling(move(profile("@b"), profile("@a"), -1)), { avatar: "b" });
    assertEquals(travelling(move(profile("@a"), profile("@b"))), { avatar: "b" });
});

Deno.test("every tab of a profile is a profile's page", () => {
    for (const route of PROFILE_ROUTES) {
        assertEquals(travelling(move(timeline, profile("@a", route))), { avatar: "a" });
    }
});

Deno.test("moving between the tabs of one profile moves nothing", () => {
    const media = profile("@a", PROFILE_ROUTES[2]);

    assertEquals(travelling(move(profile("@a"), media)), undefined);
    assertEquals(travelling(move(media, profile("@A"), -1)), undefined);
});

Deno.test("leaving a profile for a post's page, or back to a profile from one, moves the post", () => {
    assertEquals(travelling(move(profile("@a"), post("7"))), { post: "7" });
    assertEquals(travelling(move(post("7"), profile("@a"), -1)), { post: "7" });
});

Deno.test("leaving a profile for a page with no post moves nothing, unless going back", () => {
    assertEquals(travelling(move(profile("@a"), timeline)), undefined);
    assertEquals(travelling(move(profile("@a"), timeline, 1)), undefined);
});

Deno.test("posts move as they did where no profile is involved", () => {
    assertEquals(travelling(move(timeline, post("7"))), { post: "7" });
    assertEquals(travelling(move(post("8"), post("7"), -1)), { post: "8" });
    assertEquals(travelling(move(timeline, timeline)), undefined);
});

Deno.test("a profile's page without its account moves no avatar", () => {
    const bare = { route: { id: PROFILE_ROUTES[0] }, params: null };

    assertEquals(travelling(move(timeline, bare)), undefined);
    assertEquals(travelling(move(bare, timeline, -1)), undefined);
});
