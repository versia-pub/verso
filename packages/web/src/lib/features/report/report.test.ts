import { assertEquals } from "@std/assert";
import { ApiError, type Rule } from "../../api/mod.ts";
import { settle } from "../../live/testing.ts";
import { Toasts } from "../../ui/toasts.ts";
import {
    checkReport,
    reasonsFor,
    refusalOf,
    remoteDomain,
    type ReportForm,
    sendReport,
} from "./report.ts";

const rule = (id: string, hint = ""): Rule => ({ id, text: `Rule ${id}`, hint, translations: {} });

const serverRules = [rule("1"), rule("2")];

type Target = Parameters<typeof checkReport>[0];

const local: Target = { account: { id: "7", acct: "bob" }, post: { id: "42" } };
const remote: Target = { account: { id: "8", acct: "bob@far.example" } };

const form = (fields: Partial<ReportForm> = {}): ReportForm => ({
    reason: "spam",
    ruleIds: [],
    comment: "",
    forward: false,
    ...fields,
});

/** The body of a form that has nothing missing. */
const bodyOf = (target: Target, fields: Partial<ReportForm> = {}) => {
    const checked = checkReport(target, form(fields), serverRules);

    return "body" in checked ? checked.body : undefined;
};

Deno.test("a server with no rules doesn't offer to report a broken one", () => {
    const values = reasonsFor([]).map(({ value }) => value);

    assertEquals(values, ["spam", "legal", "other"]);
});

Deno.test("a server with rules offers every reason, with or without hints", () => {
    for (const rules of [[rule("1")], [rule("1", "More about it"), rule("2")]]) {
        const values = reasonsFor(rules).map(({ value }) => value);

        assertEquals(values, ["spam", "violation", "legal", "other"]);
    }
});

Deno.test("a report needs a reason", () => {
    const filled = form({ reason: undefined, comment: "Look at this" });

    const checked = checkReport(local, filled, serverRules);

    assertEquals(checked, { problem: "reason" });
});

Deno.test("each reason is sent as the category, without rules unless one was broken", () => {
    for (const reason of ["spam", "legal", "other"] as const) {
        const body = bodyOf(local, { reason });

        assertEquals(body, {
            account_id: "7",
            status_ids: ["42"],
            comment: "",
            category: reason,
            forward: false,
        });
    }
});

Deno.test("a broken rule needs at least one rule ticked", () => {
    const checked = checkReport(local, form({ reason: "violation" }), serverRules);

    assertEquals(checked, { problem: "rules" });
});

Deno.test("only the ticked rules the server still has are sent", () => {
    const body = bodyOf(local, { reason: "violation", ruleIds: ["gone", "2"] });

    assertEquals(body?.rule_ids, ["2"]);
});

Deno.test("a rule is missing when the server no longer has any ticked one", () => {
    const filled = form({ reason: "violation", ruleIds: ["gone"] });

    const checked = checkReport(local, filled, serverRules);

    assertEquals(checked, { problem: "rules" });
});

Deno.test("a broken rule is no reason once the server has no rules", () => {
    const filled = form({ reason: "violation", ruleIds: ["1"] });

    const checked = checkReport(local, filled, []);

    assertEquals(checked, { problem: "reason" });
});

Deno.test("a broken rule sends the ticked rules, one or two", () => {
    for (const ruleIds of [["1"], ["1", "2"]]) {
        const body = bodyOf(local, { reason: "violation", ruleIds });

        assertEquals(body?.category, "violation");
        assertEquals(body?.rule_ids, ruleIds);
    }
});

Deno.test("ticks kept under another reason aren't sent", () => {
    const body = bodyOf(local, { reason: "other", ruleIds: ["1", "2"] });

    assertEquals(body !== undefined && "rule_ids" in body, false);
});

Deno.test("a comment of only spaces and line breaks is sent empty", () => {
    const body = bodyOf(local, { comment: "  \n\n \t " });

    assertEquals(body?.comment, "");
});

Deno.test("a comment keeps its own line breaks and emoji, trimmed at the ends", () => {
    const body = bodyOf(local, { comment: "\n First line\n\nSecond 🚩👩‍👩‍👧 \n" });

    assertEquals(body?.comment, "First line\n\nSecond 🚩👩‍👩‍👧");
});

Deno.test("only a remote account has a domain to forward to", () => {
    assertEquals(remoteDomain("bob"), undefined);
    assertEquals(remoteDomain("bob@far.example"), "far.example");
});

Deno.test("a report is forwarded only when ticked, for a remote account", () => {
    assertEquals(bodyOf(remote, { forward: true })?.forward, true);
    assertEquals(bodyOf(remote)?.forward, false);
    assertEquals(bodyOf(local, { forward: true })?.forward, false);
});

Deno.test("a report about no post sends no status", () => {
    const body = bodyOf(remote);

    assertEquals(body?.status_ids, []);
});

Deno.test("the daily limit and a target that is gone are not tried again", () => {
    const limited = new ApiError(429, "Too many requests", undefined, undefined);
    const gone = new ApiError(404, "Record not found", undefined, undefined);

    assertEquals(refusalOf(limited), "You've sent too many reports today. Try again tomorrow.");
    assertEquals(refusalOf(gone), "That post or account is no longer available.");
});

/** Reports with the answers in `failures`, then with success, from a form that says `comment`. */
const reporting = (failures: Error[] = []) => {
    const toasts = new Toasts();
    const state = { comment: "first", sent: 0 };
    const created: string[] = [];
    const send = (): Promise<void> =>
        sendReport({
            toasts,
            id: "42",
            body: () => ({ account_id: "7", comment: state.comment }),
            create: (body) => {
                created.push(body.comment ?? "");
                const failure = failures.shift();

                return failure ? Promise.reject(failure) : Promise.resolve();
            },
            sent: () => state.sent++,
        });
    const messages = (): string[] => toasts.items.map(({ message }) => message);

    return { toasts, state, created, send, messages };
};

Deno.test("a Retry sends the report as the form says it by then", async () => {
    const { toasts, state, created, send, messages } = reporting([
        new ApiError(500, "Broken", undefined, undefined),
    ]);
    await send();
    const failed = messages();

    state.comment = "second";
    toasts.press(toasts.items[0].id);
    await settle();

    assertEquals(failed, ["Couldn't send the report."]);
    assertEquals([created, state.sent, messages()], [["first", "second"], 1, []]);
});

Deno.test("a refusal that would repeat has no Retry", async () => {
    const { toasts, send, messages } = reporting([
        new ApiError(429, "Too many requests", undefined, undefined),
    ]);

    await send();

    assertEquals(messages(), ["You've sent too many reports today. Try again tomorrow."]);
    assertEquals(toasts.items[0].action, undefined);
    toasts.dismiss(toasts.items[0].id);
});

Deno.test("a second send while one runs does nothing", async () => {
    const { created, state, send } = reporting();

    await Promise.all([send(), send()]);

    assertEquals([created.length, state.sent], [1, 1]);
});
