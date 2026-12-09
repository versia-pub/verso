<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import LinkTabs from "../../ui/link-tabs.svelte";

type Props = {
    /** The href of the current tab, when the path doesn't say. */
    current?: string;
};

let { current }: Props = $props();

const app = useApp();

const tabs = $derived([
    ...(app.session.signedIn ? [{ href: "/", label: "Home" }] : []),
    { href: "/explore/local", label: "Local" },
    { href: "/explore/federated", label: "Federated" },
]);
</script>

<LinkTabs label="Timelines" {tabs} {current} />
