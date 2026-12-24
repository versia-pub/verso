import { assertEquals } from "@std/assert";
import type { Poll } from "../../api/mod.ts";
import {
    canVote,
    limitOptions,
    pollClosing,
    pollEnded,
    pollShares,
    pollVotes,
    resultsHidden,
} from "./poll.ts";

Deno.test("a limited poll shows its first options and counts the rest", () => {
    const split = (count: number, limit?: number) =>
        limitOptions(Array.from({ length: count }, (_, i) => i), limit);

    assertEquals(split(0, 4), { shown: [], more: 0 });
    assertEquals(split(1, 4), { shown: [0], more: 0 });
    assertEquals(split(4, 4), { shown: [0, 1, 2, 3], more: 0 });
    assertEquals(split(5, 4), { shown: [0, 1, 2, 3], more: 1 });
    assertEquals(split(6, 4), { shown: [0, 1, 2, 3], more: 2 });
    assertEquals(split(6), { shown: [0, 1, 2, 3, 4, 5], more: 0 });
});

const poll = (fields: Partial<Poll>): Poll => ({
    id: "1",
    expires_at: null,
    expired: false,
    multiple: false,
    votes_count: 4,
    voters_count: 4,
    options: [{ title: "Yes", votes_count: 3 }, { title: "No", votes_count: 1 }],
    emojis: [],
    ...fields,
});

Deno.test("each option's share is of all the votes, and the viewer's choices are marked", () => {
    assertEquals(pollShares(poll({ own_votes: [1] })), [
        { title: "Yes", votes: 3, percent: 75, own: false },
        { title: "No", votes: 1, percent: 25, own: true },
    ]);
});

Deno.test("a poll that allows several votes shares by its voters", () => {
    const shares = pollShares(poll({ multiple: true, votes_count: 6, voters_count: 3 }));

    assertEquals(shares.map(({ percent }) => percent), [100, 33]);
});

Deno.test("a multiple-choice poll with no voter count shares by its votes", () => {
    const shares = pollShares(poll({ multiple: true, voters_count: null }));

    assertEquals(shares.map(({ percent }) => percent), [75, 25]);
});

Deno.test("an option's share is capped at 100 even when it has more votes than the total", () => {
    const shares = pollShares(poll({
        votes_count: 4,
        options: [{ title: "Yes", votes_count: 9 }],
    }));

    assertEquals(shares.map(({ percent }) => percent), [100]);
});

Deno.test("a share is rounded to a whole percent", () => {
    const shares = pollShares(poll({
        votes_count: 3,
        voters_count: 3,
        options: [{ title: "Yes", votes_count: 2 }, { title: "No", votes_count: 1 }],
    }));

    assertEquals(shares.map(({ percent }) => percent), [67, 33]);
});

Deno.test("a poll with no votes, or hidden votes, shows no share", () => {
    const hidden = pollShares(poll({
        votes_count: 0,
        options: [{ title: "Yes", votes_count: null }],
    }));

    assertEquals(hidden, [{ title: "Yes", votes: undefined, percent: 0, own: false }]);
});

Deno.test("a poll's votes are counted, in the singular for one", () => {
    assertEquals(pollVotes(poll({ votes_count: 4 })), "4 votes");
    assertEquals(pollVotes(poll({ votes_count: 1 })), "1 vote");
    assertEquals(pollVotes(poll({ votes_count: 0 })), "0 votes");
});

Deno.test("a poll closes in some time, is closed, or never closes", () => {
    const now = new Date("2026-02-01T00:00:00.000Z");

    assertEquals(pollClosing(poll({ expires_at: "2026-02-01T03:30:00.000Z" }), now), "3h left");
    assertEquals(
        pollClosing(poll({ expires_at: "2026-01-31T00:00:00.000Z", expired: true }), now),
        "Closed",
    );
    assertEquals(pollClosing(poll({ expires_at: null }), now), undefined);
});

const now = new Date("2026-02-01T00:00:00.000Z");

Deno.test("a poll has ended once its time comes, or when the server says so", () => {
    const at = (expires_at: string | null, expired = false) =>
        pollEnded(poll({ expires_at, expired }), now);

    assertEquals(at("2026-02-01T00:00:00.001Z"), false);
    assertEquals(at("2026-02-01T00:00:00.000Z"), true);
    assertEquals(at("2026-01-31T23:59:59.999Z"), true);
    assertEquals(at(null), false);
    assertEquals(at(null, true), true);
});

Deno.test("a poll whose time has passed is closed before the server says so", () => {
    const passed = poll({ expires_at: "2026-01-31T00:00:00.000Z", expired: false });

    assertEquals(pollClosing(passed, now), "Closed");
});

Deno.test("a viewer can vote until they have or the poll ends", () => {
    assertEquals(canVote(poll({}), now), true);
    assertEquals(canVote(poll({ voted: false }), now), true);
    assertEquals(canVote(poll({ voted: true }), now), false);
    assertEquals(canVote(poll({ voted: false, expired: true }), now), false);
    assertEquals(canVote(poll({ expires_at: "2026-01-31T00:00:00.000Z" }), now), false);
});

Deno.test("results are hidden when any option's count is", () => {
    const counts = (...votes: (number | null)[]) =>
        resultsHidden(poll({ options: votes.map((votes_count) => ({ title: "", votes_count })) }));

    assertEquals(counts(null, null), true);
    assertEquals(counts(1, null), true);
    assertEquals(counts(1, 0), false);
    assertEquals(counts(), false);
});
