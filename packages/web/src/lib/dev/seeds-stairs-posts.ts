/**
 * The posts of Under the Stairs: the older, quieter ones, and those at the top of Home.
 * @module
 */
import type { Status, StatusCreate } from "../api/mod.ts";
import {
    byEach,
    followedPerson,
    heardFrom,
    person,
    publish,
    viewerFor,
    voteByEach,
    waitForVotes,
} from "./across.ts";
import type { PersonName } from "./people.ts";
import { attach, type Seed, type Stage, viewerPost } from "./stage.ts";

const day = 86_400;

const markdown = "text/markdown";

// The server keeps line breaks, so a paragraph is one line.
const gardenLog = (viewer: string): string =>
    "# Garden log, week 51\n\nNot much to report. The **orache** is up, the sage ~~died~~ might come " +
    "back, and the H2O in the hose froze. Longer version on [garden.example](https://garden.example), " +
    `which ${viewer} hosts for me.

## What came up

1. Red orache, *all of it*
2. Borage
   - tray one: 40
   - tray two: none

| Bed   | Low   | High | Notes          |
| ----- | ----- | ---- | -------------- |
| North | −3 °C | 4 °C | Fleece on      |
| South | 1 °C  | 9 °C | Open the vents |

> Water in the morning, otherwise it freezes overnight.

### Reading the sensor

Press \`Ctrl\` + \`R\` to refresh, or call \`read()\`:

\`\`\`ts
const { low, high } = await bed.read("north");
if (low < 0) fleece.on();
\`\`\`

**Seed list**
Borage: 2025, forty left
Red orache: 2026, twelve left

---

The sign in the photo says 庭 (にわ), which means garden.`;

const nightTrain =
    "## packing list for the night train\n\n**earplugs**, *two* chargers, ~~laptop~~ work laptop, " +
    `and the tickets in \`~/trips/2026\`. full [list](https://nour.example/packing) here

- blanket, they don’t give you one anymore
- food, the café car closes at 22

> Passengers must be on board 10 minutes before departure.

\`\`\`
rsync -a ~/trips/2026 phone:
\`\`\``;
/** The viewer's posts that other seeds act on or make. */
export const viewerPosts = {
    chillies: {
        status: "this is the guide I used for my chillies last winter, most of them made it " +
            "https://garden.example/chillies",
        visibility: "public",
    },
    moved: {
        status: "finally moved my site off the laptop, it runs on the old thinkcentre under the " +
            "stairs now. took all evening because I forgot how systemd timers work. " +
            "I wrote it down here https://nour.example/stairs #selfhosting",
        visibility: "public",
    },
    dinner: {
        status: "dinner on friday, dumplings or tacos?",
        poll: { options: ["Dumplings", "Tacos"], expires_in: day },
        visibility: "public",
    },
    pictures: { status: "some pics from sunday’s walk", visibility: "public" },
} satisfies Record<string, StatusCreate>;

/** The viewer's newest post that begins as `draft` does, which is posted if there is none. */
export const viewerPostOnce = async (
    stage: Stage,
    draft: StatusCreate & { readonly status: string },
): Promise<Status> => {
    const opening = draft.status.slice(0, 30);
    for await (const post of await stage.client.accounts.statuses(stage.me.id, { limit: 40 })) {
        if (post.content.includes(opening)) return post;
    }

    return await stage.client.statuses.post(draft);
};

/** Older posts, which sit below the rest. */
export const quietSeed: Seed = {
    id: "stairs-quiet",
    label: "Quiet posts",
    run: async (stage) => {
        const mika = await followedPerson(stage, "mika");
        const cleo = await followedPerson(stage, "cleo");
        const teo = await followedPerson(stage, "teo");
        const deals = await person(stage, "best_deals");

        await publish(stage, deals.client, {
            status: "Buy followers at a discount. Real people, fast.",
        });
        await publish(stage, cleo.client, {
            status: "Last sunflower. Something has been eating it, probably snails",
            media_ids: await attach(stage, cleo.client, ["petals"]),
        });
        await publish(stage, teo.client, {
            status: "The 07:12 was on time today, first time this month I think",
        });
        await publish(stage, mika.client, {
            status: "Two from Saturday, around noon and then at six",
            media_ids: await attach(stage, mika.client, ["waves", "pier"]),
        });
        await publish(stage, mika.client, {
            status: "I brought three rolls and only shot one because it rained all weekend :(",
        });
        await publish(stage, mika.client, {
            status: "The pier again this morning #winterlight",
            media_ids: await attach(stage, mika.client, ["pier"]),
        });
        await publish(stage, mika.client, {
            status: "From the dunes last week, there is still sand in my bag #winterlight",
            media_ids: await attach(stage, mika.client, ["dunes"]),
        });
        await publish(stage, cleo.client, {
            status: "The orache is up!! I only sowed it on Monday",
        });

        const borage = await publish(stage, cleo.client, {
            status: "First borage flower!! In December??",
        });
        const log = await publish(stage, cleo.client, {
            status: gardenLog(`@${(await viewerFor(stage, "cleo")).acct}`),
            content_type: markdown,
        });
        const reactions: readonly (readonly [Status, string, readonly PersonName[]])[] = [
            [borage, "🌱", ["teo", "alexandra", "priya", "mika"]],
            [log, "🌱", ["teo", "alexandra", "priya", "mika"]],
            [log, "🥶", ["teo", "priya"]],
        ];
        for (const [post, emoji, names] of reactions) {
            await byEach(
                stage,
                names,
                post,
                (client, there) => client.statuses.react(there.id, emoji),
            );
        }

        await stage.client.statuses.post({
            status: nightTrain,
            content_type: markdown,
            visibility: "public",
        });
        await publish(stage, mika.client, {
            status: "I slipped on the rocks for this one, there is a bit of blood in the second " +
                "picture",
            media_ids: await attach(stage, mika.client, ["pier", "dunes"]),
            sensitive: true,
        });
    },
};

/** Posts the viewer's dinner poll, which people and two strangers vote in. */
const postDinnerPoll = async (stage: Stage): Promise<void> => {
    const post = await stage.client.statuses.post(viewerPosts.dinner);
    const { poll } = post;
    if (poll === null) throw new Error("The post has no poll.");

    const votes: readonly (readonly [PersonName, number])[] = [
        ["teo", 0],
        ["alexandra", 0],
        ["priya", 1],
        ["mika", 0],
        ["cleo", 1],
    ];
    await voteByEach(stage, votes, post);
    const strangers = [0, 1];
    for (const choice of strangers) {
        const stranger = await stage.cast.stranger();
        await stranger.client.polls.vote(poll.id, [choice]);
    }

    await waitForVotes(stage.client, poll.id, votes.length + strangers.length);
};

/** The posts at the top of Home, the newest last. */
export const homeSeed: Seed = {
    id: "stairs-home",
    label: "Home",
    run: async (stage) => {
        const teo = await followedPerson(stage, "teo");
        const mika = await followedPerson(stage, "mika");
        const alexandra = await followedPerson(stage, "alexandra");

        const gone = await teo.client.statuses.post({
            status: "Are you around this week?",
            visibility: "public",
        });
        await stage.client.statuses.post({
            status: "in bergen until monday, juno is looking after the cat.\n" +
                "text me if the server goes down",
            in_reply_to_id: gone.id,
            visibility: "public",
        });
        await teo.client.statuses.delete(gone.id);

        const chillies = await stage.client.statuses.post(viewerPosts.chillies);
        await byEach(
            stage,
            ["mika"],
            chillies,
            (client, there) => client.statuses.reblog(there.id),
        );
        await heardFrom(stage, "mika", () => stage.client.statuses.rebloggedBy(chillies.id));

        await publish(stage, mika.client, {
            status: "ok I did not expect her to go back to the house",
            spoiler_text: "finale spoilers",
        });

        const slow = await viewerPost(
            stage,
            "if you go to bergen take the slow train, and sit on the left",
        );
        await publish(stage, alexandra.client, {
            status: "Seconding this. We did the whole line last winter and the views really are " +
                "better on that side.",
            quoted_status_id: slow.id,
        });

        await postDinnerPoll(stage);

        await publish(stage, mika.client, {
            status: "Some pictures from the coast this week! The last one is from Thursday, " +
                "I almost missed the ferry because of it",
            media_ids: await attach(stage, mika.client, ["waves", "pier", "lake", "dunes"]),
        });

        const moved = await stage.client.statuses.post(viewerPosts.moved);
        const reactions: readonly (readonly [string, readonly PersonName[]])[] = [
            ["🎉", ["teo", "alexandra", "priya", "cleo"]],
            ["👀", ["teo", "mika"]],
            ["🐈", ["teo", "alexandra", "priya", "mika", "cleo", "juno"]],
        ];
        for (const [emoji, names] of reactions) {
            await byEach(
                stage,
                names,
                moved,
                (client, there) => client.statuses.react(there.id, emoji),
            );
        }
        await byEach(
            stage,
            ["alexandra", "priya", "cleo"],
            moved,
            (client, there) => client.statuses.favourite(there.id),
        );
        // A stranger's boost, since one from someone followed would sit above the post in Home.
        await (await stage.cast.stranger()).client.statuses.reblog(moved.id);
    },
};
