/**
 * What the composer's language select lists.
 * @module
 */
import type { Client } from "../../api/mod.ts";
import { languageName, type LanguageOption, languageOptions, loadLanguages } from "./languages.ts";

type Options = {
    client: () => Client | undefined;
    /** The draft's language, or "" for the default. */
    current: () => string;
    /** The language the account posts in by default, or "" if it has none. */
    accountLanguage: () => string;
    instanceLanguages: () => readonly string[];
    locale: string;
    load?: typeof loadLanguages;
};

/** The language choices for one composer. */
export class Languages {
    readonly #options: Options;
    #all = $state.raw<readonly LanguageOption[]>();
    #loading: Promise<void> | undefined;

    readonly choices: ReturnType<typeof languageOptions>;
    readonly defaultLabel: string;

    constructor(options: Options) {
        this.#options = options;

        // The draft's own language shows even before the list arrives, or when the list lacks it.
        this.choices = $derived.by(() => {
            const current = options.current();
            const known = this.#all ?? [];
            const list = current === "" || known.some(({ code }) => code === current)
                ? known
                : [...known, { code: current, name: current }];

            return languageOptions(
                list,
                [options.accountLanguage(), ...options.instanceLanguages(), current],
                options.locale,
            );
        });
        this.defaultLabel = $derived.by(() => {
            const code = options.accountLanguage();

            return code === "" ? "Default" : `Default (${languageName(code, options.locale)})`;
        });
    }

    /** Fetches the full list, unless it is here. A call while it is on its way waits for it. */
    load(): Promise<void> {
        const client = this.#options.client();
        if (this.#all !== undefined || client === undefined) return Promise.resolve();

        this.#loading ??= (this.#options.load ?? loadLanguages)(client.instance)
            .then((all) => void (this.#all = all))
            .finally(() => this.#loading = undefined);

        return this.#loading;
    }
}
