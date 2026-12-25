/**
 * The skin tone the emoji picker applies, kept on this device, and the emoji it gives for one.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "../../session/context.ts";
import { type Stored, stored } from "../../session/stored.ts";

const SkinTone = z.union([
    z.literal("default"),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
]);

/** A skin tone, from 1 (light) to 5 (dark), or `default` for the yellow of the base emoji. */
export type SkinTone = z.infer<typeof SkinTone>;

/** The skin tones in the order of their modifiers. */
export const skinTones: readonly SkinTone[] = ["default", 1, 2, 3, 4, 5];

/** The part of an emojibase compact emoji that a tone is picked from. */
export type Toned = {
    readonly hexcode: string;
    readonly unicode: string;
    readonly skins?: readonly { readonly hexcode: string; readonly unicode: string }[];
};

const key = "verso.skin-tone";

/** The code point of the modifier for tone 1, which the others follow. */
const firstModifier = 0x1F3FB;

const isModifier = (point: number): boolean => point >= firstModifier && point <= firstModifier + 4;

/** The tone saved on this device, which is `default` if there is none or it isn't one. */
export const skinTone = (store: KeyValueStore): Stored<SkinTone> =>
    stored(store, key, SkinTone, "default");

/**
 * The character of `emoji` in `tone`: the variant whose modifiers are all that tone's, so a
 * variant of several people counts only if none has another tone. The base one if there is none.
 */
export const withTone = (emoji: Toned, tone: SkinTone): string => {
    if (tone === "default") return emoji.unicode;

    const modifier = firstModifier + tone - 1;
    const skin = emoji.skins?.find(({ hexcode }) => {
        const modifiers = hexcode.split("-").map((part) => Number.parseInt(part, 16))
            .filter(isModifier);

        return modifiers.length > 0 && modifiers.every((point) => point === modifier);
    });

    return skin?.unicode ?? emoji.unicode;
};
