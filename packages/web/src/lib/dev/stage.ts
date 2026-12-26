/**
 * What a seed works with, and the small steps seeds share.
 * @module
 */
import type { Client, CredentialAccount, MediaAttachment, Status } from "../api/mod.ts";
import type { Cast, CastName, Member } from "./cast.ts";
import { uploadFile, uploadPicture } from "./media.ts";
import type { Photos } from "./photos.ts";
import type { Colour } from "./picture.ts";

/** Where a seed acts: the viewer, who is signed in to the app, and the cast on both instances. */
export type Stage = {
    readonly client: Client;
    readonly me: CredentialAccount;
    readonly cast: Cast;
    /** The cast on the second instance, `remote.test`. */
    readonly remote: Cast;
    readonly photos: Photos;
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

/** The photos posts show: what each is of, and the colours of the picture made if it is missing. */
const scenes = {
    waves: {
        description: "Turquoise surf running up a white beach, seen from above.",
        from: [20, 110, 160],
        to: [210, 225, 235],
    },
    pier: {
        description: "A wooden jetty running into still water at sunset.",
        from: [150, 120, 180],
        to: [30, 60, 70],
    },
    lake: {
        description: "A grassy lake shore with snowy mountains behind.",
        from: [70, 150, 210],
        to: [80, 110, 40],
    },
    dunes: {
        description: "Footprints through sand dunes with dry grass in low sun.",
        from: [200, 180, 140],
        to: [70, 70, 80],
    },
    petals: {
        description: "Yellow sunflower petals against a pale blue sky.",
        from: [250, 200, 80],
        to: [200, 225, 230],
    },
} as const satisfies Record<string, { description: string; from: Colour; to: Colour }>;

/** A photo a post can show. */
export type Scene = keyof typeof scenes;

/** Uploads the photo of each of `names` as the owner of `client`, described, and gives their ids. */
export const attach = (
    stage: Stage,
    client: Client,
    names: readonly Scene[],
): Promise<string[]> =>
    Promise.all(names.map(async (name) => {
        const { description, from, to } = scenes[name];
        const file = await stage.photos(name, { width: 1200, height: 900, from, to });

        return (await uploadFile(client, file, description)).id;
    }));
