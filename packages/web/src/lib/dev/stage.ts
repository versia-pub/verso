/**
 * What a seed works with, and the small steps seeds share.
 * @module
 */
import type { Client, CredentialAccount, MediaAttachment, Status } from "../api/mod.ts";
import type { Cast, CastName, Member } from "./cast.ts";
import { uploadPicture } from "./media.ts";
import type { Colour } from "./picture.ts";

/** Where a seed acts: the viewer, who is signed in to the app, and the cast on both instances. */
export type Stage = {
    readonly client: Client;
    readonly me: CredentialAccount;
    readonly cast: Cast;
    /** The cast on the second instance, `remote.test`. */
    readonly remote: Cast;
};

/** One thing to fill the instance with, which can be run again and again. */
export type Seed = {
    readonly id: string;
    readonly label: string;
    readonly run: (stage: Stage) => Promise<void>;
};

/** Seeds that belong together. */
export type SeedGroup = {
    readonly id: string;
    readonly label: string;
    readonly seeds: readonly Seed[];
};

/** A cast member, whom the viewer follows, so what they post shows in the home feed. */
export const followed = async (stage: Stage, name: CastName): Promise<Member> => {
    const member = await stage.cast.member(name);
    await stage.client.accounts.follow(member.account.id);

    return member;
};

/** How the viewer is mentioned in text. */
export const mentionOf = (stage: Stage): string => `@${stage.me.acct}`;

/** How a cast member is mentioned in text. */
export const mentionOfMember = (member: Member): string => `@${member.account.acct}`;

/** A post by the viewer for others to react to, and gives it. */
export const viewerPost = (stage: Stage, text: string): Promise<Status> =>
    stage.client.statuses.post({ status: text, visibility: "public" });

const shapes = {
    wide: { width: 800, height: 450 },
    tall: { width: 450, height: 800 },
    square: { width: 600, height: 600 },
} as const;

export type Shape = keyof typeof shapes;

const palette: readonly (readonly [Colour, Colour])[] = [
    [[250, 200, 60], [220, 60, 80]],
    [[60, 200, 180], [40, 60, 180]],
    [[170, 90, 230], [250, 140, 120]],
    [[120, 220, 90], [20, 110, 120]],
];

/** Uploads a picture of a `shape`, in the colours of the `n`th of a few, as `member`. */
export const photo = (
    member: Member,
    shape: Shape,
    n: number,
    description?: string,
): Promise<MediaAttachment> => {
    const [from, to] = palette[n % palette.length];

    return uploadPicture(member.client, { ...shapes[shape], from, to }, description);
};
