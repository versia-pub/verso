import { assertEquals } from "@std/assert";
import { ApiError, type Status } from "../../api/mod.ts";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { PollActions, VoteOutcome } from "../../store/poll-actions.ts";
import type { ReactionActions } from "../../store/reaction-actions.ts";
import type { App } from "../../ui/app-context.ts";
import type { ComposerTarget } from "../compose/target.ts";
import { settle } from "../../live/testing.ts";
import { Toasts } from "../../ui/toasts.ts";
import { domainOf, instanceIconOf, pendingOf, reactOf, statusHandlers } from "./app-status.ts";

const status = (fields: Partial<Status>): Status =>
    ({
        reblog: null,
        quote_approval: { automatic: [], manual: [], current_user: "unknown" },
        ...fields,
    }) as Status;

/** A signed-in app whose account isn't checked yet, with `fields` over it. */
const appWith = (
    fields: Partial<Parameters<typeof statusHandlers>[0]>,
): Parameters<typeof statusHandlers>[0] => ({
    session: { signedIn: true } as App["session"],
    composer: { open: () => {}, isOpen: false, closes: 0 },
    actions: undefined,
    polls: undefined,
    reactions: undefined,
    history: {} as App["history"],
    toasts: undefined as unknown as Toasts,
    ...fields,
});

const composing = (signedIn: boolean) => {
    const opened: (ComposerTarget | undefined)[] = [];
    const app = appWith({
        session: { signedIn } as App["session"],
        composer: { open: (target) => void opened.push(target), isOpen: false, closes: 0 },
    });

    return { app, opened };
};

type Approval = Status["quote_approval"]["current_user"];

const quotable = (id: string, current_user: Approval): Status =>
    status({ id, quote_approval: { automatic: [], manual: [], current_user } });

/** What the toasts say, dismissing them, so no timer is left. */
const messagesOf = (toasts: Toasts): string[] =>
    toasts.items.map(({ id, kind, message }) => {
        toasts.dismiss(id);

        return `${kind}: ${message}`;
    });

const toggling = (set: StatusActions["set"]) => {
    const toasts = new Toasts();
    const app = appWith({ actions: { set } as StatusActions, toasts });

    return { on: (target: Status) => statusHandlers(app, target), toasts };
};

Deno.test("the domain and icon come from the instance", () => {
    const instance = {
        domain: "a.example",
        icon: [{ src: "https://a.example/64.png", size: "64x64" }],
    } as unknown as App["instance"];

    assertEquals(domainOf({ instance }), "a.example");
    assertEquals(instanceIconOf({ instance }), "https://a.example/64.png");
    assertEquals(instanceIconOf({ instance: undefined }), undefined);
});

Deno.test("the page's host is the domain until the instance loads", () => {
    Object.defineProperty(globalThis, "location", {
        value: { host: "b.example" },
        configurable: true,
    });

    try {
        assertEquals(domainOf({ instance: undefined }), "b.example");
    } finally {
        Reflect.deleteProperty(globalThis, "location");
    }
});

Deno.test("replying opens the composer on the status, and is off when signed out", () => {
    const target = status({ id: "1" });
    const { app, opened } = composing(true);

    statusHandlers(app, target).onreply?.();

    assertEquals(opened, [{ replyTo: target }]);
    assertEquals(statusHandlers(composing(false).app, target).onreply, undefined);
});

Deno.test("on a boost, reply and history get the boosted post", () => {
    const boosted = status({ id: "boosted" });
    const boost = status({ id: "boost", reblog: boosted as Status["reblog"] });
    const { app, opened } = composing(true);
    const viewed: Status[] = [];
    const history = { open: (target: Status) => void viewed.push(target) } as App["history"];
    const handlers = statusHandlers({ ...app, history }, boost);

    handlers.onreply?.();
    handlers.onhistory?.();

    assertEquals(opened, [{ replyTo: boosted }]);
    assertEquals(viewed, [boosted]);
});

Deno.test("quoting opens the composer on the status a boost shows", () => {
    const boosted = quotable("boosted", "automatic");
    const boost = { ...quotable("boost", "denied"), reblog: boosted as Status["reblog"] };
    const { app, opened } = composing(true);

    statusHandlers(app, boosted).onquote?.();
    statusHandlers(app, boost).onquote?.();

    assertEquals(opened, [{ quoteOf: boosted }, { quoteOf: boosted }]);
});

Deno.test("only a signed-in viewer whom the status allows may quote it", () => {
    const may = (signedIn: boolean, approval: Approval): boolean =>
        statusHandlers(composing(signedIn).app, quotable("1", approval)).onquote !== undefined;

    assertEquals([may(true, "automatic"), may(true, "manual")], [true, true]);
    assertEquals([may(true, "denied"), may(true, "unknown")], [false, false]);
    assertEquals(may(false, "automatic"), false);
});

Deno.test("an action is made on the status a boost shows", () => {
    const made: string[] = [];
    const { on } = toggling((id, action) => Promise.resolve(void made.push(`${action} ${id}`)));

    on(status({ id: "boost", reblog: status({ id: "boosted" }) as Status["reblog"] })).onboost?.();

    assertEquals(made, ["boost boosted"]);
});

Deno.test("a refused action says which way it was going", async () => {
    const { on, toasts } = toggling(() => Promise.reject(new Error("no")));

    on(status({ id: "1", favourited: true })).onfavourite?.();
    on(status({ id: "2" })).onbookmark?.();
    await settle();

    assertEquals(messagesOf(toasts), [
        "error: Couldn’t remove your like.",
        "error: Couldn’t bookmark the post.",
    ]);
});

Deno.test("a Retry asks for the state that was wanted, not the other one", async () => {
    const asked: unknown[] = [];
    const { on, toasts } = toggling((id, action, state) => {
        asked.push([id, action, state]);

        return asked.length === 1 ? Promise.reject(new Error("no")) : Promise.resolve();
    });

    on(status({ id: "1", favourited: true })).onfavourite?.();
    await settle();
    toasts.press(toasts.items[0].id);
    await settle();

    assertEquals(asked, [["1", "favourite", false], ["1", "favourite", false]]);
    assertEquals(messagesOf(toasts), []);
});

Deno.test("actions are off until the account is checked", () => {
    const { onfavourite, onboost, onbookmark } = statusHandlers(appWith({}), status({ id: "1" }));

    assertEquals([onfavourite, onboost, onbookmark], [undefined, undefined, undefined]);
});

const unsent = { accountId: "me", status: { account: { id: "me", acct: "stub" } } } as OutboxPost;

/** The names on the rows while `account` is the loaded account and `currentId` the current one. */
const posters = (currentId: string | undefined, account?: { id: string; acct: string }) =>
    pendingOf({
        session: { currentId, account } as App["session"],
        outbox: { of: (id: string) => id === "me" ? [unsent] : [] } as unknown as App["outbox"],
    }).map((post) => post.status.account.acct);

Deno.test("unsent posts are the current account's, under it once it is loaded", () => {
    assertEquals(posters("me", { id: "me", acct: "alice" }), ["alice"]);
    assertEquals(posters("me"), ["stub"]);
    // The account that was current is still loaded while the next one is checked.
    assertEquals(posters("me", { id: "other", acct: "bob" }), ["stub"]);
    assertEquals(posters(undefined), []);
});

const voting = (vote: PollActions["vote"]) => {
    const toasts = new Toasts();
    const app = appWith({ polls: { vote } as PollActions, toasts });

    return { on: (target: Status) => statusHandlers(app, target), toasts };
};

Deno.test("a vote is made on the status a boost shows, with the choices", async () => {
    const made: unknown[] = [];
    const { on } = voting((id, choices) => {
        made.push([id, choices]);
        return Promise.resolve("voted");
    });

    await on(status({ id: "boost", reblog: status({ id: "boosted" }) as Status["reblog"] }))
        .onvote?.([2, 0]);

    assertEquals(made, [["boosted", [2, 0]]]);
});

const outcomes: [VoteOutcome, string[]][] = [
    ["voted", []],
    ["ended", ["info: This poll has ended."]],
    ["already", ["info: You’ve already voted in this poll."]],
];

for (const [outcome, messages] of outcomes) {
    Deno.test(`a vote that comes out as ${outcome} shows ${messages.length} messages`, async () => {
        const { on, toasts } = voting(() => Promise.resolve(outcome));

        await on(status({ id: "1" })).onvote?.([0]);

        assertEquals(messagesOf(toasts), messages);
    });
}

Deno.test("a failed vote says so as an error, and doesn't reject", async () => {
    const { on, toasts } = voting(() => Promise.reject(new Error("no")));

    await on(status({ id: "1" })).onvote?.([0]);

    assertEquals(messagesOf(toasts), ["error: Couldn’t vote."]);
});

Deno.test("voting is off until the account is checked", () => {
    assertEquals(statusHandlers(appWith({}), status({ id: "1" })).onvote, undefined);
});

const reacting = (set: ReactionActions["set"]) => {
    const toasts = new Toasts({ server: () => "a.example" });

    return { run: reactOf({ reactions: { set } as ReactionActions, toasts }), toasts };
};

Deno.test("a reaction is set on the status a boost shows", () => {
    const made: unknown[] = [];
    const { run } = reacting((id, emoji, on) => {
        made.push([id, emoji, on]);
        return Promise.resolve();
    });

    run?.(
        status({ id: "boost", reblog: status({ id: "boosted" }) as Status["reblog"] }),
        { name: "👍" },
        true,
    );

    assertEquals(made, [["boosted", { name: "👍" }, true]]);
});

Deno.test("a reaction that works says nothing", async () => {
    const { run, toasts } = reacting(() => Promise.resolve());

    run?.(status({ id: "1" }), { name: "👍" }, true);
    await settle();

    assertEquals(messagesOf(toasts), []);
});

const refused = new ApiError(422, "Refused", undefined, undefined);
const broken = new ApiError(500, "Broken", undefined, undefined);

const reactionFailures = [
    {
        name: "a refused emoji",
        thrown: refused,
        on: true,
        message: "error: This server can’t use that emoji in reactions.",
    },
    {
        name: "a server error adding",
        thrown: broken,
        on: true,
        message: "error: Couldn’t react.",
    },
    {
        name: "being offline adding",
        thrown: new TypeError("offline"),
        on: true,
        message: "error: Can’t reach a.example.",
    },
    {
        name: "a server error taking back",
        thrown: broken,
        on: false,
        message: "error: Couldn’t remove your reaction.",
    },
    {
        name: "a 422 taking back",
        thrown: refused,
        on: false,
        message: "error: Couldn’t remove your reaction.",
    },
];

for (const { name, thrown, on, message } of reactionFailures) {
    Deno.test(`a reaction failing from ${name} shows one message, and doesn't reject`, async () => {
        const { run, toasts } = reacting(() => Promise.reject(thrown));

        run?.(status({ id: "1" }), { name: "👍" }, on);
        await settle();

        assertEquals(messagesOf(toasts), [message]);
    });
}

Deno.test("reacting is off until the account is checked", () => {
    assertEquals(
        reactOf({ reactions: undefined, toasts: undefined as unknown as Toasts }),
        undefined,
    );
});
