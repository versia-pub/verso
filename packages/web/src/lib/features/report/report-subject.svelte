<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import { nameOf } from "../../ui/status/name.ts";
import StatusCompactHead from "../../ui/status/status-compact-head.svelte";
import StatusCompact from "../../ui/status/status-compact.svelte";
import PostReference from "../compose/post-reference.svelte";
import { domainOf } from "../status/app-status.ts";
import type { ReportTarget } from "./report.ts";

type Props = {
    target: ReportTarget;
    /** The id, for the dialog it describes. */
    id: string;
};

let { target, id }: Props = $props();

const app = useApp();
const handle = $derived(`@${target.account.acct}`);
</script>

<div class="report-subject">
    {#if target.post === undefined}
        <!-- The row shows the domain apart from the handle, so this says the two as one. -->
        <p class="visually-hidden" {id}>Reporting {nameOf(target.account)} {handle}</p>
        <div class="report-subject__account" inert>
            <StatusCompactHead account={target.account} domain={domainOf(app)} fullHandle />
        </div>
    {:else}
        <PostReference opening="Reporting" status={target.post} {handle} {id}>
            <StatusCompact status={target.post} domain={domainOf(app)} lines={3} fullHandle />
        </PostReference>
    {/if}
</div>

<style>
@layer components {
    .report-subject {
        min-width: 0;
        padding: var(--space-3);
        border-radius: var(--radius-md);
        background: var(--soft);
        font-size: var(--text-meta);

        /* A chip's own fill is the card's. */
        & :global(.status-author__domain) {
            background: var(--surface);
        }
    }

    /* The author's row wraps by the width of its container. */
    .report-subject__account {
        container-type: inline-size;
    }
}
</style>
