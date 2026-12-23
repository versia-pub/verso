/**
 * What a report offers, what it lacks before it can be sent, and the request that sends it.
 * @module
 */
import {
    type Account,
    ApiError,
    type ReportCategory,
    type ReportCreate,
    type Rule,
    type Status,
} from "../../api/mod.ts";
import { splitAcct } from "../../ui/status/handle.ts";
import type { ExcerptSource } from "../compose/reply-excerpt.ts";

/** The account to report, with one of its posts if the report is about one. */
export type ReportTarget = {
    readonly account: Pick<
        Account,
        "id" | "acct" | "username" | "display_name" | "emojis" | "avatar_static"
    >;
    readonly post?: ExcerptSource & Pick<Status, "id">;
};

/** What has been filled in. */
export type ReportForm = {
    reason: ReportCategory | undefined;
    /** The ticked rules, which are only sent for a `violation`. */
    ruleIds: readonly string[];
    comment: string;
    forward: boolean;
};

/** What a report lacks before it can be sent. */
export type ReportProblem = "reason" | "rules";

type Reason = {
    readonly value: ReportCategory;
    readonly label: string;
    readonly hint: string;
};

const REASONS: readonly Reason[] = [
    { value: "spam", label: "Spam", hint: "Adverts, scams or repeated posts" },
    { value: "violation", label: "Breaks a server rule", hint: "You choose which ones" },
    {
        value: "legal",
        label: "Illegal content",
        hint: "Against the law where you or the server are",
    },
    { value: "other", label: "Something else", hint: "Explain it in the comment" },
];

/** The reasons to choose from on a server with `rules`. */
export const reasonsFor = (rules: readonly Rule[]): readonly Reason[] =>
    rules.length > 0 ? REASONS : REASONS.filter(({ value }) => value !== "violation");

/** The domain of a remote account, or nothing for a local one. */
export const remoteDomain = (acct: string): string | undefined =>
    acct.includes("@") ? splitAcct(acct, "").domain : undefined;

/** The body of the request that files the report, or what has to be filled in first. */
export const checkReport = (
    { account, post }: {
        readonly account: Pick<Account, "id" | "acct">;
        readonly post?: Pick<Status, "id">;
    },
    { reason, ruleIds, comment, forward }: ReportForm,
    rules: readonly Rule[],
): { readonly problem: ReportProblem } | { readonly body: ReportCreate } => {
    // The instance may reload under an open form and drop rules, or all of them.
    if (reason === undefined || reason === "violation" && rules.length === 0) {
        return { problem: "reason" };
    }

    const broken = ruleIds.filter((ticked) => rules.some(({ id }) => id === ticked));
    if (reason === "violation" && broken.length === 0) return { problem: "rules" };

    return {
        body: {
            account_id: account.id,
            status_ids: post === undefined ? [] : [post.id],
            comment: comment.trim(),
            category: reason,
            ...reason === "violation" && { rule_ids: broken },
            forward: forward && remoteDomain(account.acct) !== undefined,
        },
    };
};

/** The message for a report that the server didn't take. */
export const failureOf = (thrown: unknown): string => {
    const status = thrown instanceof ApiError ? thrown.status : undefined;
    if (status === 404) return "That post or account is no longer available.";
    if (status === 429) return "You've sent too many reports today. Try again tomorrow.";

    return "Couldn't send the report. Try again.";
};
