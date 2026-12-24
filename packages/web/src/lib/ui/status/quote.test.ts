import { assertEquals } from "@std/assert";
import { status } from "../../api/testing.ts";
import { quotedStatus } from "./quote.ts";

Deno.test("the quoted status is the one a full quote holds", () => {
    const quoted = status({ id: "9" });

    assertEquals(quotedStatus({ state: "accepted", quoted_status: quoted }), quoted);
});

Deno.test("a missing, shallow or empty quote has no quoted status", () => {
    assertEquals(quotedStatus(null), null);
    assertEquals(quotedStatus({ state: "accepted", quoted_status_id: "9" }), null);
    assertEquals(quotedStatus({ state: "deleted", quoted_status: null }), null);
});
