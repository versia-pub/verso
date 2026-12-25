import { assertThrows } from "@std/assert";
import { z } from "zod";
import { definePreference } from "./define.ts";

Deno.test("a default the schema refuses is an error", () => {
    assertThrows(
        () => definePreference({ schema: z.number().int().min(12), default: 3, scope: "device" }),
        TypeError,
        "default",
    );
});
