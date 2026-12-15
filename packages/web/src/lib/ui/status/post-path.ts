import type { Status } from "../../api/mod.ts";

/**
 * The path of a post's page in the app: `/@alice/id` for a local author and `/@bob@b.example/id`
 * for a remote one. A status's own `url` is its page on the site it came from.
 */
export const postPath = (status: Pick<Status, "id" | "account">): string =>
    `/@${status.account.acct}/${status.id}`;
