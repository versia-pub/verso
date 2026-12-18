/**
 * Reports of accounts, and some of their statuses, by local users to the instance's moderators,
 * who deal with them through `verso admin reports`.
 * @see https://docs.joinmastodon.org/methods/reports/
 * @module
 */
import type { ReportCategory } from "@versia/client-api";
import { v0_7 } from "@versia/protocol";
import { type AccountRow, findAccount, findAccounts } from "../accounts/account_queries.ts";
import { TooManyRequests, ValidationFailed } from "../kernel/errors.ts";
import { dayMs } from "../kernel/clock.ts";
import type { Context } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { visibleNotes } from "../notes/visibility.ts";
import type { ReportFiled, ReportForwarded } from "./events.ts";
import {
    countReportsSince,
    insertReport,
    type ListedReport,
    listReports,
    type ReportRow,
    resolveReport,
} from "./report_queries.ts";

/** A report, as a local user files it. */
export type NewReport = {
    readonly targetId: string;
    /** Statuses by the reported account that the reporter may see. */
    readonly noteIds: readonly string[];
    readonly comment: string;
    readonly category?: ReportCategory;
    /** The rules broken, by their ids in `/api/v1/instance/rules`. */
    readonly ruleIds: readonly string[];
    /** Whether to send it on, anonymously, if the account is remote. */
    readonly forward: boolean;
    /**
     * The domains to send it on to: the account's, or those of the accounts its statuses reply to.
     * Only the account's if left out.
     */
    readonly forwardToDomains?: readonly string[];
};

/**
 * The category of a report and the rules it says were broken. A report that names rules is a
 * `violation`, and a `violation` must name rules among `rules`, each once.
 */
const categoryOf = (report: NewReport, rules: ReadonlySet<string>) => {
    const category = report.ruleIds.length > 0 ? "violation" : report.category ?? "other";

    if (category !== "violation") return { category, ruleIds: null };

    const valid = new Set(report.ruleIds.filter((id) => rules.has(id)));
    if (valid.size === 0 || valid.size !== report.ruleIds.length) {
        throw new ValidationFailed({ rule_ids: ["does not reference valid rules"] });
    }

    return { category, ruleIds: [...report.ruleIds] };
};

/** How many reports a user may file in 24 hours. */
const reportsPerDay = 400;

/**
 * The domains to send a report of `target` on to: none for a local account or unless asked, and
 * otherwise those asked for, or `target`'s if none were, each once.
 */
const forwardDomains = (report: NewReport, target: AccountRow) => {
    if (target.domain === null || !report.forward) return [];

    const domains = report.forwardToDomains ?? [target.domain];

    return [...new Set(domains.flatMap((domain) => v0_7.canonicalizeDomain(domain.trim()) ?? []))];
};

/**
 * Files a report by `accountId`, a local user, of an account and some of its statuses, to the
 * instance's moderators, with the ids of the `rules` it may say were broken. If asked, it is sent
 * on to the account's instance, and those of the accounts its statuses reply to. Returns
 * `undefined` if the account doesn't exist, or one of the statuses isn't the account's or
 * `accountId` may not see it. Throws `TooManyRequests` past `reportsPerDay` in 24 hours.
 */
export const fileReport = async (
    ctx: Context,
    accountId: string,
    report: NewReport,
    rules: ReadonlySet<string>,
): Promise<ReportRow | undefined> => {
    const { category, ruleIds } = categoryOf(report, rules);

    const since = new Date(ctx.clock.now().getTime() - dayMs);
    if (await countReportsSince(ctx, accountId, since) >= reportsPerDay) {
        throw new TooManyRequests();
    }

    const target = await findAccount(ctx, report.targetId);
    if (target === undefined) return undefined;

    const noteIds = [...new Set(report.noteIds)];
    const notes = await visibleNotes(ctx, noteIds, accountId);
    if (
        notes.length !== noteIds.length ||
        notes.some((note) => note.account_id !== report.targetId)
    ) {
        return undefined;
    }

    const domains = forwardDomains(report, target);
    const row: ReportRow = {
        id: ctx.ids(),
        account_id: accountId,
        instance_id: null,
        digest: null,
        target_account_id: report.targetId,
        category,
        comment: report.comment,
        note_ids: noteIds,
        rule_ids: ruleIds,
        // Mastodon counts it as forwarded only once it is sent to the account's own instance.
        forwarded: domains.some((domain) => domain === target.domain),
        created_at: ctx.clock.now(),
        resolved_at: null,
        resolved_by_account_id: null,
        updated_at: null,
    };

    await ctx.transaction(async (tx) => {
        await insertReport(tx, row);

        const filed: ReportFiled = { type: "reports.filed", reportId: row.id };
        await emit(tx, filed);

        if (domains.length === 0) return;

        const event: ReportForwarded = { type: "reports.forwarded", reportId: row.id, domains };
        await emit(tx, event);
    });

    return row;
};

/** An account's handle, `username` for a local one and `username@domain` for a remote one. */
const acctOf = (account: AccountRow | undefined) =>
    account &&
    (account.domain === null ? account.username : `${account.username}@${account.domain}`);

/**
 * A report, as `verso admin reports list` prints it, with the accounts in it by id. A report from
 * another instance has no reporter, but the instance that sent it.
 */
const adminView = (report: ListedReport, accounts: ReadonlyMap<string, AccountRow>) => ({
    id: report.id,
    created_at: report.created_at.toISOString(),
    reporter: acctOf(accounts.get(report.account_id ?? "")) ?? null,
    instance: report.instance,
    target: acctOf(accounts.get(report.target_account_id)),
    category: report.category,
    comment: report.comment,
    status_ids: report.note_ids,
    rule_ids: report.rule_ids,
    forwarded: report.forwarded,
    resolved_at: report.resolved_at?.toISOString() ?? null,
});

/** The reports no moderator has dealt with yet, or with `all`, every report, the first first. */
export const reportsForAdmin = async (
    ctx: Context,
    all: boolean,
): Promise<ReturnType<typeof adminView>[]> => {
    const reports = await listReports(ctx, !all);
    const ids = reports.flatMap((report) => [report.account_id, report.target_account_id]);
    const accounts = new Map(
        (await findAccounts(ctx, [...new Set(ids)].filter((id) => id !== null))).map((row) => [
            row.id,
            row,
        ]),
    );

    return reports.map((report) => adminView(report, accounts));
};

/** Marks the report `id` as dealt with, unless it already is, and returns whether it exists. */
export const resolve = (ctx: Context, id: string): Promise<boolean> =>
    resolveReport(ctx, id, ctx.clock.now());
