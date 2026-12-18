import { Report } from "../report.ts";
import type { ReportCreate } from "../requests/reports.ts";
import type { CallOptions, Http } from "./http.ts";

/** Reporting accounts to the instance's moderators. */
export class ReportMethods {
    constructor(private readonly http: Http) {}

    /**
     * Reports an account, and some of its statuses, to the instance's moderators.
     * @see https://docs.joinmastodon.org/methods/reports/#post
     */
    create(report: ReportCreate, options?: CallOptions): Promise<Report> {
        return this.http.json(Report, "POST", "/api/v1/reports", { ...options, json: report });
    }
}
