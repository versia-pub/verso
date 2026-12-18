import { z } from "zod";
import { type Body, Flag } from "./fields.ts";

/** The body of a request that silences or suspends an account. */
export const AdminAccountAction = z.object({
    type: z.enum(["silence", "suspend"]),
    /** A report to act on. Every unresolved report about the account is resolved. */
    report_id: z.string().optional(),
    warning_preset_id: z.string().optional(),
    text: z.string().optional(),
    send_email_notification: Flag.optional(),
});
export type AdminAccountAction = Body<typeof AdminAccountAction>;

/** What creating or changing a domain block notes. Verso only blocks with `suspend`. */
export const AdminDomainBlockUpdate = z.object({
    severity: z.enum(["silence", "suspend", "noop"]).optional(),
    reject_media: Flag.optional(),
    reject_reports: Flag.optional(),
    private_comment: z.string().nullable().optional(),
    public_comment: z.string().nullable().optional(),
    obfuscate: Flag.optional(),
});
export type AdminDomainBlockUpdate = Body<typeof AdminDomainBlockUpdate>;

/** The body of a request that blocks a domain. */
export const AdminDomainBlockCreate = AdminDomainBlockUpdate.extend({ domain: z.string() });
export type AdminDomainBlockCreate = Body<typeof AdminDomainBlockCreate>;
