<script lang="ts">
import { tick } from "svelte";
import { reportCommentLimit } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import Modal from "../../ui/modal.svelte";
import { transitionsEnded } from "../../ui/motion.ts";
import ReportReasons from "./report-reasons.svelte";
import ReportSubject from "./report-subject.svelte";
import {
    checkReport,
    failureOf,
    remoteDomain,
    type ReportForm,
    type ReportProblem,
    type ReportTarget,
} from "./report.ts";

type Props = {
    target: ReportTarget;
    /** Called once it has closed and faded out. */
    onClose: () => void;
};

let { target, onClose }: Props = $props();

const app = useApp();
const id = $props.id();
const domain = $derived(remoteDomain(target.account.acct));
const rules = $derived(app.instance?.rules ?? []);

let form = $state<ReportForm>({ reason: undefined, ruleIds: [], comment: "", forward: false });
/** What was missing at the last press of Report. */
let tried = $state<ReportProblem>();
let sending = $state(false);
let failure = $state("");

const checked = $derived(checkReport(target, form, rules));
const problem = $derived("problem" in checked && checked.problem === tried ? tried : undefined);

let dialog = $state<HTMLDialogElement>();
let reasons = $state<ReturnType<typeof ReportReasons>>();
// The browser gives focus back on close, but not to a row that is gone or from a removed dialog.
const rescueFocus = (): void => {
    const active = document.activeElement;
    if (active === null || active === document.body || dialog?.contains(active)) {
        document.getElementById("main")?.focus({ preventScroll: true });
    }
};

// Removed with the page still open, as by an account switch. A removed dialog still says it's open.
let gone = false;
$effect(() => () => {
    gone = true;
    // Moving focus blurs, which may set state, and a teardown may not.
    queueMicrotask(rescueFocus);
});

const close = (): void => {
    if (!gone) dialog?.close();
};

// A stray press on the backdrop mustn't lose what was typed.
const dismiss = (): void => {
    if (form.comment.trim() === "") close();
};

const closed = async (): Promise<void> => {
    const node = dialog;
    if (node === undefined) return;

    rescueFocus();
    node.inert = true;
    await transitionsEnded(node);
    if (!gone) onClose();
};

const send = async (): Promise<void> => {
    if (sending) return;

    if ("problem" in checked) {
        tried = checked.problem;
        await tick();
        reasons?.focusFirst(tried);

        return;
    }

    sending = true;
    failure = "";

    try {
        if (app.client === undefined) throw new Error("A report needs a client");
        await app.client.reports.create(checked.body);
    } catch (thrown) {
        sending = false;
        // A closed dialog can't show it, so a toast does.
        if (!gone && dialog?.open) failure = failureOf(thrown);
        else app.toasts.show(failureOf(thrown), "error");

        return;
    }

    // Closed first, as the page's live regions are silent behind a modal dialog.
    close();
    app.toasts.show("Report sent.");
};
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open
    style="--modal-width: 30rem"
    aria-labelledby="{id}-title"
    aria-describedby="{id}-intro {id}-subject"
    onOpen={() => reasons?.focusFirst()}
    onDismiss={dismiss}
    onclose={closed}
>
    <form
        class="report-dialog"
        novalidate
        onsubmit={(event) => {
            event.preventDefault();
            void send();
        }}
    >
        <header class="report-dialog__header">
            <h2 class="report-dialog__title" id="{id}-title">
                Report {target.post === undefined ? "account" : "post"}
            </h2>
            <p class="report-dialog__intro" id="{id}-intro">
                Your server's moderators get this. The person isn't told.
            </p>
        </header>

        <div class="report-dialog__body">
            <ReportSubject {target} id="{id}-subject" />

            <ReportReasons
                bind:this={reasons}
                {rules}
                reason={form.reason}
                ruleIds={form.ruleIds}
                {problem}
                onReason={(reason) => (form.reason = reason)}
                onRules={(ruleIds) => (form.ruleIds = ruleIds)}
            />

            <div class="field">
                <label class="field__label" for="{id}-comment">Comment (optional)</label>
                <textarea
                    id="{id}-comment"
                    class="input report-dialog__comment"
                    rows="2"
                    maxlength={reportCommentLimit}
                    dir="auto"
                    bind:value={form.comment}
                ></textarea>
            </div>

            {#if domain !== undefined}
                <Checkbox
                    checked={form.forward}
                    onChange={(forward) => (form.forward = forward)}
                >
                    <span class="report-dialog__forward">
                        <span>Also send to <bdi>{domain}</bdi></span>
                        <span class="report-dialog__hint">It's sent there without your name.</span>
                    </span>
                </Checkbox>
            {/if}
        </div>

        <footer class="report-dialog__footer">
            <p class="report-dialog__failure" role="alert">{failure}</p>
            <div class="report-dialog__actions">
                <Button variant="ghost" onclick={close}>Cancel</Button>
                <Button variant="danger" type="submit" aria-disabled={sending}>Report</Button>
            </div>
        </footer>
    </form>
</Modal>

<style>
@layer components {
    .report-dialog {
        --report-dialog-inset: var(--space-5);

        display: grid;
        grid-template: "header" auto "body" minmax(10rem, 1fr) "footer" auto / minmax(0, 1fr);
        /* The body scrolls. All of it does when large text leaves the body less than its minimum. */
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .report-dialog__header {
        grid-area: header;
        padding: var(--space-4) var(--report-dialog-inset) var(--space-2);
    }

    .report-dialog__title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .report-dialog__intro {
        margin: var(--space-1) 0 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .report-dialog__body {
        grid-area: body;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-4);
        align-content: start;
        min-block-size: 0;
        padding: var(--space-2) var(--report-dialog-inset);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .report-dialog__comment {
        min-block-size: calc(2lh + 2 * var(--space-2));
        max-block-size: calc(8lh + 2 * var(--space-2));
        padding-block: var(--space-2);
        resize: vertical;

        @supports (field-sizing: content) {
            field-sizing: content;
            resize: none;
        }
    }

    .report-dialog__forward {
        display: grid;
        min-inline-size: 0;
        overflow-wrap: anywhere;
    }

    .report-dialog__hint {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .report-dialog__footer {
        grid-area: footer;
        padding: var(--space-3) var(--report-dialog-inset) var(--space-4);
    }

    .report-dialog__failure {
        margin: 0;
        color: var(--danger);
        font-size: var(--text-meta);

        &:not(:empty) {
            margin-block-end: var(--space-2);
        }
    }

    .report-dialog__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
    }

    @media (width < 43.75em) {
        .report-dialog {
            --report-dialog-inset: var(--space-4);
        }

        .report-dialog__footer {
            padding-block-end: calc(var(--space-4) + env(safe-area-inset-bottom));
        }
    }

    /* Too short to pin the header and footer, so they scroll with the body as one. */
    @media (height < 30em) {
        .report-dialog {
            grid-template-rows: repeat(3, max-content);
        }

        .report-dialog__body {
            overflow-y: visible;
        }
    }
}
</style>
