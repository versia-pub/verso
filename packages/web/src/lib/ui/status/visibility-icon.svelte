<script lang="ts">
import type { LucideIcon } from "@lucide/svelte";
import AtSign from "@lucide/svelte/icons/at-sign";
import Globe from "@lucide/svelte/icons/globe";
import Lock from "@lucide/svelte/icons/lock";
import LockOpen from "@lucide/svelte/icons/lock-open";
import type { Visibility } from "../../api/mod.ts";

type Props = {
    visibility: Visibility;
    size: number;
};

let { visibility, size }: Props = $props();

const icons: Record<Visibility, LucideIcon> = {
    public: Globe,
    unlisted: LockOpen,
    private: Lock,
    direct: AtSign,
};

const Icon = $derived(icons[visibility]);
</script>

<Icon {size} aria-hidden="true" />
