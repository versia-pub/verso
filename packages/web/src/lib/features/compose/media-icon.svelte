<script lang="ts">
import AudioLines from "@lucide/svelte/icons/audio-lines";
import File from "@lucide/svelte/icons/file";
import Film from "@lucide/svelte/icons/film";
import ImageIcon from "@lucide/svelte/icons/image";

type Props = {
    /** The media's type, like "video". */
    type: string;
    size: number;
};

let { type, size }: Props = $props();

const icons: Readonly<Record<string, typeof File>> = {
    image: ImageIcon,
    gifv: ImageIcon,
    video: Film,
    audio: AudioLines,
};

const Icon = $derived(icons[type] ?? File);
</script>

<Icon {size} aria-hidden="true" />
