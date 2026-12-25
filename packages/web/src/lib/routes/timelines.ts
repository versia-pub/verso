/**
 * The timelines the switcher lists, and which of them a viewer sees.
 * @module
 */
import { visibleEntries } from "./nav.ts";

/** The icon a timeline is drawn with. */
export type TimelineIcon = "home" | "users" | "globe";

/** A timeline the viewer can switch to. */
export type TimelineEntry = {
    readonly href: string;
    readonly label: string;
    readonly description: string;
    readonly icon: TimelineIcon;
    /** Shown only to a signed-in viewer. */
    readonly signedIn?: boolean;
};

/** Every timeline, in the order they're shown. */
export const timelineEntries: readonly TimelineEntry[] = [
    {
        href: "/",
        label: "Home",
        description: "People you follow",
        icon: "home",
        signedIn: true,
    },
    {
        href: "/explore/local",
        label: "Local",
        description: "Everyone on this server",
        icon: "users",
    },
    {
        href: "/explore/federated",
        label: "Federated",
        description: "This server and ones it knows",
        icon: "globe",
    },
];

/** The label of the timeline at `href`, or undefined if there is none. */
export const timelineLabel = (href: string): string | undefined =>
    timelineEntries.find((entry) => entry.href === href)?.label;

/** The timelines the viewer may switch to, in order. */
export const visibleTimelines = (signedIn: boolean): TimelineEntry[] =>
    visibleEntries(timelineEntries, undefined, [], signedIn);
