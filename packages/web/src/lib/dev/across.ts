/**
 * The steps seeds take between the two instances, where each person lives on one of them.
 * @module
 */
import type { Account, Client, Relationship, Status, StatusCreate } from "../api/mod.ts";
import type { CastName, Member } from "./cast.ts";
import { localDomain, remoteDomain } from "./domains.ts";
import { waitFor } from "./media.ts";
import { type PersonName, remotePeople } from "./people.ts";
import { followed, type Stage } from "./stage.ts";

/** Who posts: their client, and their account as their own instance knows it. */
export type Speaker = { readonly client: Client; readonly account: { readonly id: string } };

/** The viewer's account, as the second instance sees it, fetched if it isn't known. */
export const viewerThere = async (stage: Stage, member: Member): Promise<Account> => {
    // Not by address or `me.uri`: both name the first instance's origin, which isn't its domain.
    const uri = `https://${localDomain}${new URL(stage.me.uri).pathname}`;
    const found = await member.client.search({ q: uri, type: "accounts", resolve: true });
    const [account] = found.accounts;
    if (account === undefined) throw new Error("The second instance can't find the viewer.");

    return account;
};

/** The account of the second instance's `member` here, fetched if it isn't known. */
const hereOf = (stage: Stage, member: Member): Promise<Account> =>
    stage.client.accounts.lookup(`${member.username}@${remoteDomain}`);

/** Waits for `what`: until `holds` for what the viewer and the account `id` are to each other. */
export const waitForRelationship = async (
    stage: Stage,
    id: string,
    what: string,
    holds: (relationship: Relationship) => boolean,
): Promise<void> => {
    await waitFor(what, async () => {
        const [relationship] = await stage.client.accounts.relationships([id]);

        return holds(relationship) || undefined;
    });
};

/** A member of the remote cast, whom the viewer follows once they have accepted. */
export const followedRemote = async (stage: Stage, name: CastName): Promise<Member> => {
    const member = await stage.remote.member(name);
    const account = await hereOf(stage, member);

    await stage.client.accounts.follow(account.id);
    await waitForRelationship(
        stage,
        account.id,
        `${member.username} to accept the follow`,
        (relationship) => relationship.following,
    );

    return member;
};

/** `post`, as the instance behind `client` knows it, which fetches it if it has to. */
export const knownTo = async (client: Client, post: Status): Promise<Status> => {
    const found = await client.search({ q: post.uri, type: "statuses", resolve: true });
    const [status] = found.statuses;
    if (status === undefined) throw new Error(`An instance can't find the post ${post.uri}.`);

    return status;
};

const isRemote = (name: PersonName): boolean => name in remotePeople;

/** One of the people, signed in on the instance they live on. */
export const person = (stage: Stage, name: PersonName): Promise<Member> =>
    (isRemote(name) ? stage.remote : stage.cast).member(name);

/** One of the people, whom the viewer follows. */
export const followedPerson = (stage: Stage, name: PersonName): Promise<Member> =>
    isRemote(name) ? followedRemote(stage, name) : followed(stage, name);

/** The account of one of the people, as the viewer's instance knows it. */
export const accountHere = async (stage: Stage, name: PersonName): Promise<Account> => {
    const member = await person(stage, name);

    return isRemote(name)
        ? await hereOf(stage, member)
        : await stage.client.accounts.get(member.account.id);
};

/** The viewer's account, as the instance of one of the people knows it. */
export const viewerFor = async (stage: Stage, name: PersonName): Promise<Account> =>
    isRemote(name)
        ? await viewerThere(stage, await person(stage, name))
        : await stage.client.accounts.get(stage.me.id);

/** Posts `draft`, public unless it says otherwise, and gives it as the viewer's instance has it. */
export const publish = async (
    stage: Stage,
    client: Client,
    draft: StatusCreate,
): Promise<Status> =>
    await knownTo(stage.client, await client.statuses.post({ visibility: "public", ...draft }));

/** A reply to `to`, from either instance, which mentions its author unless that is `by`. */
export const answer = async (
    stage: Stage,
    by: Speaker,
    to: Status,
    text: string,
    spoiler?: string,
): Promise<Status> => {
    const there = await knownTo(by.client, to);
    const mention = there.account.id === by.account.id ? "" : `@${there.account.acct} `;

    return await publish(stage, by.client, {
        status: `${mention}${text}`,
        spoiler_text: spoiler,
        in_reply_to_id: there.id,
    });
};

/** Has each of `names` do `act` to `post`, as their own instance knows it. */
export const byEach = async (
    stage: Stage,
    names: readonly PersonName[],
    post: Status,
    act: (client: Client, there: Status) => Promise<unknown>,
): Promise<void> => {
    for (const name of names) {
        const { client } = await person(stage, name);

        await act(client, await knownTo(client, post));
    }
};

/** Waits until `name` is among the accounts `read` gives, so what comes next is newer. */
export const heardFrom = async (
    stage: Stage,
    name: PersonName,
    read: () => Promise<{ readonly items: readonly Account[] }>,
): Promise<void> => {
    const { id } = await accountHere(stage, name);
    await waitFor(`${name}'s answer to arrive`, async () => {
        const { items } = await read();

        return items.some((account) => account.id === id) || undefined;
    });
};

/** Has people vote in the poll of `post`, each for the option of that number. */
export const voteByEach = async (
    stage: Stage,
    votes: readonly (readonly [PersonName, number])[],
    post: Status,
): Promise<void> => {
    for (const [name, choice] of votes) {
        await byEach(stage, [name], post, async (client, there) => {
            if (there.poll === null) throw new Error("The post has no poll.");

            await client.polls.vote(there.poll.id, [choice]);
        });
    }
};

/** Waits until the poll `id` has `count` votes, as the instance behind `client` knows it. */
export const waitForVotes = async (client: Client, id: string, count: number): Promise<void> => {
    await waitFor(
        "the votes to arrive",
        async () => (await client.polls.get(id)).votes_count === count || undefined,
    );
};
