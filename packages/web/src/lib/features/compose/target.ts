import type { Status } from "../../api/mod.ts";
import type { Draft } from "./drafts.ts";

/** What the full composer starts with. */
export type ComposerTarget = {
    /** The account the draft belongs to, if it isn't the current one. */
    readonly accountId?: string;
    /** The saved draft to open, which wins over the one kept for `replyTo` and `quoteOf`. */
    readonly draftId?: string;
    /** The draft to open if no saved one has `draftId`, as when the device couldn't keep it. */
    readonly draft?: Draft;
    /** The status it answers. Its author is mentioned. */
    readonly replyTo?: Status;
    /** The status it quotes. */
    readonly quoteOf?: Status;
    /** Text it starts with, after any mentions. A draft saved for the same target is shown instead. */
    readonly text?: string;
};
