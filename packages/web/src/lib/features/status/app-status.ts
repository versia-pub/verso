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
import { actionError } from "../../ui/status/labels.ts";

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

/** Opens the composer to answer a status. Undefined for a signed-out visitor, who can't. */
export const replyOf = (
    app: Pick<App, "session" | "composer">,
): ((status: Status) => void) | undefined =>
    app.session.signedIn ? (status) => app.composer.open({ replyTo: status }) : undefined;

/** Opens the composer to quote what `status` shows. Undefined for a viewer who may not quote it. */
export const quoteOf = (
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
export const toggleOf = (
    app: Pick<App, "actions" | "toasts">,
): ((status: Status, action: StatusAction) => void) | undefined => {
    const { actions, toasts } = app;

    return actions && ((status, action) => {
        const { id, wasOn } = actionTarget(status, action);

        void toasts.act(actions.toggle(id, action), actionError(action, wasOn));
    });
};

const refusals = {
    ended: "This poll has ended.",
    already: "You've already voted in this poll.",
} as const;

/**
 * Votes in the poll of the status a boost shows, and tells the viewer if the vote wasn't counted.
 * The promise never rejects. Undefined until the account is checked.
 */
export const voteOf = (
    app: Pick<App, "polls" | "toasts">,
): ((status: Status, choices: readonly number[]) => Promise<void>) | undefined => {
    const { polls, toasts } = app;

    return polls && (async (status, choices) => {
        const vote = async (): Promise<void> => {
            const outcome = await polls.vote((status.reblog ?? status).id, choices);
            if (outcome !== "voted") toasts.show(refusals[outcome]);
        };

        await toasts.act(vote(), "Couldn't vote. Try again.");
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
        const react = async (): Promise<void> => {
            try {
                await reactions.set((status.reblog ?? status).id, emoji, on);
            } catch (thrown) {
                if (!on || !(thrown instanceof ApiError) || thrown.status !== 422) throw thrown;

                toasts.show("This server can't use that emoji in reactions.", "error");
            }
        };
        const failed = on
            ? "Couldn't react. Try again."
            : "Couldn't remove your reaction. Try again.";

        void toasts.act(react(), failed);
    });
};
