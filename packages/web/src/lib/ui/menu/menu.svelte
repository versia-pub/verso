<script lang="ts">
import type { Snippet } from "svelte";
import { type MenuRole, setMenu } from "./menu-context.ts";

type Props = {
    /** `dialog` for content that holds more than items, like a form. */
    role?: MenuRole;
    children: Snippet;
};

let { role = "menu", children }: Props = $props();

const uid = $props.id();
const anchor = `--menu-${uid.replaceAll(/[^a-z0-9]/gi, "")}`;

let open = $state(false);

setMenu({
    id: `${uid}-menu`,
    anchor,
    get open() {
        return open;
    },
    get role() {
        return role;
    },
    setOpen: (value) => {
        open = value;
    },
});
</script>

{@render children()}
