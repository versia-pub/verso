/**
 * The conversations of Under the Stairs: a closed poll with its replies, and a long thread.
 * @module
 */
import { answer, followedPerson, person, publish, voteByEach, waitForVotes } from "./across.ts";
import { waitFor } from "./media.ts";
import type { PersonName } from "./people.ts";
import type { Seed } from "./stage.ts";

const day = 86_400;

/** Teo's poll about night trains, which is edited once and ends. */
export const trainSeed: Seed = {
    id: "stairs-train",
    label: "Night train poll",
    run: async (stage) => {
        const teo = await followedPerson(stage, "teo");
        const cleo = await followedPerson(stage, "cleo");
        const mika = await followedPerson(stage, "mika");
        const priya = await followedPerson(stage, "priya");
        const status = "Night train, window or aisle?";
        const options = ["Window", "Aisle", "Depends on the train"];

        const asked = await teo.client.statuses.post({
            status,
            poll: { options, expires_in: day },
            visibility: "public",
        });
        const { poll } = asked;
        if (poll === null) throw new Error("The post has no poll.");

        const votes: readonly (readonly [PersonName, number])[] = [
            ["alexandra", 0],
            ["priya", 0],
            ["mika", 0],
            ["cleo", 1],
            ["juno", 2],
        ];
        await voteByEach(stage, votes, asked);
        await waitForVotes(teo.client, poll.id, votes.length);

        await answer(stage, cleo, asked, "Aisle, I have to get up all the time");
        await answer(
            stage,
            mika,
            asked,
            "window, but only because I get dizzy on the bridges otherwise",
            "heights",
        );
        await answer(stage, priya, asked, "window");

        // Moving the end marks the post as edited, and keeps the votes.
        await teo.client.statuses.edit(asked.id, { status, poll: { options, expires_in: 3 } });
        await waitFor("the poll to end", async () => {
            const counted = await teo.client.polls.get(poll.id);

            return counted.expired ? counted : undefined;
        }, { timeoutMs: 10_000, intervalMs: 250 });
    },
};

/** The question the thread turns on. */
export const ferryQuestion = "Does the late ferry still run in the winter?";

/** A thread that crosses between the instances, about a ferry. */
export const threadSeed: Seed = {
    id: "stairs-thread",
    label: "Ferry thread",
    run: async (stage) => {
        const cleo = await followedPerson(stage, "cleo");
        const mika = await followedPerson(stage, "mika");
        const teo = await followedPerson(stage, "teo");
        const alexandra = await followedPerson(stage, "alexandra");
        const priya = await followedPerson(stage, "priya");
        const juno = await person(stage, "juno");
        const viewer = { client: stage.client, account: stage.me };

        const packing = await publish(stage, cleo.client, {
            status: "Going out to the islands on Saturday! I’ve never been in December, any tips?",
        });
        const boat = await answer(
            stage,
            viewer,
            packing,
            "take the afternoon boat if you can, you get the sunset",
        );
        const question = await answer(stage, mika, boat, ferryQuestion);

        const time = await answer(
            stage,
            viewer,
            question,
            "yeah at 18:40, every day except sunday I think. there’s no indoor seating so dress warm",
        );
        const kiosk = await answer(
            stage,
            mika,
            time,
            "Thank you! Do you know if the kiosk is open too?",
        );
        await answer(stage, viewer, kiosk, "don’t think so, I’d bring something");

        const ticket = await answer(
            stage,
            teo,
            question,
            "The ticket machine on the pier is broken btw. You can pay on board but only by card",
        );
        const since = await answer(
            stage,
            juno,
            ticket,
            "wait is it still broken? it was like that when I went last year",
        );
        await answer(
            stage,
            cleo,
            since,
            "I emailed them about it in November and they said it’s on the list",
        );
        await answer(stage, mika, ticket, "Good to know, thanks! Does the app work too?");
        await answer(stage, priya, ticket, "app worked for me two weeks ago");
        await answer(
            stage,
            alexandra,
            ticket,
            "They did take cash on the morning boat when I was there.",
        );
        await answer(stage, teo, ticket, "ok so card or app, maybe cash");

        await answer(
            stage,
            cleo,
            question,
            "They cancel it when it’s too windy, so call the harbour office first. They do pick up",
        );
    },
};
