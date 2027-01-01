<script lang="ts">
import { afterNavigate } from "$app/navigation";
import type { HistoryTarget } from "../features/history/history.ts";
import type { ListTarget } from "../features/lists/list-target.ts";
import type { ReportTarget } from "../features/report/report.ts";
import { useApp } from "../ui/app-context.ts";
import type { DialogHost } from "./dialog-host.svelte.ts";
import { lazyDialog } from "./lazy-dialog.svelte.ts";

type Props = {
    report: DialogHost<ReportTarget>;
    editHistory: DialogHost<HistoryTarget>;
    listEditor: DialogHost<ListTarget>;
};

let { report, editHistory, listEditor }: Props = $props();

const { toasts, session } = useApp();

/** What would open the dialog of `host` as it is now, unless another is open or the account left. */
const reopening = <T>(host: DialogHost<T>): (() => void) | undefined => {
    const asked = host.current;
    if (asked === undefined) return undefined;

    const account = session.currentId;

    return () => {
        if (host.current === undefined && session.currentId === account) host.open(asked.target);
    };
};

const reportDialog = lazyDialog({
    asked: () => report.current !== undefined,
    load: () => import("../features/report/report-dialog.svelte"),
    failure: "Couldn’t open the report form",
    close: () => report.close(),
    again: () => reopening(report),
    toasts,
});
const historyDialog = lazyDialog({
    asked: () => editHistory.current !== undefined,
    load: () => import("../features/history/history-dialog.svelte"),
    failure: "Couldn’t open the edit history",
    close: () => editHistory.close(),
    again: () => reopening(editHistory),
    toasts,
});
const listDialog = lazyDialog({
    asked: () => listEditor.current !== undefined,
    load: () => import("../features/lists/list-dialog.svelte"),
    failure: "Couldn’t open the list",
    close: () => listEditor.close(),
    again: () => reopening(listEditor),
    toasts,
});

// One still loading must not open over the next page.
afterNavigate(({ from, to }) => {
    if (from?.url?.pathname === to?.url.pathname) return;

    if (reportDialog.component === undefined) report.close();
    if (historyDialog.component === undefined) editHistory.close();
    if (listDialog.component === undefined) listEditor.close();
});
</script>

{#if report.current !== undefined && reportDialog.component !== undefined}
    {@const { id, target } = report.current}
    {#key id}
        <reportDialog.component {target} onClose={report.close} />
    {/key}
{/if}
{#if editHistory.current !== undefined && historyDialog.component !== undefined}
    {@const { id, target } = editHistory.current}
    {#key id}
        <historyDialog.component {target} onClose={editHistory.close} />
    {/key}
{/if}
{#if listEditor.current !== undefined && listDialog.component !== undefined}
    {@const { id, target } = listEditor.current}
    {#key id}
        <listDialog.component {target} onClose={listEditor.close} />
    {/key}
{/if}
