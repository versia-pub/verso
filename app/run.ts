/**
 * Running Verso: serving HTTP, working on jobs and migrating, with the context every command runs
 * with.
 * @module
 */
import { getLogger } from "@logtape/logtape";
import type { Kysely } from "kysely";
import { devLogin } from "./auth/dev_login.ts";
import { oidcProviders } from "./auth/oidc.ts";
import { openDatabase } from "./db/database.ts";
import type { Database } from "./tables.ts";
import { type PostgresPubSub, postgresPubSub } from "./db/postgres_pubsub.ts";
import { migrate } from "./db/migrate.ts";
import { forgetWhenTold } from "./federation/caches.ts";
import { createApp } from "./http/app.ts";
import { memoryRateLimitStore } from "./http/rate_limits.ts";
import { databaseRateLimitStore } from "./http/rate_limit_queries.ts";
import type { Route } from "./http/route.ts";
import { routes } from "./routes.ts";
import { loadWebApp, type WebApp } from "./http/web.ts";
import { appServices, federation, subscribers } from "./services.ts";
import { ensureInstanceKey, instanceKey } from "./instances/keys.ts";
import { ensureVapidKey, vapidKey } from "./push/keys.ts";
import { indexUnindexedAccounts } from "./search/accounts.ts";
import { indexUnindexed } from "./search/notes.ts";
import { queues, tasks } from "./queues.ts";
import { runScheduler } from "./jobs/scheduler.ts";
import { hearJobWakeups, listenForJobs } from "./jobs/wakeups.ts";
import { work } from "./jobs/worker.ts";
import { systemClock } from "./kernel/clock.ts";
import type { Config } from "./config/config.ts";
import { settingsOf } from "./config/settings.ts";
import { type Context, createContext, type PubSub } from "./kernel/context.ts";
import { filesFor } from "./adapters/file_stores.ts";
import { idGenerator } from "./kernel/ids.ts";
import { memoryPubSub } from "./kernel/pubsub.ts";
import { federationTransport, fetchTransport } from "./adapters/transport.ts";
import { timedTransport, type Transport } from "./kernel/transport.ts";
import { urlBuilder } from "./kernel/urls.ts";
import { ensureWebApp } from "./auth/web_app.ts";
import { vipsImages } from "./adapters/vips_images.ts";
import { ffmpegPlayable } from "./adapters/ffmpeg_playable.ts";

/** Serves `served` over HTTP until `signal` aborts. */
const serve = (
    ctx: Context,
    config: Config,
    served: readonly Route[],
    listening: () => boolean,
    signal: AbortSignal,
    web: WebApp | undefined,
): Promise<void> => {
    const logger = getLogger(["verso", "http"]);

    const onListen = ({ hostname, port }: Deno.NetAddr) =>
        logger.info("Listening on {hostname} port {port} as {domain}", {
            hostname,
            port,
            domain: config.domain,
        });

    if (config.auth.dev_login) {
        logger.warn("The development login is on, so anyone can log in as any user");
    }

    const server = Deno.serve(
        { port: config.http.port, onListen, signal },
        createApp(ctx, served, {
            services: appServices,
            rateLimits: {
                store: config.http.rate_limit.store === "database"
                    ? databaseRateLimitStore(ctx)
                    : memoryRateLimitStore(ctx.clock),
                policy: {
                    limit: config.http.rate_limit.limit,
                    windowSeconds: config.http.rate_limit.window_seconds,
                },
                instancePolicy: {
                    limit: config.federation.rate_limit.limit,
                    windowSeconds: config.federation.rate_limit.window_seconds,
                },
            },
            trustedProxies: config.http.trusted_proxies,
            listening,
            metricsToken: config.metrics.token,
            web,
        }).fetch,
    );
    return server.finished;
};

/**
 * Sends messages to other processes through Postgres. SQLite has no notifications, so there only
 * this process hears them.
 */
export const pubSubFor = (
    config: Config,
    db: Kysely<Database>,
): PubSub & AsyncDisposable & Pick<PostgresPubSub, "listening"> =>
    "postgres" in config.database ? postgresPubSub(db, config.database.postgres) : {
        ...memoryPubSub(),
        listening: () => true,
        [Symbol.asyncDispose]: () => Promise.resolve(),
    };

/**
 * The context every command runs with, and the development login's routes if it is on.
 * `transport` replaces how Verso reaches other instances and their files, for a development setup
 * that runs several in one process.
 */
export const contextFor = (
    config: Config,
    db: Kysely<Database>,
    pubsub: PubSub,
    transport?: Transport,
): { readonly ctx: Context; readonly devRoutes: readonly Route[] } => {
    const urls = urlBuilder(config.domain, config.http.origin);
    const dev = devLogin(config.auth.dev_login, urls);
    const identityProviders = {
        ...oidcProviders(config.auth.issuers, {
            transport: timedTransport(fetchTransport, config.auth.timeout_seconds * 1000),
            clock: systemClock,
        }),
        ...dev.providers,
    };

    const ctx = createContext({
        clock: systemClock,
        ids: idGenerator(systemClock),
        urls,
        transport: transport ?? federationTransport({
            allowInternal: config.federation.allow_internal_addresses,
            ports: [443],
        }),
        webTransport: transport ?? federationTransport({
            allowInternal: config.federation.allow_internal_addresses,
            ports: [80, 443, ...config.federation.extra_web_ports],
        }),
        files: filesFor(config.media.storage, fetchTransport, systemClock),
        images: vipsImages({ maxPixels: config.media.max_pixels }),
        playable: ffmpegPlayable({ maxPixels: config.media.max_pixels }),
        identityProviders,
        federation: federation(config.federation.blocked_domains, {
            fetchLimit: {
                limit: config.federation.fetch_limit.limit,
                windowMs: config.federation.fetch_limit.window_seconds * 1000,
            },
        }),
        settings: settingsOf(config),
        subscribers,
        pubsub,
        db,
    });

    return { ctx, devRoutes: dev.routes };
};

/** What a process runs as: a web node, a job worker, or both. */
export type Role = "serve" | "work" | "all";

/**
 * Runs as a web node (`serve`), a job worker (`work`) or both (`all`) until SIGINT or SIGTERM, then
 * finishes the requests and jobs in progress. Returns the exit code. A web node also serves the web
 * app built into `webRoot`, if it is built. `transport` is as in `contextFor`.
 */
export const run = async (
    role: Role,
    config: Config,
    webRoot: URL,
    transport?: Transport,
): Promise<number> => {
    await using db = openDatabase<Database>(config.database);
    await using pubsub = pubSubFor(config, db);
    const { ctx, devRoutes } = contextFor(config, db, pubsub, transport);

    const logger = getLogger(["verso"]);

    // Everything Verso sends is signed, so it can't do anything useful without its keys.
    try {
        await instanceKey(ctx);
        await vapidKey(ctx);
    } catch (error) {
        logger.fatal("{error}", { error: error instanceof Error ? error.message : error });
        return 1;
    }

    try {
        await ctx.files.check();
    } catch (error) {
        logger.fatal("Can't keep uploaded files: {error}", {
            error: error instanceof Error ? error.message : error,
        });
        return 1;
    }

    try {
        await ctx.images.check();
    } catch (error) {
        logger.fatal("Can't process pictures: {error}", {
            error: error instanceof Error ? error.message : error,
        });
        return 1;
    }

    try {
        await ctx.playable.check();
    } catch (error) {
        logger.fatal("Can't process video and audio: {error}", {
            error: error instanceof Error ? error.message : error,
        });
        return 1;
    }

    const stopping = new AbortController();
    const stop = () => stopping.abort();
    const signals = ["SIGINT", "SIGTERM"] as const;
    for (const signal of signals) Deno.addSignalListener(signal, stop);

    // Every process caches the instance's key and blocked domains, so must hear when they change.
    forgetWhenTold(ctx);

    const worker = ctx.ids();

    await using wakeups = role === "serve"
        ? undefined
        : "sqlite" in config.database
        ? hearJobWakeups(ctx)
        : await listenForJobs(config.database);
    if (role !== "serve") {
        logger.info("Working on {count} queues as {worker}", {
            count: Object.keys(queues).length,
            worker,
        });
    }

    const web = role === "work" ? undefined : await loadWebApp(webRoot);
    if (role !== "work" && !web) logger.warn("The web app isn't built, so only the API is served");

    await Promise.all([
        role === "work" ? undefined : serve(
            ctx,
            config,
            [...routes(ctx.settings), ...devRoutes],
            pubsub.listening,
            stopping.signal,
            web,
        ),
        role === "serve" ? undefined : work(ctx, queues, {
            worker,
            pollMs: 1000,
            idlePollMs: 10_000,
            signal: stopping.signal,
            wakeups,
        }),
        role === "serve"
            ? undefined
            : runScheduler(ctx, tasks, { intervalMs: 60_000, signal: stopping.signal }),
    ]);

    for (const signal of signals) Deno.removeSignalListener(signal, stop);
    logger.info("Stopped");
    return 0;
};

/** Applies pending migrations and returns the exit code. */
export const runMigrations = async (config: Config): Promise<number> => {
    const logger = getLogger(["verso", "db"]);

    await using db = openDatabase<Database>(config.database, { forMigrations: true });
    const result = await migrate(db);

    if (!result.ok) {
        logger.fatal("Migrating failed, so nothing was applied: {error}", {
            error: result.error,
        });
        return 1;
    }

    for (const name of result.applied) {
        logger.info("Applied migration {name}", { name });
    }

    if (result.applied.length === 0) logger.info("The database is up to date");

    const keyed = { db, clock: systemClock, ids: idGenerator(systemClock) };
    if (await ensureInstanceKey(keyed)) logger.info("Made the instance's key pair");
    if (await ensureVapidKey(keyed)) logger.info("Made the instance's key pair for Web Push");
    const webApp = await ensureWebApp(keyed, urlBuilder(config.domain, config.http.origin));
    if (webApp !== "unchanged") {
        logger.info("Registered the Verso Web app ({change})", { change: webApp });
    }
    const statuses = await indexUnindexed(keyed);
    if (statuses > 0) logger.info("Indexed {count} statuses for search", { count: statuses });
    const accounts = await indexUnindexedAccounts(keyed);
    if (accounts > 0) logger.info("Indexed {count} accounts for search", { count: accounts });

    return 0;
};
