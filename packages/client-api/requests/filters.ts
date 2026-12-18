import { z } from "zod";
import { Filter } from "../filter.ts";
import { type Body, Flag, Integer, notBlank, Strings, Text } from "./fields.ts";

/** The longest title or keyword a filter may have. Mastodon has no limit. */
const textLimit = 256;

/** The most keywords one request may add to a filter or change. */
const keywordsLimit = 100;

/** The furthest off a filter may expire, a hundred years from now, in seconds. */
const expiryLimit = 100 * 365 * 24 * 60 * 60;

const Title = Text(textLimit).refine(...notBlank("Title")).meta({
    description: "The name of the filter group.",
});

// Mastodon drops blank contexts before checking them.
const Context = Strings
    .transform((contexts) => contexts.map((each) => each.trim()).filter((each) => each !== ""))
    .pipe(
        z.array(z.enum(Filter.shape.context.element.options, {
            error: "None or invalid context supplied",
        }))
            .min(1, { error: "Context can't be blank" }),
    )
    .meta({
        description: "Where the filter should be applied. Specify at least one of `home`, " +
            "`notifications`, `public`, `thread`, `account`.",
    });

const FilterAction = Filter.shape.filter_action.meta({
    description:
        "The policy to be applied when the filter is matched. Specify `warn`, `hide` or `blur`.",
});

// Mastodon reads a blank value as never expiring.
const ExpiresIn = z.union([
    Integer.pipe(z.int().min(0).max(expiryLimit)),
    z.literal("").transform(() => null),
    z.null(),
]);

const Keyword = Text(textLimit);

const WholeWord = Flag.meta({
    description: "Whether the keyword should consider word boundaries.",
});

/** A change to one of a filter's keywords: add, change or remove it. */
export const KeywordAttribute = z.object({
    id: z.string().optional().meta({
        description: "Provide the ID of an existing keyword to modify it, instead of creating a " +
            "new keyword.",
    }),
    keyword: Keyword.optional().meta({
        description: "A keyword to be added to the newly-created filter group.",
    }),
    whole_word: WholeWord.optional(),
    _destroy: Flag.optional().meta({
        description: "If true, will remove the keyword with the given ID.",
    }),
});

// Rails reads nested attributes as an array, or as an object keyed by index, like forms send them.
const KeywordAttributes = z.union([
    z.array(KeywordAttribute),
    z.record(z.string(), KeywordAttribute).transform((byIndex) => Object.values(byIndex)),
])
    .refine((attributes) => attributes.length <= keywordsLimit, {
        error: `Must be at most ${keywordsLimit} keywords`,
    })
    .default([]);

/**
 * The body of a request that makes a filter.
 * @see https://docs.joinmastodon.org/methods/filters/#create
 */
export const FilterCreate = z.object({
    title: Title,
    context: Context,
    filter_action: FilterAction.default("warn"),
    expires_in: ExpiresIn.default(null).meta({
        description: "How many seconds from now should the filter expire? Defaults to " +
            "never expire.",
    }),
    keywords_attributes: KeywordAttributes,
});
export type FilterCreate = Body<typeof FilterCreate>;

/**
 * The body of a request that changes a filter. The properties left out stay as they are.
 * @see https://docs.joinmastodon.org/methods/filters/#update
 */
export const FilterUpdate = z.object({
    title: Title.optional(),
    context: Context.optional(),
    filter_action: FilterAction.optional(),
    expires_in: ExpiresIn.optional().meta({
        description: "How many seconds from now should the filter expire?",
    }),
    keywords_attributes: KeywordAttributes,
});
export type FilterUpdate = Body<typeof FilterUpdate>;

/**
 * The body of a request that adds a keyword to a filter.
 * @see https://docs.joinmastodon.org/methods/filters/#keywords-create
 */
export const KeywordCreate = z.object({
    keyword: Keyword.refine(...notBlank("Keyword")).meta({
        description: "The keyword to be added to the filter group.",
    }),
    whole_word: WholeWord.default(true),
});
export type KeywordCreate = Body<typeof KeywordCreate>;

/**
 * The body of a request that changes a keyword. The properties left out stay as they are.
 * @see https://docs.joinmastodon.org/methods/filters/#keywords-update
 */
export const KeywordUpdate = z.object({
    keyword: Keyword.refine(...notBlank("Keyword")).optional().meta({
        description: "The keyword to be added to the filter group.",
    }),
    whole_word: WholeWord.optional(),
});
export type KeywordUpdate = Body<typeof KeywordUpdate>;

/**
 * The body of a request that adds a status to a filter.
 * @see https://docs.joinmastodon.org/methods/filters/#statuses-add
 */
export const FilterStatusCreate = z.object({
    status_id: z.string().meta({
        description: "The status ID to be added to the filter group.",
    }),
});
