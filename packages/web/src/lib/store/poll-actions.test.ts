import { assertEquals, assertRejects, assertStrictEquals } from "@std/assert";
import { ApiError, type Poll, type Status } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import { settle } from "../live/testing.ts";
import { statusKey } from "./keys.ts";
import { PollActions, type PollApi } from "./poll-actions.ts";
import { Store } from "./store.ts";

type Call = { method: string; id: string; choices?: readonly number[] } & {
    done: PromiseWithResolvers<Poll>;
};

/** An api whose calls stay open until the test settles them. */
const fakeApi = () => {
    const calls: Call[] = [];
    const call = (method: string, id: string, choices?: readonly number[]): Promise<Poll> => {
        const done = Promise.withResolvers<Poll>();
        calls.push({ method, id, choices, done });

        return done.promise;
    };
    const api: PollApi = {
        vote: (id, choices) => call("vote", id, choices),
        get: (id) => call("get", id),
    };

    return { api, calls };
};

const poll = (fields: Partial<Poll> = {}): Poll => ({
    id: "p",
    expires_at: null,
    expired: false,
    multiple: false,
    votes_count: 0,
    voters_count: 0,
    options: [{ title: "Yes", votes_count: 0 }, { title: "No", votes_count: 0 }],
    emojis: [],
    voted: false,
    ...fields,
});

const counted = poll({ votes_count: 1, voters_count: 1, voted: true, own_votes: [0] });

const setup = (stored: Status = status({ poll: poll() })) => {
    const store = new Store();
    store.addStatus(stored);
    const { api, calls } = fakeApi();

    return { store, calls, id: stored.id, polls: new PollActions(store, api) };
};

const refusal = () => new ApiError(422, "Refused", undefined, undefined);

/** Votes, refuses with a 422 and gives the call that fetches the poll. */
const refused = async () => {
    const context = setup();
    const thrown = refusal();
    const vote = context.polls.vote(context.id, [0]);
    context.calls[0]?.done.reject(thrown);
    await settle();

    return { ...context, vote, thrown, get: context.calls[1] };
};

for (const choices of [[1], [1, 0], [0]]) {
    Deno.test(`voting for ${choices.join(" and ")} asks for those choices in order`, async () => {
        const { calls, id, polls } = setup();

        const vote = polls.vote(id, choices);
        calls[0]?.done.resolve(counted);

        assertEquals(await vote, "voted");
        assertEquals(calls.map(({ method, id, choices }) => ({ method, id, choices })), [
            { method: "vote", id: "p", choices },
        ]);
    });
}

Deno.test("nothing changes until the server answers", async () => {
    const { store, calls, id, polls } = setup();

    const vote = polls.vote(id, [0]);

    assertEquals(store.status(id)?.poll, poll());

    calls[0]?.done.resolve(counted);
    await vote;

    assertEquals(store.status(id)?.poll, counted);
});

Deno.test("the counted poll is seen through a boost, whose listeners are told", async () => {
    const boosted = status({ id: "boosted", poll: poll() });
    const { store, calls, polls } = setup(status({ id: "boost", reblog: boosted }));
    let told = 0;
    store.listen(statusKey("boost"), () => told++);

    const vote = polls.vote("boosted", [0]);
    calls[0]?.done.resolve(counted);
    await vote;

    assertEquals(store.status("boost")?.reblog?.poll, counted);
    assertEquals(told, 1);
});

Deno.test("a change to the status made during the vote is kept", async () => {
    const stored = status({ poll: poll(), favourites_count: 1 });
    const { store, calls, id, polls } = setup(stored);

    const vote = polls.vote(id, [0]);
    store.addStatus({ ...stored, favourites_count: 5 });
    calls[0]?.done.resolve(counted);
    await vote;

    assertEquals(store.status(id)?.favourites_count, 5);
    assertEquals(store.status(id)?.poll, counted);
});

Deno.test("a status removed during the vote isn't brought back", async () => {
    const { store, calls, id, polls } = setup();

    const vote = polls.vote(id, [0]);
    store.removeStatus(id);
    calls[0]?.done.resolve(counted);

    assertEquals(await vote, "voted");
    assertEquals(store.status(id), undefined);
});

Deno.test("a status removed during a refused vote isn't brought back", async () => {
    const { store, id, vote, get } = await refused();

    store.removeStatus(id);
    get?.done.resolve(counted);

    assertEquals(await vote, "already");
    assertEquals(store.status(id), undefined);
});

for (const latest of [poll({ id: "other" }), null]) {
    Deno.test(`a status whose poll is now ${latest?.id ?? "gone"} is left alone`, async () => {
        const stored = status({ poll: poll() });
        const { store, calls, id, polls } = setup(stored);

        const vote = polls.vote(id, [0]);
        store.addStatus({ ...stored, poll: latest });
        calls[0]?.done.resolve(counted);
        await vote;

        assertEquals(store.status(id)?.poll, latest);
    });
}

Deno.test("a vote on a status that isn't stored rejects and asks nothing", async () => {
    const { calls, polls } = setup();

    await assertRejects(() => polls.vote("unknown", [0]), Error, "no poll");
    assertEquals(calls, []);
});

Deno.test("a vote on a status with no poll rejects and asks nothing", async () => {
    const { calls, id, polls } = setup(status({ poll: null }));

    await assertRejects(() => polls.vote(id, [0]), Error, "no poll");
    assertEquals(calls, []);
});

const refusals = [
    { name: "an ended poll", fields: { expired: true }, outcome: "ended" },
    { name: "a poll voted in", fields: { voted: true }, outcome: "already" },
    { name: "an ended poll voted in", fields: { expired: true, voted: true }, outcome: "ended" },
] as const;

for (const { name, fields, outcome } of refusals) {
    Deno.test(`a refused vote on ${name} is "${outcome}" and stores the poll`, async () => {
        const { store, calls, id, vote, get } = await refused();
        const fetched = poll(fields);

        get?.done.resolve(fetched);

        assertEquals(await vote, outcome);
        assertEquals([calls[1]?.method, calls[1]?.id], ["get", "p"]);
        assertEquals(store.status(id)?.poll, fetched);
    });
}

Deno.test("a refusal the fetched poll doesn't explain is rethrown", async () => {
    const { store, id, vote, thrown, get } = await refused();
    const fetched = poll({ votes_count: 3 });

    get?.done.resolve(fetched);

    assertStrictEquals(await assertRejects(() => vote), thrown);
    assertEquals(store.status(id)?.poll, fetched);
});

Deno.test("a refusal is rethrown when the poll can't be fetched", async () => {
    const { store, id, vote, thrown, get } = await refused();

    get?.done.reject(new TypeError("offline"));

    assertStrictEquals(await assertRejects(() => vote), thrown);
    assertEquals(store.status(id)?.poll, poll());
});

const failures = [
    new ApiError(500, "Broken", undefined, undefined),
    new ApiError(403, "Forbidden", undefined, undefined),
    new TypeError("offline"),
];

for (const failure of failures) {
    Deno.test(`a vote that fails with "${failure.message}" rejects without a fetch`, async () => {
        const { store, calls, id, polls } = setup();

        const vote = polls.vote(id, [0]);
        calls[0]?.done.reject(failure);

        assertStrictEquals(await assertRejects(() => vote), failure);
        assertEquals(calls.length, 1);
        assertEquals(store.status(id)?.poll, poll());
    });
}
