/**
 * Every seed, in the groups the debug menu shows, and a way to run them all.
 * @module
 */
import { notificationSeeds, requestSeeds } from "./seeds-notifications.ts";
import { mediaSeeds } from "./seeds-media.ts";
import { profileSeeds } from "./seeds-profiles.ts";
import { remoteSeeds } from "./seeds-remote.ts";
import { socialSeeds } from "./seeds-social.ts";
import { stairsSeeds } from "./seeds-stairs.ts";
import { textSeeds } from "./seeds-text.ts";
import type { Seed, SeedGroup, Stage } from "./stage.ts";

export type { Seed, SeedGroup, Stage } from "./stage.ts";

/** The seeds, by group. */
export const seedGroups: readonly SeedGroup[] = [
    {
        id: "posts",
        label: "Posts",
        seeds: [...textSeeds, ...mediaSeeds, ...socialSeeds],
    },
    { id: "notifications", label: "Notifications", seeds: notificationSeeds },
    { id: "requests", label: "Follow requests", seeds: requestSeeds },
    { id: "remote", label: "Remote", seeds: remoteSeeds },
    { id: "profiles", label: "Profiles", seeds: profileSeeds },
    // Last, so its posts are the newest in Home.
    { id: "stairs", label: "Under the Stairs", seeds: stairsSeeds },
];

/** A seed that failed. */
export type SeedFailure = { readonly seed: Seed; readonly error: unknown };

/**
 * Runs every seed in order, telling `onStart` which one is about to run, and goes on past one that
 * fails. Gives the failures.
 */
export const runEverything = async (
    stage: Stage,
    onStart: (seed: Seed) => void = () => {},
    groups: readonly SeedGroup[] = seedGroups,
): Promise<SeedFailure[]> => {
    const failures: SeedFailure[] = [];

    for (const seed of groups.flatMap((group) => group.seeds)) {
        onStart(seed);

        try {
            await seed.run(stage);
        } catch (error) {
            failures.push({ seed, error });
        }
    }

    return failures;
};
