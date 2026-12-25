/**
 * The emoji the picker shows, custom and Unicode, in sections, and the search over them.
 * @module
 */
import type { Client, CustomEmoji } from "../../api/mod.ts";
import { compare, rank, type Ranked } from "./emoji-rank.ts";
import type { Toned } from "./skin-tone.ts";

/** An emoji to show and insert. `text` is what goes in the post: a character or a custom code. */
export type Emoji = {
    /** Without the colons. */
    readonly shortcode: string;
    readonly label: string;
    readonly text: string;
    /** The picture of a custom emoji. */
    readonly url?: string;
    /** The Unicode emoji's variants, for `withTone`. */
    readonly toned?: Toned;
};

/** A titled run of emoji. */
export type EmojiSection = {
    readonly id: string;
    readonly label: string;
    readonly emoji: readonly Emoji[];
};

/** An entry of `emojibase-data`'s compact dataset. */
export type CompactEmoji = Toned & {
    readonly label: string;
    readonly group?: number;
    readonly order?: number;
    readonly tags?: readonly string[];
};

/** The groups of `emojibase-data`'s messages. */
export type EmojiMessages = {
    readonly groups: readonly {
        readonly key: string;
        readonly message: string;
        readonly order: number;
    }[];
};

/** Unicode emoji's shortcodes by hexcode, as `emojibase-data` has them. */
export type UnicodeShortcodes = Record<string, string | string[]>;

/** The calls the catalog makes. */
export type EmojiCatalogApi = { emojis: Pick<Client["emojis"], "list"> };

/** What the catalog loads its Unicode data with. */
export type EmojiCatalogLoaders = {
    loadCompact?: () => Promise<readonly CompactEmoji[]>;
    loadMessages?: () => Promise<EmojiMessages>;
    loadShortcodes?: () => Promise<UnicodeShortcodes>;
};

/** A Unicode emoji with the words that find it, each with how much worse than a name it ranks. */
type Indexed = { emoji: Emoji; terms: { term: string; penalty: number; shortcode: boolean }[] };

type UnicodeData = { sections: EmojiSection[]; index: Indexed[] };

/** How much worse a match on a tag ranks than one on a name. */
const tagPenalty = 3;

const loadCompact = async (): Promise<readonly CompactEmoji[]> =>
    (await import("emojibase-data/en/compact.json", { with: { type: "json" } })).default;

const loadMessages = async (): Promise<EmojiMessages> =>
    (await import("emojibase-data/en/messages.json", { with: { type: "json" } })).default;

const loadShortcodes = async (): Promise<UnicodeShortcodes> =>
    (await import("emojibase-data/en/shortcodes/iamcal.json", { with: { type: "json" } })).default;

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const toUnicodeData = (
    compact: readonly CompactEmoji[],
    messages: EmojiMessages,
    shortcodes: UnicodeShortcodes,
): UnicodeData => {
    const sections: EmojiSection[] = [];
    const index: Indexed[] = [];
    const groups = [...messages.groups].sort((a, b) => a.order - b.order);

    for (const group of groups) {
        // The bare skin-tone modifiers and hair components are only parts of other emoji.
        if (group.key === "component") continue;

        const emoji: Emoji[] = [];
        const entries = compact.filter((entry) => entry.group === group.order).sort((a, b) =>
            (a.order ?? 0) - (b.order ?? 0)
        );

        for (const entry of entries) {
            const found = shortcodes[entry.hexcode] ?? [];
            const names = Array.isArray(found) ? found : [found];
            const picked: Emoji = {
                shortcode: names[0] ?? entry.label.replaceAll(" ", "_"),
                label: entry.label,
                text: entry.unicode,
                toned: entry,
            };

            emoji.push(picked);
            index.push({
                emoji: picked,
                terms: [
                    ...names.map((term) => ({ term, penalty: 0, shortcode: true })),
                    { term: entry.label.replaceAll(" ", "_"), penalty: 0, shortcode: false },
                    ...(entry.tags ?? []).map((term) => ({
                        term,
                        penalty: tagPenalty,
                        shortcode: false,
                    })),
                ],
            });
        }
        if (emoji.length > 0) {
            sections.push({ id: group.key, label: capitalise(group.message), emoji });
        }
    }

    return { sections, index };
};

const pickerEmoji = (emoji: CustomEmoji): Emoji => ({
    shortcode: emoji.shortcode,
    label: emoji.shortcode,
    text: `:${emoji.shortcode}:`,
    url: emoji.url,
});

const customSections = (custom: readonly CustomEmoji[]): EmojiSection[] => {
    const byCategory = new Map<string | null, Emoji[]>();

    for (const emoji of custom) {
        if (!emoji.visible_in_picker) continue;

        const list = byCategory.get(emoji.category) ?? [];
        list.push(pickerEmoji(emoji));
        byCategory.set(emoji.category, list);
    }

    return [...byCategory].sort(([a], [b]) =>
        a === null ? (b === null ? 0 : -1) : b === null ? 1 : a.localeCompare(b)
    ).map(([category, emoji]) => ({
        id: category === null ? "custom" : `custom:${category}`,
        label: category ?? "Custom",
        emoji,
    }));
};

/** `items` in rows of `columns`, the last row maybe shorter. At least one column. */
export const rowsOf = <T>(items: readonly T[], columns: number): T[][] => {
    const size = Math.max(1, Math.floor(columns));
    const rows: T[][] = [];

    for (let start = 0; start < items.length; start += size) {
        rows.push(items.slice(start, start + size));
    }

    return rows;
};

/** The instance's custom emoji and the Unicode ones, as sections to browse and to search. */
export class EmojiCatalog {
    readonly #api: EmojiCatalogApi;
    readonly #loaders: Required<EmojiCatalogLoaders>;
    #custom?: Promise<CustomEmoji[]>;
    #unicode?: Promise<UnicodeData>;

    /** The instance's custom emoji, once a load of them has finished. */
    loadedCustom: readonly Emoji[] = [];

    constructor(api: EmojiCatalogApi, loaders: EmojiCatalogLoaders = {}) {
        this.#api = api;
        this.#loaders = {
            loadCompact: loaders.loadCompact ?? loadCompact,
            loadMessages: loaders.loadMessages ?? loadMessages,
            loadShortcodes: loaders.loadShortcodes ?? loadShortcodes,
        };
    }

    /**
     * The sections to browse: custom emoji by category, those without one first, then the Unicode
     * groups. Throws if a load fails; the next call tries again.
     */
    async sections(): Promise<EmojiSection[]> {
        const [custom, unicode] = await Promise.all([this.#customEmojis(), this.#unicodeData()]);

        return [...customSections(custom), ...unicode.sections];
    }

    /**
     * The emoji whose shortcode, name or tag fits `query`, best first. Custom emoji match by
     * shortcode, and a tag fits worse than a name. Throws if a load fails.
     */
    async search(query: string): Promise<Emoji[]> {
        // Names are kept with underscores for spaces, like shortcodes.
        const wanted = query.trim().toLowerCase().replaceAll(/\s+/g, "_");
        if (wanted === "") return [];

        const [custom, unicode] = await Promise.all([this.#customEmojis(), this.#unicodeData()]);
        const found: (Ranked & { emoji: Emoji })[] = [];

        for (const emoji of custom) {
            const fit = emoji.visible_in_picker ? rank(emoji.shortcode, wanted) : undefined;
            if (fit === undefined) continue;

            found.push({
                rank: fit,
                custom: true,
                shortcode: emoji.shortcode,
                emoji: pickerEmoji(emoji),
            });
        }

        for (const { emoji, terms } of unicode.index) {
            let best: (Ranked & { named: boolean }) | undefined;

            for (const { term, penalty, shortcode } of terms) {
                const fit = rank(term, wanted);
                if (fit === undefined) continue;

                const candidate = {
                    rank: fit + penalty,
                    custom: false,
                    shortcode: term,
                    named: shortcode,
                };
                if (!best || compare(candidate, best) < 0) best = candidate;
            }
            if (!best) continue;

            found.push({
                rank: best.rank,
                custom: false,
                shortcode: best.shortcode,
                emoji: best.named ? { ...emoji, shortcode: best.shortcode } : emoji,
            });
        }

        return found.sort(compare).map(({ emoji }) => emoji);
    }

    // The loads are shared by every call. A failed one is dropped, so the next call retries.
    #customEmojis(): Promise<CustomEmoji[]> {
        this.#custom ??= this.#api.emojis.list().then((custom) => {
            this.loadedCustom = custom.map(pickerEmoji);

            return custom;
        }).catch((error) => {
            this.#custom = undefined;

            throw error;
        });

        return this.#custom;
    }

    #unicodeData(): Promise<UnicodeData> {
        this.#unicode ??= Promise.all([
            this.#loaders.loadCompact(),
            this.#loaders.loadMessages(),
            this.#loaders.loadShortcodes(),
        ]).then(([compact, messages, shortcodes]) => toUnicodeData(compact, messages, shortcodes))
            .catch((error) => {
                this.#unicode = undefined;

                throw error;
            });

        return this.#unicode;
    }
}
