/**
 * The config of a throwaway instance for the end-to-end tests and the dev server.
 * @module
 */
import { localDomain, remoteDomain } from "../src/lib/dev/domains.ts";

/** What each instance says about itself, as the rest of its `[instance]` table and those after it. */
const about: Readonly<Record<string, string>> = {
    [localDomain]: `
name = "Under the Stairs"
description = "A small server for friends and friends of friends. Mostly trains and gardening."
contact = { account = "nour", email = "nour@local.test" }
rules = [
    { id = "pictures", text = "Add alt text to images.", hint = "If you’re not sure what to write, ask in the replies." },
    { id = "ads", text = "No ads. Bots should post unlisted." },
    { id = "harassment", text = "No harassment or hate speech." },
]

[instance.privacy_policy]
text = "We store what you post and your account settings. Logs are deleted after 7 days."
updated = 2026-12-01

[instance.terms_of_service]
text = "Follow the rules. Accounts that break them can be limited or removed."
updated = 2026-12-01
`,
    [remoteDomain]: `
name = "Remote test"
`,
};

/** What differs between the instances a dev server runs. */
export type InstanceOptions = {
    readonly domain: string;
    readonly port: number;
    /** What the instance calls itself in the URLs it makes. */
    readonly origin: string;
    /** Where its database and media go. */
    readonly directory: string;
    /** The path of its icon, a square PNG. */
    readonly icon?: string;
    /** The path of its picture. */
    readonly thumbnail?: string;
};

/** Config TOML for an instance on SQLite with the development login on. */
export const configFor = (
    { domain, port, origin, directory, icon, thumbnail }: InstanceOptions,
): string => `
mode = "development"
domain = "${domain}"
database = { sqlite = "${directory}/verso.db" }

[media]
storage = { filesystem = "${directory}/media" }

[http]
port = ${port}
origin = "${origin}"

# Seeding test data or many e2e runs would pass the default of 300 per window.
[http.rate_limit]
limit = 100000

# Seeds make polls that end within seconds.
[limits]
poll_min_seconds = 1

[auth]
dev_login = true

[logging]
level = "warning"

[instance]
${icon === undefined ? "" : `icon = "${icon}"`}
${thumbnail === undefined ? "" : `thumbnail = "${thumbnail}"`}
${about[domain] ?? ""}`;
