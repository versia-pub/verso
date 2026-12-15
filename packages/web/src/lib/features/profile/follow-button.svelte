<script lang="ts">
import type { Account, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { relationButton } from "./relation.ts";

type Props = {
    account: Pick<Account, "id" | "acct">;
    relationship: Relationship;
    /** Always soft, even for a button that follows. */
    quiet?: boolean;
};

let { account, relationship, quiet = false }: Props = $props();

const app = useApp();

const button = $derived(relationButton(relationship, `@${account.acct}`));

// The store shows the change at once and puts it back if the server refuses.
const press = (): void => {
    const { relationships, toasts } = app;
    const { action, error } = button;

    relationships?.[action](account.id).catch(() => toasts.show(error, "error"));
};
</script>

<Button
    variant={button.action === "follow" && !quiet ? "strong" : "soft"}
    aria-label={button.name}
    onclick={press}
>
    {button.label}
</Button>
