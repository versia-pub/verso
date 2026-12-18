/**
 * What the filter routes accept: their path parameters, and what their bodies turn into.
 * @module
 */
import type { KeywordAttribute } from "@versia/client-api";
import { z } from "zod";
import { Unprocessable } from "../kernel/errors.ts";
import type { KeywordChange } from "./filters.ts";

export const FilterId = z.object({
    id: z.string().meta({ description: "The ID of the Filter in the database." }),
});

export const ParentId = z.object({
    filter_id: z.string().meta({ description: "The ID of the Filter in the database." }),
});

export const KeywordId = z.object({
    id: z.string().meta({ description: "The ID of the FilterKeyword in the database." }),
});

export const FilterStatusId = z.object({
    id: z.string().meta({ description: "The ID of the FilterStatus in the database." }),
});

/**
 * What `keywords_attributes` asks to do to a filter's keywords, as Rails reads it: one with an id
 * changes or removes that keyword, and one without adds a keyword, unless it is blank or removed.
 */
export const keywordChangesOf = (
    attributes: readonly z.infer<typeof KeywordAttribute>[],
): KeywordChange[] =>
    attributes.flatMap(({ id, keyword, whole_word, _destroy }): KeywordChange[] => {
        const blank = keyword === undefined || keyword.trim() === "";

        if (id !== undefined) {
            if (_destroy) return [{ remove: id }];
            if (keyword !== undefined && blank) {
                throw new Unprocessable("Keywords keyword can't be blank");
            }

            return [{ change: id, to: { keyword, whole_word } }];
        }

        if (_destroy || (blank && whole_word !== true)) return [];
        if (blank) throw new Unprocessable("Keywords keyword can't be blank");

        return [{ add: { keyword, whole_word: whole_word ?? true } }];
    });
