import { assertEquals } from "@std/assert";
import type { Status } from "../../api/mod.ts";
import { postPath } from "./post-path.ts";

const post = (id: string, acct: string): Pick<Status, "id" | "account"> => ({
    id,
    account: { acct } as Status["account"],
});

Deno.test("a local post's path has no domain", () => {
    assertEquals(postPath(post("42", "alice")), "/@alice/42");
});

Deno.test("a remote post's path keeps its author's domain", () => {
    assertEquals(postPath(post("42", "bob@b.example")), "/@bob@b.example/42");
});
