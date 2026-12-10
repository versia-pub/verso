/**
 * Seeds that make notifications for the viewer, and follow requests.
 * @module
 */
import type { Cast, CastName, Member } from "./cast.ts";
import { followed, mentionOf, photo, type Seed, type Stage, viewerPost } from "./stage.ts";

const people: readonly CastName[] = ["plain", "emoji", "rtl", "custom", "long"];

/** The cast members named in `names`, signed in. */
const members = (cast: Cast, names: readonly CastName[] = people): Promise<Member[]> =>
    Promise.all(names.map((name) => cast.member(name)));

/** Has every cast member do something to a new post of the viewer, with the status's id. */
const toViewerPost = async (
    stage: Stage,
    text: string,
    act: (member: Member, statusId: string, n: number) => Promise<unknown>,
): Promise<void> => {
    const post = await viewerPost(stage, text);

    for (const [n, member] of (await members(stage.cast)).entries()) await act(member, post.id, n);
};

const reactions = ["👍", "🎉", "❤️", "😂", "👀"];

/** Locks the viewer's account or not, and has `count` strangers follow it. */
const follow = async (stage: Stage, locked: boolean, count: number): Promise<void> => {
    await stage.client.accounts.updateCredentials({ locked });

    for (let i = 0; i < count; i++) {
        const stranger = await stage.cast.stranger();
        await stranger.client.accounts.follow(stage.me.id);
    }
};

/** The seeds of notifications. */
export const notificationSeeds: readonly Seed[] = [
    {
        id: "likes",
        label: "Likes",
        run: (stage) =>
            toViewerPost(
                stage,
                "A post that several people like.",
                (member, id) => member.client.statuses.favourite(id),
            ),
    },
    {
        id: "boost-notifications",
        label: "Boosts",
        run: (stage) =>
            toViewerPost(
                stage,
                "A post that several people boost.",
                (member, id) => member.client.statuses.reblog(id),
            ),
    },
    {
        id: "reactions",
        label: "Reactions",
        run: (stage) =>
            toViewerPost(
                stage,
                "A post that people react to.",
                (member, id, n) =>
                    member.client.statuses.react(id, reactions[n % reactions.length]),
            ),
    },
    {
        id: "replies",
        label: "Replies",
        run: async (stage) => {
            const [ada, emi, rtl, custom, long] = await members(stage.cast);
            const me = mentionOf(stage);
            const post = await viewerPost(stage, "A post that gets replies and mentions.");
            const visibility = "public";

            await ada.client.statuses.post({
                status: `${me} a reply to your post.`,
                in_reply_to_id: post.id,
                visibility,
            });
            await emi.client.statuses.post({
                status: `${me} a mention under a warning.`,
                spoiler_text: "A warning",
                visibility,
            });
            const media = await photo(rtl, "wide", 1, "A teal fade");
            await rtl.client.statuses.post({
                status: `${me} a mention with a picture.`,
                media_ids: [media.id],
                visibility,
            });
            await custom.client.statuses.post({
                status: `${me} a mention with a poll.`,
                poll: { options: ["Yes", "No"], expires_in: 3600 },
                visibility,
            });
            await long.client.statuses.post({
                status: `${me} a mention with code:\n\n\`\`\`ts\nconst answer = 42;\n\`\`\``,
                content_type: "text/markdown",
                visibility,
            });
        },
    },
    {
        id: "quote-notifications",
        label: "Quote",
        run: async (stage) => {
            const post = await viewerPost(stage, "A post that gets quoted.");
            const ada = await stage.cast.member("plain");

            await ada.client.statuses.post({
                status: "Quoting you.",
                quoted_status_id: post.id,
                visibility: "public",
            });
        },
    },
    {
        id: "follows",
        label: "Follows",
        run: (stage) => follow(stage, false, 3),
    },
    {
        id: "new-post",
        label: "New post",
        run: async (stage) => {
            const ada = await stage.cast.member("plain");
            await stage.client.accounts.follow(ada.account.id, { notify: true });

            await ada.client.statuses.post({
                status: "A post the viewer is notified of.",
                visibility: "public",
            });
        },
    },
    {
        id: "edits",
        label: "Edits",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const boosted = await ada.client.statuses.post({
                status: "A post the viewer boosts, then it is edited.",
                visibility: "public",
            });
            const quoted = await ada.client.statuses.post({
                status: "A post the viewer quotes, then it is edited.",
                visibility: "public",
            });

            await stage.client.statuses.reblog(boosted.id);
            await stage.client.statuses.post({
                status: "Quoting a post that is edited.",
                quoted_status_id: quoted.id,
                visibility: "public",
            });

            await ada.client.statuses.edit(boosted.id, { status: "A post that was edited." });
            await ada.client.statuses.edit(quoted.id, { status: "A quoted post that was edited." });
        },
    },
    {
        id: "poll-ended",
        label: "Poll ended",
        run: async (stage) => {
            const ada = await followed(stage, "plain");
            const status = await ada.client.statuses.post({
                status: "A poll the viewer votes in, which ends soon.",
                poll: { options: ["Yes", "No"], expires_in: 5 },
                visibility: "public",
            });
            if (status.poll === null) throw new Error("The post has no poll.");

            await stage.client.polls.vote(status.poll.id, [0]);
        },
    },
];

/** The seeds of follow requests, which lock the viewer's account. */
export const requestSeeds: readonly Seed[] = [
    {
        id: "one-request",
        label: "One request",
        run: (stage) => follow(stage, true, 1),
    },
    {
        id: "eight-requests",
        label: "Eight requests",
        run: (stage) => follow(stage, true, 8),
    },
];
