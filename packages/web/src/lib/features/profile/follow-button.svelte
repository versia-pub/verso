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
    /** Small, and always soft, or without an edge when pressing it would unfollow. */
    small?: boolean;
};

let { account, relationship, quiet = false, small = false }: Props = $props();

const app = useApp();

const button = $derived(relationButton(relationship, `@${account.acct}`));

const variant = $derived.by(() => {
    if (small) return button.action === "unfollow" ? "ghost" : "soft";

    return button.action === "follow" && !quiet ? "strong" : "soft";
});

// The store shows the change at once and puts it back if the server refuses.
const press = (): void => {
    const { action, task } = button;
    const { id } = account;

    void app.toasts.act(() => app.relationships?.[action](id), { what: task, id });
};
</script>

<Button
    {variant}
    size={small ? "small" : undefined}
    aria-label={button.name}
    onclick={press}
>
    {button.label}
</Button>
