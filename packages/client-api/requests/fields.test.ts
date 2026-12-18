import { assertEquals } from "@std/assert";
import { assertType, type IsExact } from "@std/testing/types";
import { z } from "zod";
import { type Body, Flag, Ids, Integer, notBlank, Text } from "./fields.ts";

Deno.test("a body leaves out the text forms of flags, integers and ids, and keeps plain text", () => {
    const Schema = z.object({
        title: Text(10),
        mode: z.enum(["a", "b"]).optional(),
        on: Flag.default(false),
        count: Integer.optional(),
        ids: Ids(5),
        items: z.array(z.object({ on: Flag, file: z.instanceof(File) })),
    });

    assertType<
        IsExact<Body<typeof Schema>, {
            readonly title: string;
            readonly mode?: "a" | "b" | undefined;
            readonly on?: boolean | undefined;
            readonly count?: number | undefined;
            readonly ids: readonly string[];
            readonly items: readonly { readonly on: boolean; readonly file: Blob }[];
        }>
    >(true);
});

Deno.test("a body takes any Blob where the schema reads a file", () => {
    const Schema = z.object({ picture: z.file(), pictures: z.array(z.file()).optional() });

    assertType<
        IsExact<Body<typeof Schema>, {
            readonly picture: Blob;
            readonly pictures?: readonly Blob[] | undefined;
        }>
    >(true);
});

Deno.test("notBlank refuses text that is empty or only whitespace", () => {
    const [check] = notBlank("Title");

    assertEquals(check(""), false);
    assertEquals(check("  \n\t"), false);
    assertEquals(check("a"), true);
    assertEquals(check(" a "), true);
});

Deno.test("notBlank names the field in its error", () => {
    assertEquals(notBlank("Title")[1].error, "Title can't be blank");
    assertEquals(notBlank("Keyword")[1].error, "Keyword can't be blank");
});
