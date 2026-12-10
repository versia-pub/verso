/**
 * Seeds of people and posts from the second dev instance, `remote.test`.
 * @module
 */
import type { Account, Status } from "../api/mod.ts";
import type { CastName, Member } from "./cast.ts";
import { waitFor } from "./media.ts";
import { localDomain, remoteDomain } from "./domains.ts";
import { photo, type Seed, type Stage, viewerPost } from "./stage.ts";

const hour = 3600;

/** The viewer's account, as the second instance sees it. */
const viewerThere = (stage: Stage, member: Member): Promise<Account> =>
    member.client.accounts.lookup(`${stage.me.acct}@${localDomain}`);

/** The account of `member` here, which the first instance fetches if it doesn't know it. */
const hereOf = (stage: Stage, member: Member): Promise<Account> =>
    stage.client.accounts.lookup(`${member.username}@${remoteDomain}`);

/** A member of the remote cast, whom the viewer follows once they have accepted. */
const followedRemote = async (stage: Stage, name: CastName): Promise<Member> => {
    const member = await stage.remote.member(name);
    const account = await hereOf(stage, member);

    await stage.client.accounts.follow(account.id);
    await waitFor(`${member.username} to accept the follow`, async () => {
        const [relationship] = await stage.client.accounts.relationships([account.id]);

        return relationship.following ? relationship : undefined;
    });

    return member;
};

/** The viewer's `post`, as the second instance knows it. */
const postThere = async (member: Member, post: Status): Promise<Status> => {
    const found = await member.client.search({ q: post.uri, type: "statuses", resolve: true });
    const [status] = found.statuses;
    if (status === undefined) throw new Error("The second instance can't find the viewer's post.");

    return status;
};

/** Has the remote cast members named in `people` do something to a new post of the viewer. */
const toViewerPost = async <T>(
    stage: Stage,
    text: string,
    people: readonly (readonly [CastName, T])[],
    act: (member: Member, status: Status, detail: T) => Promise<unknown>,
): Promise<void> => {
    const post = await viewerPost(stage, text);

    for (const [name, detail] of people) {
        const member = await stage.remote.member(name);

        await act(member, await postThere(member, post), detail);
    }
};

const everyone: readonly CastName[] = ["plain", "emoji", "rtl", "custom", "long", "nameless"];

/** The seeds of the second instance. */
export const remoteSeeds: readonly Seed[] = [
    {
        id: "remote-profiles",
        label: "Profiles",
        run: async (stage) => {
            for (const name of everyone) await followedRemote(stage, name);
        },
    },
    {
        id: "remote-posts",
        label: "Posts",
        run: async (stage) => {
            const ada = await followedRemote(stage, "plain");
            const picture = await photo(ada, "wide", 1, "A teal and blue fade");

            await ada.client.statuses.post({
                status: "A post from another instance, with **bold** and a #hashtag.",
                visibility: "public",
            });
            await ada.client.statuses.post({
                status: "The text behind a warning, from another instance.",
                spoiler_text: "Remote spoilers",
                visibility: "public",
            });
            await ada.client.statuses.post({
                status: "A picture from another instance.",
                media_ids: [picture.id],
                visibility: "public",
            });
            await ada.client.statuses.post({
                status: "A poll from another instance.",
                poll: { options: ["Tea", "Coffee"], expires_in: hour },
                visibility: "public",
            });
        },
    },
    {
        id: "remote-follows",
        label: "Follows",
        run: async (stage) => {
            for (const name of ["emoji", "rtl"] as const) {
                const member = await stage.remote.member(name);

                await member.client.accounts.follow((await viewerThere(stage, member)).id);
            }
        },
    },
    {
        id: "remote-replies",
        label: "Replies",
        run: (stage) =>
            toViewerPost(
                stage,
                "A post that people on another instance answer.",
                [["plain", "Hello from afar."], ["custom", "Answering from another instance."]],
                async (member, status, text) => {
                    await member.client.statuses.post({
                        status: `@${(await viewerThere(stage, member)).acct} ${text}`,
                        in_reply_to_id: status.id,
                        visibility: "public",
                    });
                },
            ),
    },
    {
        id: "remote-likes",
        label: "Likes and boosts",
        run: (stage) =>
            toViewerPost(
                stage,
                "A post that people on another instance like and boost.",
                [["plain", false], ["emoji", true], ["rtl", true]],
                async (member, status, boost) => {
                    await member.client.statuses.favourite(status.id);
                    if (boost) await member.client.statuses.reblog(status.id);
                },
            ),
    },
];
