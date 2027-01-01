/**
 * What the app shows of the text a server has about itself.
 * @module
 */
import type { Rule } from "../../api/mod.ts";

type RuleText = {
    text: string;
    hint: string;
    /** The language of a translation. */
    lang?: string;
};

/** `rule` in the first of `languages` it has a translation in, or in its own words. */
export const ruleIn = (rule: Rule, languages: readonly string[]): RuleText => {
    const translations = new Map(
        Object.entries(rule.translations).map(([code, translation]) => [
            code.toLowerCase(),
            { ...translation, lang: code },
        ]),
    );

    for (const language of languages) {
        const code = language.toLowerCase();
        const [base] = code.split("-");
        const found = translations.get(code) ?? translations.get(base);
        if (found !== undefined) return found;

        // A rule's own words are taken to be English, which beats a language further down.
        if (base === "en") break;
    }

    return { text: rule.text, hint: rule.hint };
};

/** Like `Verso 2026.11-dev`, from an instance's `version`, if it says so. */
export const versoVersion = (version: string): string | undefined =>
    /\(compatible; (Verso [^)]+)\)$/.exec(version)?.[1];
