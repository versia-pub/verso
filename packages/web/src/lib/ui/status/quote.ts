/**
 * The status a quote holds.
 * @module
 */
import type { Quote, ShallowQuote, Status } from "../../api/mod.ts";

/** The quoted status, or null when there is no quote or the status isn't loaded. */
export const quotedStatus = (quote: Quote | ShallowQuote | null): Status | null =>
    quote !== null && "quoted_status" in quote ? quote.quoted_status : null;
