<script lang="ts">
import { afterNavigate } from "$app/navigation";
import type { HistoryTarget } from "../features/history/history.ts";
import type { ReportTarget } from "../features/report/report.ts";
import { useApp } from "../ui/app-context.ts";
import type { DialogHost } from "./dialog-host.svelte.ts";
import { lazyDialog } from "./lazy-dialog.svelte.ts";

type Props = {
    report: DialogHost<ReportTarget>;
    editHistory: DialogHost<HistoryTarget>;
};

let { report, editHistory }: Props = $props();

const { toasts } = useApp();

const reportDialog = lazyDialog({
    asked: () => report.current !== undefined,
    load: () => import("../features/report/report-dialog.svelte"),
    failure: "Couldn't open the report form",
    close: () => report.close(),
    toasts,
});
const historyDialog = lazyDialog({
    asked: () => editHistory.current !== undefined,
    load: () => import("../features/history/history-dialog.svelte"),
    failure: "Couldn't open the edit history",
    close: () => editHistory.close(),
    toasts,
});

// One still loading must not open over the next page.
afterNavigate(({ from, to }) => {
    if (from?.url?.pathname === to?.url.pathname) return;

    if (reportDialog.component === undefined) report.close();
    if (historyDialog.component === undefined) editHistory.close();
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
