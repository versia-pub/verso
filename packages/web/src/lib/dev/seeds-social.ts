/**
 * Seeds of posts that people answer: polls, quotes, threads, boosts and reactions.
 * @module
 */
import type { Status } from "../api/mod.ts";
import type { Member } from "./cast.ts";
import { waitFor } from "./media.ts";
import { followed, mentionOfMember, type Seed, viewerPost } from "./stage.ts";

const hour = 3600;

/** Has each of `voters` vote for the options in the matching entry of `choices`. */
const vote = async (
    poll: NonNullable<Status["poll"]>,
    voters: readonly Member[],
    choices: readonly (readonly number[])[],
): Promise<void> => {
    for (const [i, voter] of voters.entries()) {
        await voter.client.polls.vote(poll.id, choices[i]);
    }
};

/** A reply by `by` to `to`, in the text a client writes: with the mention of who it answers. */
const reply = (by: Member, to: Status, toBy: Member, text: string): Promise<Status> =>
    by.client.statuses.post({
        status: `${mentionOfMember(toBy)} ${text}`,
        in_reply_to_id: to.id,
        visibility: "public",
    });

/** The seeds of posts people answer. */
export const socialSeeds: readonly Seed[] = [
    {
        id: "polls",
        label: "Polls",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const voters = await Promise.all(
                (["emoji", "rtl", "custom"] as const).map((name) => stage.cast.member(name)),
            );
            const ask = async (
                text: string,
                poll: { multiple?: boolean; hide_totals?: boolean; expires_in: number },
            ) => {
                const status = await ada.client.statuses.post({
                    status: text,
                    poll: { options: ["Tea", "Coffee", "Water"], ...poll },
                    visibility: "public",
                });
                if (status.poll === null) throw new Error("The post has no poll.");

                return status.poll;
            };

            await vote(
                await ask("Pick one drink.", { expires_in: hour }),
                voters,
                [[0], [1], [1]],
            );
            await vote(
                await ask("Pick any drinks.", { multiple: true, expires_in: hour }),
                voters,
                [[0, 1], [2], [0, 1, 2]],
            );
            await vote(
                await ask("Votes are hidden until the end.", {
                    hide_totals: true,
                    expires_in: hour,
                }),
                voters,
                [[0], [0], [2]],
            );

            // Long enough for the votes to arrive before it ends.
            const ended = await ask("This poll has ended.", { expires_in: 3 });
            await vote(ended, voters, [[0], [2], [2]]);
            await waitFor("the poll to end", async () => {
                const poll = await ada.client.polls.get(ended.id);

                return poll.expired ? poll : undefined;
            }, { timeoutMs: 10_000, intervalMs: 250 });
        },
    },
    {
        id: "quotes",
        label: "Quotes",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const emi = await followed(stage, "emoji");
            const rtl = await followed(stage, "rtl");

            const original = await ada.client.statuses.post({
                status: "The post that gets quoted.",
                visibility: "public",
            });
            const quote = await emi.client.statuses.post({
                status: "Quoting the post above.",
                quoted_status_id: original.id,
                visibility: "public",
            });
            await rtl.client.statuses.post({
                status: "Quoting a quote.",
                quoted_status_id: quote.id,
                visibility: "public",
            });
        },
    },
    {
        id: "thread",
        label: "Thread",
        run: async (stage) => {
            const [ada, emi, rtl, custom, nameless, long] = await Promise.all(
                (["plain", "emoji", "rtl", "custom", "nameless", "long"] as const).map((name) =>
                    followed(stage, name)
                ),
            );

            const root = await ada.client.statuses.post({
                status: "A question for the thread: what is your favourite season?",
                visibility: "public",
            });
            const one = await reply(emi, root, ada, "Autumn, for the light.");
            const two = await reply(rtl, one, emi, "I prefer the spring.");
            const three = await reply(custom, two, rtl, "Spring is too wet.\n\nSummer, then.");
            const four = await reply(long, three, custom, "Summer has the long evenings.");
            await reply(ada, four, long, "Fair enough, the evenings win.");

            const branch = await reply(nameless, one, emi, "Winter, for the quiet.");
            await reply(ada, branch, nameless, "Quiet and cold, I'll pass.");
        },
    },
    {
        id: "boosts",
        label: "Boosts",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const emi = await followed(stage, "emoji");
            const rtl = await followed(stage, "rtl");

            const post = await ada.client.statuses.post({
                status: "A post that two people boost.",
                visibility: "public",
            });
            await emi.client.statuses.reblog(post.id);
            await rtl.client.statuses.reblog(post.id);

            const mine = await viewerPost(stage, "My own post, which gets boosted.");
            await ada.client.statuses.reblog(mine.id);
        },
    },
    {
        id: "pressable-reactions",
        label: "Reactions to press",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const [emi, rtl, long] = await Promise.all(
                (["emoji", "rtl", "long"] as const).map((name) => stage.cast.member(name)),
            );

            const { id } = await ada.client.statuses.post({
                status: "A post with reactions to press.",
                visibility: "public",
            });
            for (const member of [emi, rtl, long]) await member.client.statuses.react(id, "👍");
            await emi.client.statuses.react(id, "❤️");
            await stage.client.statuses.react(id, "🎉");
            await rtl.client.statuses.react(id, "🎉");
        },
    },
];
