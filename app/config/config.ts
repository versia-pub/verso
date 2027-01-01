import { parse } from "@std/toml";
import { z } from "zod";
import { CidrText } from "../kernel/ip.ts";
import { interpolate, type Sources, systemSources } from "./interpolate.ts";
import {
    DomainName,
    FileStorage,
    Instance,
    Issuer,
    Limits,
    MediaLimits,
    Origin,
    Permissions,
    PushSettings,
    SearchLimits,
    StreamingLimits,
    TimelinesAccess,
} from "./config_sections.ts";
import { loadPictures, type Pictures } from "./instance_pictures.ts";

const developmentOnly = 'Only allowed with mode = "development"';

/**
 * Whether browsers store `__Host-` cookies set by the origin, which needs https, or a local host
 * they trust without it.
 */
const keepsCookies = (origin: string) => {
    const { protocol, hostname } = new URL(origin);
    return protocol === "https:" || hostname === "localhost" || hostname.endsWith(".localhost") ||
        hostname === "127.0.0.1";
};

/** Whether the origin's host is `domain` or `localhost`. */
const onDomainOrLocalhost = (origin: string, domain: string) => {
    const { hostname } = new URL(origin);
    return hostname === domain || hostname === "localhost";
};

/** Everything an instance can be configured with. */
export const Config = z.strictObject({
    mode: z.enum(["production", "development"]).default("production"),
    /** @see https://versia.pub/api/basics#domain */
    domain: z.hostname().transform((domain) => domain.toLowerCase()),
    database: z.union([
        z.strictObject({
            postgres: z.string().min(1),
            /** The default fits every queue's jobs at once, and a web node's requests. */
            pool_size: z.int().min(1).default(30),
            connect_timeout_seconds: z.int().min(1).default(10),
            statement_timeout_seconds: z.int().min(0).default(60),
        }),
        z.strictObject({ sqlite: z.string().min(1) }),
    ], { error: 'Set exactly one of "postgres" or "sqlite"' }),
    http: z.strictObject({
        port: z.int().min(1).max(65535).default(8080),
        origin: Origin.optional(),
        trusted_proxies: z.array(CidrText).default([]),
        rate_limit: z.strictObject({
            limit: z.int().min(1).default(300),
            window_seconds: z.int().min(1).default(300),
            store: z.enum(["memory", "database"]).default("memory"),
        }).prefault({}),
    }).prefault({}),
    auth: z.strictObject({
        issuers: z.array(Issuer).default([]).refine(
            (issuers) => new Set(issuers.map((issuer) => issuer.url)).size === issuers.length,
            { error: "Each issuer URL can only be listed once" },
        ),
        dev_login: z.boolean().default(false),
        timeout_seconds: z.int().min(1).default(15),
    }).prefault({}),
    federation: z.strictObject({
        allow_internal_addresses: z.boolean().default(false),
        extra_web_ports: z.array(z.int().min(1).max(65535)).default([]),
        blocked_domains: z.array(DomainName).default([]),
        silent_blocks: z.boolean().default(false),
        unreachable_days: z.int().min(1).default(7),
        delivery_hours: z.int().min(1).max(720).default(48),
        remote_status_days: z.int().min(1).optional(),
        rate_limit: z.strictObject({
            limit: z.int().min(1).default(3000),
            window_seconds: z.int().min(1).default(300),
        }).prefault({}),
        fetch_limit: z.strictObject({
            limit: z.int().min(1).default(600),
            window_seconds: z.int().min(1).default(300),
        }).prefault({}),
    }).prefault({}),
    media: MediaLimits.extend({
        storage: FileStorage,
        unattached_hours: z.int().min(1).default(24),
        preview_card_days: z.int().min(14).optional(),
        cache_remote_media: z.boolean().default(true),
        remote_media_days: z.int().min(1).default(30),
    }),
    instance: Instance,
    limits: Limits,
    permissions: Permissions,
    streaming: StreamingLimits,
    search: SearchLimits,
    timelines_access: TimelinesAccess,
    push: PushSettings,
    jobs: z.strictObject({
        dead_letter_days: z.int().min(1).default(30),
    }).prefault({}),
    metrics: z.strictObject({
        token: z.string().min(32).optional(),
    }).prefault({}),
    logging: z.strictObject({
        level: z.enum(["trace", "debug", "info", "warning", "error", "fatal"])
            .default("info"),
        format: z.enum(["pretty", "text", "json"]).optional(),
    }).prefault({}),
}).superRefine((config, ctx) => {
    if (config.mode === "production" && config.http.origin !== undefined) {
        ctx.addIssue({ code: "custom", path: ["http", "origin"], message: developmentOnly });
    }

    if (config.mode === "production" && config.auth.dev_login) {
        ctx.addIssue({ code: "custom", path: ["auth", "dev_login"], message: developmentOnly });
    }

    if (config.mode === "production" && config.federation.allow_internal_addresses) {
        ctx.addIssue({
            code: "custom",
            path: ["federation", "allow_internal_addresses"],
            message: developmentOnly,
        });
    }

    // `localhost` may front any domain, since a domain that federates can't be `localhost`.
    if (
        config.http.origin !== undefined && !onDomainOrLocalhost(config.http.origin, config.domain)
    ) {
        ctx.addIssue({
            code: "custom",
            path: ["http", "origin"],
            message: "Must be on the domain, or on localhost",
        });
    }

    if (config.http.origin !== undefined && !keepsCookies(config.http.origin)) {
        ctx.addIssue({
            code: "custom",
            path: ["http", "origin"],
            message: "Must be https, or http on localhost, for browsers to keep the login cookie",
        });
    }
});

type Parsed = z.infer<typeof Config>;

/** The config as parsed, with the instance's pictures read from the files it names. */
export type Config = Omit<Parsed, "instance"> & {
    instance: Omit<Parsed["instance"], keyof Pictures> & Pictures;
};

export type ConfigResult =
    | { readonly ok: true; readonly config: Config }
    | { readonly ok: false; readonly error: string };

/**
 * Parses and validates the text of a TOML config file, after filling in its `${env:…}` and
 * `${file:…}` references from `sources`, and reads the pictures it names.
 */
export const parseConfig = async (
    toml: string,
    sources: Sources = systemSources,
): Promise<ConfigResult> => {
    let data: unknown;
    try {
        data = parse(toml);
    } catch (error) {
        return {
            ok: false,
            error: `Invalid TOML: ${error instanceof Error ? error.message : String(error)}`,
        };
    }

    const filled = await interpolate(data, sources);
    if (!filled.ok) return filled;

    const result = Config.safeParse(filled.data);
    if (!result.success) return { ok: false, error: z.prettifyError(result.error) };

    const { icon, thumbnail, ...instance } = result.data.instance;
    const loaded = await loadPictures({ icon, thumbnail }, sources);
    if (!loaded.ok) return loaded;

    return { ok: true, config: { ...result.data, instance: { ...instance, ...loaded.pictures } } };
};

/** Reads the config file at `path`. */
export const readConfig = async (
    path: string,
    sources: Sources = systemSources,
): Promise<ConfigResult> => {
    let text: string;
    try {
        text = await Deno.readTextFile(path);
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }

    return await parseConfig(text, sources);
};
