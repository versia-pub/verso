/**
 * Where each timeline's statuses come from: its feed, its loader and its stream.
 * @module
 */
import type { Client, PageQuery, Status, Subscription } from "../../api/mod.ts";

/** A timeline the app shows. A tag is named without its `#`. */
export type TimelineKind =
    | { readonly kind: "home" }
    | { readonly kind: "local" }
    | { readonly kind: "federated" }
    | { readonly kind: "tag"; readonly tag: string }
    | { readonly kind: "list"; readonly id: string };

/** The name of the timeline's feed in the store. Tags are case-insensitive. */
export const feedName = (timeline: TimelineKind): string => {
    switch (timeline.kind) {
        case "tag":
            return `tag:${timeline.tag.toLowerCase()}`;
        case "list":
            return `list:${timeline.id}`;
        default:
            return timeline.kind;
    }
};

/** Gets a page of the timeline's statuses, newest first. */
export const loader = (
    timeline: TimelineKind,
    client: Client,
): (query: PageQuery) => Promise<readonly Status[]> => {
    const { timelines } = client;

    return async (query) => {
        switch (timeline.kind) {
            case "home":
                return (await timelines.home(query)).items;
            case "local":
                return (await timelines.public({ ...query, local: true })).items;
            case "federated":
                return (await timelines.public(query)).items;
            case "tag":
                return (await timelines.tag(timeline.tag, query)).items;
            case "list":
                return (await timelines.list(timeline.id, query)).items;
        }
    };
};

/** The stream that brings the timeline's new statuses, or none if the account's `user` one does. */
export const subscription = (timeline: TimelineKind): Subscription | undefined => {
    switch (timeline.kind) {
        case "home":
            return undefined;
        case "local":
            return { stream: "public:local" };
        case "federated":
            return { stream: "public" };
        case "tag":
            return { stream: "hashtag", tag: timeline.tag.toLowerCase() };
        case "list":
            return { stream: "list", list: timeline.id };
    }
};
