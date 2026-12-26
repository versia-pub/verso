/**
 * What someone's profile is like, and how it is set.
 * @module
 */
import type { Client, CredentialAccount } from "../api/mod.ts";
import { ensureEmoji, type Patience, waitFor } from "./media.ts";
import type { Photos } from "./photos.ts";
import { type Colour, makePicture } from "./picture.ts";

const avatarSize = 256;
const emojiSize = 64;

/** The sizes of the pictures made for photos the dev server doesn't have. */
const photoSizes = {
    avatar: { width: avatarSize, height: avatarSize },
    header: { width: 1500, height: 500 },
    background: { width: 1280, height: 720 },
} as const;

/** A photo by name, and the colours of the picture made if the dev server doesn't have it. */
type Photo = { readonly name: string; readonly from: Colour; readonly to: Colour };

/** What a cast member's profile is like. */
export type Profile = {
    readonly username: string;
    readonly displayName?: string;
    /** The colours of a generated avatar. */
    readonly avatar?: readonly [Colour, Colour];
    /** A custom emoji the display name uses, made first. */
    readonly emoji?: string;
    readonly photos?: Readonly<Partial<Record<keyof typeof photoSizes, Photo>>>;
    /** What else the profile says. */
    readonly about?: Pick<
        NonNullable<Parameters<Client["accounts"]["updateCredentials"]>[0]>,
        "note" | "fields_attributes" | "pronouns" | "location" | "birthday" | "timezone"
    >;
};

/**
 * Sets what `profile` says on the account of `client`, and gives the account once its photos show.
 */
export const setProfile = async (
    client: Client,
    profile: Omit<Profile, "username">,
    options: { readonly photos: Photos; readonly patience?: Patience },
): Promise<CredentialAccount> => {
    if (profile.emoji !== undefined) {
        await ensureEmoji(client, profile.emoji, {
            width: emojiSize,
            height: emojiSize,
            from: [255, 120, 40],
            to: [120, 40, 200],
        }, options.patience);
    }

    const photo = async (slot: keyof typeof photoSizes): Promise<Blob | undefined> => {
        const wanted = profile.photos?.[slot];
        if (wanted === undefined) return undefined;

        const { name, from, to } = wanted;

        return await options.photos(name, { ...photoSizes[slot], from, to });
    };
    const [from, to] = profile.avatar ?? [];
    const made = from && to && makePicture({ ...photoSizes.avatar, from, to });

    const account = await client.accounts.updateCredentials({
        ...profile.about,
        display_name: profile.displayName,
        avatar: await photo("avatar") ?? made,
        header: await photo("header"),
        background: await photo("background"),
    });
    if (profile.photos === undefined) return account;

    const { avatar, header, background } = profile.photos;

    // The default pictures have the account's id in their address. Until its own are processed, the
    // other instance would be told of those.
    return await waitFor(`the pictures of ${account.username} to be processed`, async () => {
        const now = await client.accounts.verifyCredentials();
        const uploaded = (url: string): boolean => !url.includes(`/accounts/${now.id}/`);
        const shows = (!avatar || uploaded(now.avatar)) && (!header || uploaded(now.header)) &&
            (!background || now.background !== null);

        return shows ? now : undefined;
    }, options.patience);
};
