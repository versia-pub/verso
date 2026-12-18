<script lang="ts">
type Props = {
    label: string;
    /** Shown after the label when above 0, and a screen reader reads it as pending. */
    count?: number;
};

let { label, count }: Props = $props();
</script>

<span>{label}{#if count !== undefined && count > 0}<span aria-hidden="true">&nbsp;· {count}</span><span
        class="visually-hidden">{count} pending</span>{/if}</span>
