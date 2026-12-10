/**
 * The people seeds act as: a fixed cast with different profiles, and strangers.
 * @module
 */
import { type Client, createClient, type CredentialAccount } from "../api/mod.ts";
import { ensureEmoji, type Patience } from "./media.ts";
import { type Colour, makePicture } from "./picture.ts";
import type { SignIn } from "./sign-in.ts";

/** A member of the cast, signed in. */
export type Member = {
    readonly username: string;
    readonly client: Client;
    readonly account: CredentialAccount;
};

/** What a cast member's profile is like. */
type Profile = {
    readonly username: string;
    readonly displayName?: string;
    /** The colours of a generated avatar. */
    readonly avatar?: readonly [Colour, Colour];
    /** A custom emoji the display name uses, made first. */
    readonly emoji?: string;
};

/** The cast. The display name limit is 60 characters. */
const profiles = {
    plain: {
        username: "seed_ada_01",
        displayName: "Ada Plain",
        avatar: [[250, 190, 60], [200, 60, 90]],
    },
    long: {
        username: "seed_long_02",
        displayName: "Alexandra Bartholomew-Featherstonehaugh de la Montagne III",
    },
    emoji: {
        username: "seed_emoji_03",
        displayName: "Emi 🎉 👩🏽‍💻 🏳️‍🌈",
        avatar: [[60, 200, 160], [30, 70, 160]],
    },
    rtl: { username: "seed_rtl_04", displayName: "مرحبا بالعالم" },
    custom: { username: "seed_custom_05", displayName: "Cus :seed_blob: tom", emoji: "seed_blob" },
    nameless: { username: "seed_nameless_06" },
} as const satisfies Record<string, Profile>;

export type CastName = keyof typeof profiles;

/** The names of the cast, in the order they are listed. */
export const castNames = Object.keys(profiles) as readonly CastName[];

/** The people seeds act as. */
export type Cast = {
    /** The cast member, signed in, with their profile set the first time. */
    readonly member: (name: CastName) => Promise<Member>;
    /** A new account with a random username, each time. */
    readonly stranger: () => Promise<Member>;
};

const avatarSize = 256;
const emojiSize = 64;

/** Sets the profile of `member`, as it is the first time they are used, and gives the account. */
const setProfile = async (
    member: Member,
    profile: Profile,
    patience?: Patience,
): Promise<CredentialAccount> => {
    const { client } = member;
    if (profile.displayName === undefined) return member.account;

    if (profile.emoji !== undefined) {
        await ensureEmoji(client, profile.emoji, {
            width: emojiSize,
            height: emojiSize,
            from: [255, 120, 40],
            to: [120, 40, 200],
        }, patience);
    }

    const [from, to] = profile.avatar ?? [];

    return await client.accounts.updateCredentials({
        display_name: profile.displayName,
        avatar: from && to && makePicture({ width: avatarSize, height: avatarSize, from, to }),
    });
};

/**
 * The cast at the instance at `origin`, signed in with `signIn`, each once: a sign-in that fails
 * is tried again the next time.
 */
export const createCast = (
    options: {
        readonly origin: string;
        readonly signIn: SignIn;
        readonly fetch?: typeof fetch;
        readonly patience?: Patience;
    },
): Cast => {
    const members = new Map<CastName, Promise<Member>>();

    const signedIn = async (username: string): Promise<Member> => {
        const token = await options.signIn(username);
        const client = createClient(options.origin, { token, fetch: options.fetch });

        return { username, client, account: await client.accounts.verifyCredentials() };
    };

    const member = (name: CastName): Promise<Member> => {
        const cached = members.get(name);
        if (cached !== undefined) return cached;

        const profile: Profile = profiles[name];
        const made = signedIn(profile.username).then(async (signed) => ({
            ...signed,
            account: await setProfile(signed, profile, options.patience),
        }));
        members.set(name, made);
        // The caller gets the error; the next use signs in again.
        made.catch(() => members.delete(name));

        return made;
    };

    return {
        member,
        stranger: () =>
            signedIn(`stranger_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`),
    };
};
