/**
 * What the button on a profile says and does for the viewer's relationship with the account.
 * @module
 */
import type { Relationship } from "../../api/mod.ts";

/** What pressing the button does. */
export type RelationAction = "follow" | "unfollow" | "unblock";

/** The button for a relationship. */
export type RelationButton = {
    readonly action: RelationAction;
    /** The words on it. */
    readonly label: string;
    /** Its name for a screen reader, which starts with `label` and says who and what it does. */
    readonly name: string;
    /** What pressing it does, to follow "Couldn't" when the server refuses. */
    readonly task: string;
};

/** The button for `relationship` with the account `handle`, like `@bob`. */
export const relationButton = (
    relationship: Pick<Relationship, "following" | "followed_by" | "requested" | "blocking">,
    handle: string,
): RelationButton => {
    if (relationship.blocking) {
        return {
            action: "unblock",
            label: "Unblock",
            name: `Unblock ${handle}`,
            task: `unblock ${handle}`,
        };
    }

    if (relationship.requested) {
        return {
            action: "unfollow",
            label: "Requested",
            name: `Requested ${handle}, withdraw the request`,
            task: `withdraw your request to follow ${handle}`,
        };
    }

    if (relationship.following) {
        return {
            action: "unfollow",
            label: "Following",
            name: `Following ${handle}, unfollow`,
            task: `unfollow ${handle}`,
        };
    }

    const label = relationship.followed_by ? "Follow back" : "Follow";

    return {
        action: "follow",
        label,
        name: `${label} ${handle}`,
        task: `follow ${handle}`,
    };
};
