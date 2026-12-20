/**
 * The one-line summaries a section shows beside its name in the phone's list.
 * @module
 */
import type { PreferenceKey, PreferenceValues } from "../../session/preferences/mod.ts";
import { themeLabel } from "./appearance-options.ts";

type Read = <K extends PreferenceKey>(key: K) => PreferenceValues[K];

const summaries: Readonly<Record<string, (get: Read) => string>> = {
    appearance: (get) => themeLabel(get("theme")),
};

/** What the section `id` is set to, in a few words, or none if it has no summary. */
export const summaryOf = (id: string, get: Read): string | undefined =>
    Object.hasOwn(summaries, id) ? summaries[id]?.(get) : undefined;
