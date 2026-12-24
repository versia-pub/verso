/**
 * The versions a post's edit history shows.
 * @module
 */
import type { Status, StatusEdit } from "../../api/mod.ts";

/** The post whose history opens: what the dialog needs beside the versions it fetches. */
export type HistoryTarget = Pick<Status, "id" | "edited_at" | "language" | "poll">;

/** A version as the history lists it. */
export type HistoryRow = {
    readonly label: "Now" | "Original" | undefined;
    readonly version: StatusEdit;
};

/** The rows for the API's `versions`, which are oldest first: newest first, with the ends named. */
export const historyRows = (versions: readonly StatusEdit[]): HistoryRow[] =>
    versions.toReversed().map((version, index) => ({
        label: index === 0 ? "Now" : index === versions.length - 1 ? "Original" : undefined,
        version,
    }));

/** Whether the server has only the latest version, as of a post edited before it arrived. */
export const onlyLatest = (
    { edited_at }: Pick<HistoryTarget, "edited_at">,
    versions: readonly StatusEdit[],
): boolean => edited_at !== null && versions.length === 1;
