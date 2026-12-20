import { assertEquals } from "@std/assert";
import { summaryOf } from "./summaries.ts";

Deno.test("appearance is summed up by its theme", () => {
    assertEquals(
        summaryOf("appearance", (key) => (key === "theme" ? "dark" : "") as never),
        "Dark",
    );
});

Deno.test("a section with no summary has none", () => {
    assertEquals(summaryOf("reports", () => undefined as never), undefined);
    assertEquals(summaryOf("constructor", () => undefined as never), undefined);
});
