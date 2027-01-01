/**
 * What the statuses and notifications of a list take from the app.
 * @module
 */
import { ApiError, type Status } from "../../api/mod.ts";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import { actionTarget, type StatusAction } from "../../store/actions.ts";
import type { ReactionEmoji } from "../../store/reaction-actions.ts";
import type { App } from "../../ui/app-context.ts";
import { brandIcon } from "../../ui/brand.ts";
import type { StatusHandlers } from "../../ui/status/handlers.ts";
import { actionTask } from "../../ui/status/labels.ts";

/** The instance's domain, for the handle of a local account. */
export const domainOf = (app: Pick<App, "instance">): string =>
    app.instance?.domain ?? location.host;

/** The instance's icon, shown beside the domain of a local account. */
export const instanceIconOf = (app: Pick<App, "instance">): string | undefined =>
    app.instance && brandIcon(app.instance.icon);

/** The current account's unsent posts, newest first, under that account once it is loaded. */
export const pendingOf = (app: Pick<App, "outbox" | "session">): readonly OutboxPost[] => {
    const { account, currentId } = app.session;
    if (currentId === undefined) return [];

    const posts = app.outbox.of(currentId);
    // A post made while another account was current has only a stub of its poster.
    if (account?.id !== currentId) return posts;

    return posts.map((post) => ({ ...post, status: { ...post.status, account } }));
};

/** Opens the composer to quote what `status` shows. Undefined for a viewer who may not quote it. */
const quoteOf = (
    app: Pick<App, "session" | "composer">,
    status: Status,
): (() => void) | undefined => {
    const shown = status.reblog ?? status;
    const approval = shown.quote_approval.current_user;
    const allowed = approval === "automatic" || approval === "manual";

    return app.session.signedIn && allowed
        ? () => app.composer.open({ quoteOf: shown })
        : undefined;
};

/**
 * Turns an action on the status a boost shows on or off, and tells the viewer if the server
 * refused. Undefined until the account is checked.
 */
const toggleOf = (
    app: Pick<App, "actions" | "toasts">,
): ((status: Status, action: StatusAction) => void) | undefined => {
    const { actions, toasts } = app;

    return actions && ((status, action) => {
        const { id, wasOn } = actionTarget(status, action);

        // Set rather than toggled, so a Retry never undoes what the viewer did since.
        void toasts.act(() => actions.set(id, action, !wasOn), actionTask(action, wasOn, id));
    });
};

const refusals = {
    ended: "This poll has ended.",
    already: "You’ve already voted in this poll.",
} as const;

/**
 * Votes in the poll of the status a boost shows, and tells the viewer if the vote wasn't counted.
 * The promise never rejects. Undefined until the account is checked.
 */
const voteOf = (
    app: Pick<App, "polls" | "toasts">,
): ((status: Status, choices: readonly number[]) => Promise<void>) | undefined => {
    const { polls, toasts } = app;

    return polls && (async (status, choices) => {
        const { id } = status.reblog ?? status;
        const vote = async (): Promise<void> => {
            const outcome = await polls.vote(id, choices);
            if (outcome === "ended" || outcome === "already") toasts.show(refusals[outcome]);
        };

        await toasts.act(vote, { what: "vote", id });
    });
};

/**
 * Adds or takes back the viewer's reaction to the status a boost shows, and tells them if the
 * server refused. Undefined until the account is checked.
 */
export const reactOf = (
    app: Pick<App, "reactions" | "toasts">,
): ((status: Status, emoji: ReactionEmoji, on: boolean) => void) | undefined => {
    const { reactions, toasts } = app;

    return reactions && ((status, emoji, on) => {
        const { id } = status.reblog ?? status;
        const react = async (): Promise<void> => {
            try {
                await reactions.set(id, emoji, on);
            } catch (thrown) {
                if (!on || !(thrown instanceof ApiError) || thrown.status !== 422) throw thrown;

                toasts.show("This server can’t use that emoji in reactions.", "error");
            }
        };
        const what = on ? "react" : "remove your reaction";

        void toasts.act(react, { what, id: `${id}:${emoji.name}` });
    });
};

/** The callbacks of a status's controls, without those the viewer can't use. */
export const statusHandlers = (
    app: Pick<
        App,
        "session" | "composer" | "actions" | "polls" | "reactions" | "history" | "toasts"
    >,
    status: Status,
): StatusHandlers => {
    const shown = status.reblog ?? status;
    const toggle = toggleOf(app);
    const vote = voteOf(app);
    const react = reactOf(app);

    return {
        onreply: app.session.signedIn ? () => app.composer.open({ replyTo: shown }) : undefined,
        onfavourite: toggle && (() => toggle(status, "favourite")),
        onboost: toggle && (() => toggle(status, "boost")),
        onquote: quoteOf(app, status),
        onbookmark: toggle && (() => toggle(status, "bookmark")),
        onvote: vote && ((choices) => vote(status, choices)),
        onreact: react && ((reaction) => react(status, reaction, !reaction.me)),
        onhistory: () => app.history.open(shown),
    };
};
