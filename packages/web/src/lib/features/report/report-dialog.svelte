<script lang="ts">
import { tick, untrack } from "svelte";
import { reportCommentLimit, type ReportCreate } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import { focusOnOpen } from "../../ui/dialog-focus.ts";
import DialogFrame from "../../ui/dialog-frame.svelte";
import Modal from "../../ui/modal.svelte";
import ReportReasons from "./report-reasons.svelte";
import ReportSubject from "./report-subject.svelte";
import {
    checkReport,
    remoteDomain,
    type ReportForm,
    type ReportProblem,
    type ReportTarget,
    sendReport,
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
const title = $derived(target.post === undefined ? "Report account" : "Report post");

let form = $state<ReportForm>({ reason: undefined, ruleIds: [], comment: "", forward: false });
/** What was missing at the last press of Report. */
let tried = $state<ReportProblem>();
let sending = $state(false);
/** The last body the form made, for a Retry of one that closed unfinished. */
let last: ReportCreate | undefined;
// Read once, as a Retry can come once the dialog has gone.
const reported = untrack(() => target);

const checked = $derived(checkReport(target, form, rules));
const problem = $derived("problem" in checked && checked.problem === tried ? tried : undefined);

let dialog = $state<HTMLDialogElement>();
let reasons = $state<ReturnType<typeof ReportReasons>>();
const closing = dialogClosing(() => dialog, () => onClose());
const { close, closed } = closing;

const held = (): boolean => form.comment.trim() !== "";

const point = async (missing: ReportProblem): Promise<void> => {
    tried = missing;
    await tick();
    reasons?.first(missing)?.focus();
};

/** The form as it is, or as it was once the dialog has closed. */
const body = (): ReportCreate | undefined => {
    const now = checkReport(reported, form, app.instance?.rules ?? []);
    if ("body" in now) {
        last = now.body;
    } else if (!closing.gone && dialog?.open) {
        void point(now.problem);

        return undefined;
    }

    return last;
};

const create = async (filled: ReportCreate): Promise<void> => {
    if (app.client === undefined) throw new Error("A report needs a client");

    sending = true;
    try {
        await app.client.reports.create(filled);
    } catch (thrown) {
        sending = false;
        throw thrown;
    }
};

const sent = (): void => {
    // Closed first, as the page's live regions are silent behind a modal dialog.
    close();
    app.toasts.show("Report sent.");
};

const send = async (): Promise<void> => {
    if (sending) return;
    if ("problem" in checked) return await point(checked.problem);

    const id = `${app.session.currentId}:${reported.post?.id ?? reported.account.id}`;
    await sendReport({ toasts: app.toasts, id, body, create, sent });
};
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open
    style="--modal-width: var(--width-xl); --dialog-gap: var(--space-4)"
    aria-labelledby="{id}-title"
    aria-describedby="{id}-intro {id}-subject"
    onOpen={() => focusOnOpen(reasons?.first())}
    {held}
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
            {title}
            intro="Your server’s moderators get this. The person isn’t told."
            onClose={close}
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
                    description="It’s sent there without your name."
                >
                    Also send to <bdi>{domain}</bdi>
                </Checkbox>
            {/if}

            {#snippet footer()}
                <div class="form-foot">
                    <div class="form-foot__end">
                        <Button variant="ghost" onclick={close}>Cancel</Button>
                        <Button variant="danger" type="submit" aria-disabled={sending}>{title}</Button>
                    </div>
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
        /* Eight lines and the field's padding. */
        max-block-size: calc(7lh + var(--size-field));
    }
}
</style>
