import { z } from "zod";
import { List } from "../list.ts";
import { type Body, Flag, Ids, notBlank, Text } from "./fields.ts";

/** The longest title a list may have. Mastodon has no limit. */
export const listTitleLimit = 256;

/** The most accounts one request may add to a list or remove from it. */
export const listMembersLimit = 100;

const Title = Text(listTitleLimit).refine(...notBlank("Title"));

const RepliesPolicy = List.shape.replies_policy.meta({
    description: "One of `followed`, `list`, or `none`. Defaults to `list`.",
});

const Exclusive = Flag.meta({
    description: "Whether members of this list need to get removed from the “Home” feed.",
});

/** The ids of accounts to add to a list or remove from it. */
export const ListAccountIds = Ids(listMembersLimit).default([]);

/**
 * The body of a request that makes a list.
 * @see https://docs.joinmastodon.org/methods/lists/#create
 */
export const ListCreate = z.object({
    title: Title.meta({ description: "The title of the list to be created." }),
    replies_policy: RepliesPolicy.default("list"),
    exclusive: Exclusive.default(false),
});
export type ListCreate = Body<typeof ListCreate>;

/**
 * The body of a request that changes a list. The properties left out stay as they are.
 * @see https://docs.joinmastodon.org/methods/lists/#update
 */
export const ListUpdate = z.object({
    title: Title.optional().meta({ description: "The title of the list to be created." }),
    replies_policy: RepliesPolicy.optional(),
    exclusive: Exclusive.optional(),
});
export type ListUpdate = Body<typeof ListUpdate>;

/**
 * The body of a request that adds accounts to a list.
 * @see https://docs.joinmastodon.org/methods/lists/#accounts-add
 */
export const ListAccountsAdd = z.object({
    account_ids: ListAccountIds.meta({
        description: "The accounts that should be added to the list.",
    }),
});

/**
 * The body of a request that removes accounts from a list.
 * @see https://docs.joinmastodon.org/methods/lists/#accounts-remove
 */
export const ListAccountsRemove = z.object({
    account_ids: ListAccountIds.meta({
        description: "The accounts that should be removed from the list.",
    }),
});
