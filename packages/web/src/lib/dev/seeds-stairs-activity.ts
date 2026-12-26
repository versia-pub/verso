/**
 * What happens to the viewer of Under the Stairs: their lists, notifications and requests.
 * @module
 */
import {
    accountHere,
    byEach,
    followedPerson,
    heardFrom,
    person,
    publish,
    viewerFor,
    waitForRelationship,
} from "./across.ts";
import type { PersonName } from "./people.ts";
import { viewerPostOnce, viewerPosts } from "./seeds-stairs-posts.ts";
import { attach, type Seed } from "./stage.ts";

/** The viewer's lists. */
export const lists: readonly {
    readonly title: string;
    readonly members: readonly PersonName[];
    readonly exclusive?: boolean;
}[] = [
    { title: "Reading list", members: ["teo", "mika", "cleo"] },
    // An exclusive list takes its members off Home, so it holds nobody Home should show.
    { title: "Friends", members: ["priya"], exclusive: true },
    { title: "Garden", members: ["cleo"] },
    { title: "Trains", members: ["teo"] },
];

/** Makes the viewer's lists, or adds who is missing to those there are. */
export const listSeed: Seed = {
    id: "stairs-lists",
    label: "Lists",
    run: async (stage) => {
        const made = await stage.client.lists.list();

        for (const { title, members, exclusive } of lists) {
            const list = made.find((other) => other.title === title) ??
                await stage.client.lists.create({ title, replies_policy: "list", exclusive });
            const { items } = await stage.client.lists.accounts(list.id, { limit: 0 });
            const present = new Set(items.map((account) => account.id));

            const missing = [];
            for (const name of members) {
                await followedPerson(stage, name);
                const { id } = await accountHere(stage, name);
                if (!present.has(id)) missing.push(id);
            }
            if (missing.length > 0) await stage.client.lists.addAccounts(list.id, missing);
        }
    },
};
const mentions: readonly (readonly [PersonName, string])[] = [
    ["cleo", "I think you’re overwatering the chillies tbh"],
    ["teo", "is the server slow for you too or is it my wifi"],
    ["mika", "are you coming on Friday?"],
];

/** Notifications of every kind the viewer's posts can get, oldest first. */
export const notificationSeed: Seed = {
    id: "stairs-notifications",
    label: "Notifications",
    run: async (stage) => {
        const chillies = await viewerPostOnce(stage, viewerPosts.chillies);
        const moved = await viewerPostOnce(stage, viewerPosts.moved);
        const dinner = await viewerPostOnce(stage, viewerPosts.dinner);
        await followedPerson(stage, "teo");

        await byEach(
            stage,
            ["juno"],
            chillies,
            (client, there) => client.statuses.reblog(there.id),
        );
        await heardFrom(stage, "juno", () => stage.client.statuses.rebloggedBy(chillies.id));
        await byEach(
            stage,
            ["mika"],
            moved,
            (client, there) => client.statuses.favourite(there.id),
        );
        await heardFrom(stage, "mika", () => stage.client.statuses.favouritedBy(moved.id));
        await byEach(
            stage,
            ["cleo"],
            chillies,
            (client, there) => client.statuses.react(there.id, "🎉"),
        );
        await heardFrom(stage, "cleo", async () => {
            const { reactions } = await stage.client.statuses.get(chillies.id);

            // Who reacted is a 404 until somebody has.
            return reactions.some((reaction) => reaction.name === "🎉")
                ? await stage.client.statuses.reactedBy(chillies.id, "🎉")
                : { items: [] };
        });

        const pictures = await stage.client.statuses.post({
            ...viewerPosts.pictures,
            media_ids: await attach(stage, stage.client, ["pier", "waves", "lake", "dunes"]),
        });
        await byEach(
            stage,
            ["teo"],
            pictures,
            (client, there) => client.statuses.reblog(there.id),
        );

        for (const [name, text] of mentions) {
            const { client } = await person(stage, name);
            const { acct } = await viewerFor(stage, name);

            await publish(stage, client, { status: `@${acct} ${text}` });
        }

        for (const name of ["mika", "teo", "cleo", "juno", "alexandra"] as const) {
            await byEach(
                stage,
                [name],
                dinner,
                (client, there) => client.statuses.favourite(there.id),
            );
            await heardFrom(stage, name, () => stage.client.statuses.favouritedBy(dinner.id));
        }
    },
};

/** Locks the viewer's account and has two people ask to follow it. */
export const requestSeed: Seed = {
    id: "stairs-requests",
    label: "Two requests",
    run: async (stage) => {
        await stage.client.accounts.updateCredentials({ locked: true });

        for (const name of ["juno", "priya"] as const) {
            const { client } = await person(stage, name);
            const viewer = await viewerFor(stage, name);
            const { id } = await accountHere(stage, name);

            // Someone who follows already can't ask. The two could arrive in either order, so the
            // follow waits until the unfollow is through.
            await client.accounts.unfollow(viewer.id);
            await waitForRelationship(
                stage,
                id,
                `${name} to unfollow you`,
                (relationship) => !relationship.requested_by && !relationship.followed_by,
            );
            await client.accounts.follow(viewer.id);
            await waitForRelationship(
                stage,
                id,
                `${name} to ask to follow`,
                (relationship) => relationship.requested_by,
            );
        }
    },
};
