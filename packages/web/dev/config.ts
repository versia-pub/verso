/**
 * The config of a throwaway instance for the end-to-end tests and the dev server.
 * @module
 */

/** What differs between the instances a dev server runs. */
export type InstanceOptions = {
    readonly domain: string;
    readonly port: number;
    /** What the instance calls itself in the URLs it makes. */
    readonly origin: string;
    /** Where its database and media go. */
    readonly directory: string;
};

/** Config TOML for an instance on SQLite with the development login on. */
export const configFor = ({ domain, port, origin, directory }: InstanceOptions): string => `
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
`;
