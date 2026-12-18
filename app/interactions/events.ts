/**
 * Events about interactions for the rest of Verso: likes, boosts and reactions made and undone by
 * local users, and those remote instances send.
 * @module
 */
import type { Visibility } from "../kernel/visibility.ts";

/** A local user liked a status, or undid it. */
export type LikeEvent = {
    readonly type: "interactions.liked" | "interactions.unliked";
    readonly likeId: string;
    readonly accountId: string;
    readonly noteId: string;
};

/** A local user boosted a status, or undid it. */
export type ShareEvent = {
    readonly type: "interactions.shared" | "interactions.unshared";
    readonly shareId: string;
    readonly accountId: string;
    readonly noteId: string;
    /** The boost's, which may differ from the status's. */
    readonly visibility: Visibility;
};

/** A local user reacted to a status, or undid it. */
export type ReactionEvent = {
    readonly type: "interactions.reacted" | "interactions.unreacted";
    readonly reactionId: string;
    readonly accountId: string;
    readonly noteId: string;
};

/**
 * A remote user liked, boosted or reacted to a status, as their instance sent it. It has its own
 * type so that what handles local users' interactions, like sending them, never sees it.
 */
export type InteractionReceived = {
    readonly type: "interactions.received";
    readonly kind: "like" | "share" | "reaction";
    /** The like, the boost or the reaction. */
    readonly id: string;
    readonly accountId: string;
    readonly noteId: string;
};
