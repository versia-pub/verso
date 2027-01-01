/**
 * Which rows join the row above, which parent a row shows, and what a hidden quote says.
 * @module
 */
import type { Quote, ShallowQuote, Status } from "../../api/mod.ts";

const NOTICES: Record<Quote["state"], string> = {
    pending: "This quote is waiting for the author’s approval.",
    accepted: "You can’t see the quoted post.",
    rejected: "The author declined this quote.",
    revoked: "The author removed this quote.",
    deleted: "The quoted post was deleted.",
    unauthorized: "You can’t see the quoted post.",
    blocked_account: "This quotes an account you blocked.",
    blocked_domain: "This quotes a server you blocked.",
    muted_account: "This quotes an account you muted.",
};

/** For each status, whether it replies to the status the row above shows, so the rows join. */
export const joinsAbove = (statuses: readonly Status[]): boolean[] =>
    statuses.map((status, i) => {
        if (i === 0 || status.reblog !== null || status.in_reply_to_id === null) return false;

        const above = statuses[i - 1];

        return status.in_reply_to_id === (above.reblog ?? above).id;
    });

/** The id of the parent to show above `status`, or null when it has none or the row above is it. */
export const parentToShow = (status: Status, joinsRowAbove: boolean): string | null =>
    joinsRowAbove ? null : (status.reblog ?? status).in_reply_to_id;

/** Whether `status` replies to a deleted post, of which the server keeps only the author. */
export const parentDeleted = (
    status: Pick<Status, "in_reply_to_id" | "in_reply_to_account_id">,
): boolean => status.in_reply_to_id === null && status.in_reply_to_account_id !== null;

/** What to say instead of the quote, or null when there is no quote or it can be shown. */
export const quoteNotice = (quote: Quote | ShallowQuote | null): string | null => {
    if (quote === null) return null;

    const shown = "quoted_status" in quote ? quote.quoted_status : quote.quoted_status_id;
    if (quote.state === "accepted" && shown !== null) return null;

    return NOTICES[quote.state];
};
