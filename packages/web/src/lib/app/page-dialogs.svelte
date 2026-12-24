<script lang="ts">
import { afterNavigate } from "$app/navigation";
import type { ReportTarget } from "../features/report/report.ts";
import { messageOf } from "../errors.ts";
import type { ToastsState } from "../ui/toasts.svelte.ts";
import type { DialogHost } from "./dialog-host.svelte.ts";

type Props = {
    report: DialogHost<ReportTarget>;
    toasts: ToastsState;
};

let { report, toasts }: Props = $props();

/** A dialog's component, imported the first time `host` has one to show. */
const lazyDialog = <C>(
    host: () => Pick<DialogHost<unknown>, "current" | "close">,
    load: () => Promise<{ default: C }>,
    failure: string,
): { readonly component: C | undefined } => {
    let component = $state.raw<C>();
    // A new target while the import is pending must not report its failure twice.
    const asked = $derived(host().current !== undefined);

    $effect(() => {
        if (!asked || component !== undefined) return;

        load().then(
            (module) => {
                component = module.default;
            },
            (thrown: unknown) => {
                toasts.show(`${failure}: ${messageOf(thrown)}`, "error");
                host().close();
            },
        );
    });

    // One still loading must not open over the next page.
    afterNavigate(({ from, to }) => {
        if (component === undefined && from?.url?.pathname !== to?.url.pathname) host().close();
    });

    return {
        get component() {
            return component;
        },
    };
};

const reportDialog = lazyDialog(
    () => report,
    () => import("../features/report/report-dialog.svelte"),
    "Couldn't open the report form",
);
</script>

{#if report.current !== undefined && reportDialog.component !== undefined}
    {@const { id, target } = report.current}
    {#key id}
        <reportDialog.component {target} onClose={report.close} />
    {/key}
{/if}
