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
import { actOnce } from "../../ui/act-once.ts";
import { splitAcct } from "../../ui/status/handle.ts";
import type { Toasts } from "../../ui/toasts.ts";

/** The account to report, with one of its posts if the report is about one. */
export type ReportTarget = {
    readonly account: Pick<
        Account,
        "id" | "acct" | "username" | "display_name" | "emojis" | "avatar_static"
    >;
    readonly post?: Status;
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

/** Why the server didn't take a report, if sending it again can't help. */
export const refusalOf = (thrown: unknown): string | undefined => {
    const status = thrown instanceof ApiError ? thrown.status : undefined;
    if (status === 404) return "That post or account is no longer available.";
    if (status === 429) return "You've sent too many reports today. Try again tomorrow.";

    return undefined;
};

type Sending = {
    readonly toasts: Pick<Toasts, "act" | "show">;
    /** The post or account reported. */
    readonly id: string;
    /** The request's body for this try, or nothing if none can be made. */
    readonly body: () => ReportCreate | undefined;
    readonly create: (body: ReportCreate) => Promise<unknown>;
    /** Called once the server has taken it. */
    readonly sent: () => void;
};

/**
 * Sends a report and says if that failed, with a Retry unless sending again can't help. It does
 * nothing while the same report is being sent.
 */
export const sendReport = async ({ toasts, id, body, create, sent }: Sending): Promise<void> => {
    const send = async (): Promise<void> => {
        const filled = body();
        if (filled === undefined) return;

        try {
            await create(filled);
        } catch (thrown) {
            const refusal = refusalOf(thrown);
            if (refusal === undefined) throw thrown;
            toasts.show(refusal, "error");

            return;
        }
        sent();
    };

    await actOnce(toasts, send, { what: "send the report", id });
};
