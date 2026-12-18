/**
 * Fields for request bodies in Mastodon's formats, which come as JSON or as a form.
 * @module
 */
import { z } from "zod";

/** A check for `.refine(...notBlank("Title"))`: text that isn't blank, named `name` in errors. */
export const notBlank = (
    name: string,
): readonly [(text: string) => boolean, { readonly error: string }] => [
    (text: string) => text.trim() !== "",
    { error: `${name} can't be blank` },
];

/** A boolean, as JSON sends it or as a form does: `true`, `1`, `false` or `0`. */
export const Flag: z.ZodType<boolean, boolean | string> = z.union([
    z.boolean(),
    z.stringbool({ truthy: ["true", "1"], falsy: ["false", "0"] }),
]);

/** Text of at most `max` characters, counted as Mastodon counts them, by code point. */
export const Text = (max: number): z.ZodType<string, string> =>
    z.string().refine((text) => Array.from(text).length <= max, {
        error: `Must be at most ${max} characters`,
    });

/** A whole number, as JSON sends it or as a form does, in digits. */
export const Integer: z.ZodType<number, number | string> = z.union([
    z.int(),
    z.string().regex(/^-?\d+$/, { error: "Must be a whole number" }).transform(Number).pipe(
        z.int(),
    ),
]);

/** A query's list, as `types[]=a&types[]=b`, or a single `types=a`. */
export const Strings: z.ZodType<string[], string | string[]> = z.union([
    z.string().transform((one) => [one]),
    z.array(z.string()),
]);

/** A query's list of ids, in either form {@link Strings} takes, each once, up to `max` of them. */
export const Ids = (max: number): z.ZodType<string[], string | string[]> =>
    Strings.transform((ids) => [...new Set(ids)]).pipe(
        z.array(z.string()).max(max, { error: `Must be at most ${max} ids` }),
    );
