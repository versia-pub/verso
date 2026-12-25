import type { StatusReaction } from "../../api/mod.ts";

/** The callbacks of a post's controls. */
export type StatusHandlers = {
    /** Called when the viewer replies to it. The button is off without it. */
    readonly onreply?: () => void;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    readonly onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    readonly onboost?: () => void;
    /** Called when the viewer quotes it. Without it there is no button. */
    readonly onquote?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    readonly onbookmark?: () => void;
    /** Called when the viewer adds or removes a reaction. Without it none can be pressed. */
    readonly onreact?: (reaction: StatusReaction) => void;
    /** Called when the viewer votes in its poll. Without it the poll only shows its results. */
    readonly onvote?: (choices: readonly number[]) => Promise<void>;
    /** Called to show its edit history. Without it an edit has no button. */
    readonly onhistory?: () => void;
};
