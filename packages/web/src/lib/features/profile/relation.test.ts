import { assertEquals } from "@std/assert";
import { relationship } from "../../api/testing.ts";
import { relationButton } from "./relation.ts";

const button = (fields: Parameters<typeof relationship>[0]) =>
    relationButton(relationship(fields), "@bob");

Deno.test("with no relationship the button follows", () => {
    assertEquals(button({}).action, "follow");
    assertEquals(button({}).label, "Follow");
    assertEquals(button({}).name, "Follow @bob");
});

Deno.test("an account that follows the viewer is followed back", () => {
    assertEquals(button({ followed_by: true }).label, "Follow back");
    assertEquals(button({ followed_by: true }).action, "follow");
});

Deno.test("following unfollows, and a request is withdrawn the same way", () => {
    assertEquals([button({ following: true }).label, button({ following: true }).action], [
        "Following",
        "unfollow",
    ]);
    assertEquals(
        [button({ requested: true, followed_by: true }).label, button({ requested: true }).action],
        ["Requested", "unfollow"],
    );
});

Deno.test("a requested account's error says the request is withdrawn", () => {
    assertEquals(
        button({ requested: true }).error,
        "Couldn't withdraw your request to follow @bob. Try again.",
    );
});

Deno.test("a blocked account is unblocked, whatever else is true", () => {
    const blocked = button({ blocking: true, following: true, requested: true, followed_by: true });

    assertEquals([blocked.label, blocked.action], ["Unblock", "unblock"]);
});

Deno.test("the name of the button starts with its label and the error names the account", () => {
    for (
        const fields of [{}, { following: true }, { requested: true }, { blocking: true }, {
            followed_by: true,
        }]
    ) {
        const each = button(fields);

        assertEquals(each.name.startsWith(each.label), true);
        assertEquals(each.error.includes("@bob"), true);
    }
});
