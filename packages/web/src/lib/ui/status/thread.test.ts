import { assertEquals } from "@std/assert";
import { status } from "../../api/testing.ts";
import { joinsAbove, parentDeleted, parentToShow, quoteNotice } from "./thread.ts";

const root = status({ id: "9" });
const reply = status({ id: "10", in_reply_to_id: "9" });

Deno.test("the first row and an empty list join nothing", () => {
    assertEquals(joinsAbove([]), []);
    assertEquals(joinsAbove([reply]), [false]);
});

Deno.test("a reply joins the row of the status it answers", () => {
    assertEquals(joinsAbove([root, reply]), [false, true]);
});

Deno.test("ids are compared whole, not by length or prefix", () => {
    const long = status({ id: "100", in_reply_to_id: "10" });

    assertEquals(joinsAbove([status({ id: "9" }), long]), [false, false]);
    assertEquals(joinsAbove([status({ id: "10" }), long]), [false, true]);
});

Deno.test("a reply joins the status a boost row above shows", () => {
    const boost = status({ id: "20", reblog: root });

    assertEquals(joinsAbove([boost, reply]), [false, true]);
});

Deno.test("a boost of a reply never joins", () => {
    const boost = status({ id: "20", reblog: reply, in_reply_to_id: "9" });

    assertEquals(joinsAbove([root, boost]), [false, false]);
});

Deno.test("a reply to a status two rows up, or to none, does not join", () => {
    const other = status({ id: "11" });

    assertEquals(joinsAbove([root, other, reply]), [false, false, false]);
    assertEquals(joinsAbove([root, status({ id: "12" })]), [false, false]);
});

Deno.test("a reply shows its parent, and a status that isn't a reply shows none", () => {
    assertEquals(parentToShow(reply, false), "9");
    assertEquals(parentToShow(root, false), null);
});

Deno.test("a reply that joins the row above shows no parent of its own", () => {
    assertEquals(parentToShow(reply, true), null);
});

Deno.test("a boost of a reply shows the parent of the reply", () => {
    const boost = status({ id: "20", reblog: reply });

    assertEquals(parentToShow(boost, false), "9");
    assertEquals(parentToShow(status({ id: "21", reblog: root }), false), null);
});

Deno.test("a row that joins the row above never shows a parent, boost or not", () => {
    const boost = status({ id: "20", reblog: reply });

    assertEquals(parentToShow(boost, true), null);
    assertEquals(parentToShow(reply, true), null);
});

Deno.test("a reply whose parent was deleted has only the parent's author", () => {
    assertEquals(parentDeleted(status({ in_reply_to_account_id: "2" })), true);
    assertEquals(
        parentDeleted(status({ in_reply_to_id: "9", in_reply_to_account_id: "2" })),
        false,
    );
    assertEquals(parentDeleted(root), false);
});

Deno.test("each state that can't show the quote has its notice", () => {
    const states = [
        ["pending", "This quote is waiting for the author’s approval."],
        ["rejected", "The author declined this quote."],
        ["revoked", "The author removed this quote."],
        ["deleted", "The quoted post was deleted."],
        ["unauthorized", "You can’t see the quoted post."],
        ["blocked_account", "This quotes an account you blocked."],
        ["blocked_domain", "This quotes a server you blocked."],
        ["muted_account", "This quotes an account you muted."],
    ] as const;

    for (const [state, notice] of states) {
        assertEquals(quoteNotice({ state, quoted_status: null }), notice);
    }
});

Deno.test("an accepted quote has no notice unless its status is hidden", () => {
    assertEquals(quoteNotice({ state: "accepted", quoted_status: root }), null);
    assertEquals(quoteNotice({ state: "accepted", quoted_status_id: "9" }), null);
    assertEquals(
        quoteNotice({ state: "accepted", quoted_status: null }),
        "You can’t see the quoted post.",
    );
    assertEquals(
        quoteNotice({ state: "accepted", quoted_status_id: null }),
        "You can’t see the quoted post.",
    );
});

Deno.test("no quote has no notice", () => {
    assertEquals(quoteNotice(null), null);
});
