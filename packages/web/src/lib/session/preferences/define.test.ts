import { assertEquals, assertThrows } from "@std/assert";
import { z } from "zod";
import { definePreference } from "./define.ts";

Deno.test("a definition is returned as it was given", () => {
    const definition = { schema: z.number().int(), default: 3, scope: "all" } as const;

    assertEquals(definePreference(definition), definition);
});

Deno.test("a default the schema refuses is an error", () => {
    assertThrows(
        () => definePreference({ schema: z.number().int().min(12), default: 3, scope: "device" }),
        TypeError,
        "default",
    );
});
