<script lang="ts">
import { tick } from "svelte";
import { reportCommentLimit } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import DialogFrame from "../../ui/dialog-frame.svelte";
import Modal from "../../ui/modal.svelte";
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
const closing = dialogClosing(() => dialog, () => onClose());
const { close, closed } = closing;

// A stray press on the backdrop mustn't lose what was typed.
const dismiss = (): void => {
    if (form.comment.trim() === "") close();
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
        if (!closing.gone && dialog?.open) failure = failureOf(thrown);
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
    style="--modal-width: 30rem; --dialog-gap: var(--space-4)"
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
        <DialogFrame
            {id}
            title={target.post === undefined ? "Report account" : "Report post"}
            intro="Your server's moderators get this. The person isn't told."
        >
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
                    description="It's sent there without your name."
                >
                    Also send to <bdi>{domain}</bdi>
                </Checkbox>
            {/if}

            {#snippet footer()}
                <p class="report-dialog__failure" role="alert">{failure}</p>
                <div class="report-dialog__actions">
                    <Button variant="ghost" onclick={close}>Cancel</Button>
                    <Button variant="danger" type="submit" aria-disabled={sending}>Report</Button>
                </div>
            {/snippet}
        </DialogFrame>
    </form>
</Modal>

<style>
@layer components {
    /* The frame has to be the dialog's own flex item to shrink and scroll. */
    .report-dialog {
        display: contents;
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
}
</style>
