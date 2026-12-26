/**
 * The languages a status may be written in.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import { shared } from "../../load/shared.ts";

/** A language as the picker lists it. */
export type LanguageOption = { code: string; name: string };

/** The name of `code` in `locale`, or `fallback` if the locale has none. */
export const languageName = (code: string, locale: string, fallback = code): string => {
    try {
        const own = new Intl.DisplayNames([locale], { type: "language" }).of(code);

        return own === undefined || own === code ? fallback : own;
    } catch {
        return fallback;
    }
};

/** `all` named in `locale`, with the `suggested` codes first in their order and the rest sorted. */
export const languageOptions = (
    all: readonly LanguageOption[],
    suggested: readonly string[],
    locale: string,
): { suggested: LanguageOption[]; others: LanguageOption[] } => {
    const options = new Map(
        all.map((
            language,
        ) => [language.code, {
            code: language.code,
            name: languageName(language.code, locale, language.name),
        }]),
    );
    const first = [...new Set(suggested)].flatMap((code) => {
        const option = options.get(code);

        return code !== "" && option ? [option] : [];
    });
    const collator = new Intl.Collator(locale);

    return {
        suggested: first,
        others: [...options.values()]
            .filter((option) => !first.includes(option))
            .sort((a, b) => collator.compare(a.name, b.name)),
    };
};

type LanguagesApi = Pick<Client["instance"], "languages">;

/** The languages the instance offers, requested once for the life of the app. */
export const loadLanguages = shared((api: LanguagesApi) => api.languages());
