/**
 * The seeds of Under the Stairs, a small community: its people, and every seed in order.
 * @module
 */
import { accountHere, followedPerson, person, viewerFor, waitForRelationship } from "./across.ts";
import { nour, type PersonName } from "./people.ts";
import { setProfile } from "./profile.ts";
import { listSeed, notificationSeed, requestSeed } from "./seeds-stairs-activity.ts";
import { homeSeed, quietSeed } from "./seeds-stairs-posts.ts";
import { threadSeed, trainSeed } from "./seeds-stairs-thread.ts";
import type { Seed, Stage } from "./stage.ts";

const followedByViewer: readonly PersonName[] = ["teo", "alexandra", "priya", "mika", "cleo"];
const followersOfViewer: readonly PersonName[] = ["mika", "cleo", "teo"];

/** Has `name` follow the viewer, and waits until the viewer's instance knows. */
const followViewer = async (stage: Stage, name: PersonName): Promise<void> => {
    const { client } = await person(stage, name);
    await client.accounts.follow((await viewerFor(stage, name)).id);

    const { id } = await accountHere(stage, name);
    await waitForRelationship(
        stage,
        id,
        `${name} to follow you`,
        (relationship) => relationship.followed_by,
    );
};

const peopleSeed: Seed = {
    id: "stairs-people",
    label: "People",
    run: async (stage) => {
        // Unlocked, so those who follow below don't have to ask.
        await stage.client.accounts.updateCredentials({ locked: false });
        await setProfile(stage.client, nour, { photos: stage.photos });
        await stage.client.accounts.deleteHeader();

        for (const name of ["juno", "best_deals"] as const) await person(stage, name);
        for (const name of followedByViewer) await followedPerson(stage, name);
        for (const name of followersOfViewer) await followViewer(stage, name);

        const mika = await accountHere(stage, "mika");
        await stage.client.accounts.note(mika.id, "met on the ferry to bergen");
    },
};

/** The seeds of Under the Stairs, oldest first. */
export const stairsSeeds: readonly Seed[] = [
    peopleSeed,
    quietSeed,
    trainSeed,
    threadSeed,
    homeSeed,
    listSeed,
    notificationSeed,
    requestSeed,
];
