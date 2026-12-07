/**
 * The blocks the composer's inserter offers, for its "+" button and its "/" commands.
 * @module
 */
import type { Command } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { setCodeBlock, toggleBlockquote, toggleHeading, toggleList } from "./editor/commands.ts";

/** What can be inserted. */
export type InsertId = "heading" | "bullet" | "ordered" | "quote" | "code" | "poll" | "media";

/** One block to insert. */
export type Insert = {
    id: InsertId;
    label: string;
    /** Other words to find it by, besides the words of its label. */
    keywords: readonly string[];
    /** The editor command behind it, if it is one. */
    command?: Command;
    run: () => void;
};

/** What the inserter leaves to the dialog. */
export type InsertOptions = {
    /** Whether a poll can be added now. */
    poll: boolean;
    /** Whether media can be added now. */
    media: boolean;
    onPoll: () => void;
    onMedia: () => void;
};

/** The blocks that apply now, acting on the view `getView` returns. */
export const makeInserts = (
    getView: () => EditorView | undefined,
    options: InsertOptions,
): readonly Insert[] => {
    const block = (
        id: InsertId,
        label: string,
        keywords: readonly string[],
        command: Command,
    ): Insert => ({
        id,
        label,
        keywords,
        command,
        run: () => {
            const view = getView();
            if (view !== undefined) command(view.state, view.dispatch);
        },
    });

    const items: Insert[] = [
        block("heading", "Heading", ["title", "header"], toggleHeading(2)),
        block("bullet", "Bulleted list", ["ul", "unordered", "points"], toggleList("bullet")),
        block("ordered", "Numbered list", ["ol", "ordered", "steps"], toggleList("ordered")),
        block("quote", "Quote", ["blockquote", "citation"], toggleBlockquote),
        block("code", "Code block", ["pre", "snippet", "fence"], setCodeBlock),
        {
            id: "poll",
            label: "Poll",
            keywords: ["vote", "survey"],
            run: options.onPoll,
        },
        {
            id: "media",
            label: "Media",
            keywords: ["image", "photo", "picture", "video", "audio", "file", "upload"],
            run: options.onMedia,
        },
    ];

    return items.filter((item) =>
        item.id === "poll" ? options.poll : item.id === "media" ? options.media : true
    );
};

const words = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean);

/** The items whose label words or keywords start with `query`, ignoring case. All of them for an empty query. */
export const filterInserts = <T extends Pick<Insert, "label" | "keywords">>(
    items: readonly T[],
    query: string,
): T[] => {
    const wanted = query.trim().toLowerCase();

    return items.filter((item) =>
        wanted === "" ||
        [...words(item.label), ...item.keywords].some((word) => word.startsWith(wanted))
    );
};
