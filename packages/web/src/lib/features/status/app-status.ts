/**
 * What the statuses and notifications of a list take from the app.
 * @module
 */
import type { Status } from "../../api/mod.ts";
import { actionTarget, type StatusAction } from "../../store/actions.ts";
import type { App } from "../../ui/app-context.ts";
import { brandIcon } from "../../ui/brand.ts";
import { actionError } from "../../ui/status/labels.ts";

/** The instance's domain, for the handle of a local account. */
export const domainOf = (app: Pick<App, "instance">): string =>
    app.instance?.domain ?? location.host;

/** The instance's icon, shown beside the domain of a local account. */
export const instanceIconOf = (app: Pick<App, "instance">): string | undefined =>
    app.instance && brandIcon(app.instance.icon);

/** Opens the composer to answer a status. Undefined for a signed-out visitor, who can't. */
export const replyOf = (
    app: Pick<App, "session" | "composer">,
): ((status: Status) => void) | undefined =>
    app.session.signedIn ? (status) => app.composer.open({ replyTo: status }) : undefined;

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

        actions.toggle(id, action).catch(() => toasts.show(actionError(action, wasOn), "error"));
    });
};
