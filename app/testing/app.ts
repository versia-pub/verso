import { type App, type AppOptions, createApp } from "../http/app.ts";
import type { AppServices } from "../http/env.ts";
import type { Route } from "../http/route.ts";
import { Instance, Permissions, TimelinesAccess } from "../kernel/config_sections.ts";
import type { Config } from "../kernel/config.ts";
import type { Context } from "../kernel/context.ts";
import { appServices } from "../services.ts";

export type TestAppOptions = Omit<AppOptions, "services"> & {
    /** Defaults to the real ones, as `main.ts` wires them. */
    readonly services?: Partial<AppServices>;
    /** What the instance says about itself, on its front page. Without it, config's defaults. */
    readonly instance?: Config["instance"];
    /** Who may see the public timelines, which pages show. Without it, config's defaults. */
    readonly timelinesAccess?: TimelinesAccess;
};

/** The app serving `routes`, with Verso's services unless a test replaces some. */
export const createTestApp = (
    ctx: Context,
    routes: readonly Route[],
    { instance, timelinesAccess, ...options }: TestAppOptions = {},
): App => {
    const front = {
        instance: instance ?? Instance.parse({}),
        timelines_access: timelinesAccess ?? TimelinesAccess.parse({}),
        permissions: options.permissions ?? Permissions.parse({}),
    };

    return createApp(ctx, routes, {
        ...options,
        services: { ...appServices(front), ...options.services },
    });
};
