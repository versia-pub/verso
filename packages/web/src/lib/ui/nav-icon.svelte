<script lang="ts" module>
import type { SVGAttributes } from "svelte/elements";
import type { LucideIcon } from "@lucide/svelte";
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import Bell from "@lucide/svelte/icons/bell";
import Bookmark from "@lucide/svelte/icons/bookmark";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
import Cloud from "@lucide/svelte/icons/cloud";
import Compass from "@lucide/svelte/icons/compass";
import Globe from "@lucide/svelte/icons/globe";
import House from "@lucide/svelte/icons/house";
import Laptop from "@lucide/svelte/icons/laptop";
import List from "@lucide/svelte/icons/list";
import Menu from "@lucide/svelte/icons/menu";
import Palette from "@lucide/svelte/icons/palette";
import PenLine from "@lucide/svelte/icons/pen-line";
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import UserRound from "@lucide/svelte/icons/user-round";
import Users from "@lucide/svelte/icons/users";
import type { NavIcon } from "../routes/nav.ts";
import type { SettingsIcon } from "../routes/settings.ts";
import type { TimelineIcon } from "../routes/timelines.ts";

/** Every icon the UI draws: those of the navigation and the timelines, and those of its actions. */
export type IconName =
    | NavIcon
    | SettingsIcon
    | TimelineIcon
    | "pen"
    | "menu"
    | "chevrons"
    | "arrow-left"
    | "chevron-right"
    | "chevron-down"
    | "laptop"
    | "cloud";

const glyphs: Readonly<Record<IconName, LucideIcon>> = {
    home: House,
    bell: Bell,
    compass: Compass,
    list: List,
    bookmark: Bookmark,
    settings: SlidersHorizontal,
    pen: PenLine,
    menu: Menu,
    chevrons: ChevronsUpDown,
    palette: Palette,
    "arrow-left": ArrowLeft,
    "chevron-right": ChevronRight,
    "chevron-down": ChevronDown,
    users: Users,
    user: UserRound,
    globe: Globe,
    laptop: Laptop,
    cloud: Cloud,
};
</script>

<script lang="ts">
type Props = Omit<SVGAttributes<SVGSVGElement>, "color"> & {
    icon: IconName;
    /** Width and height in pixels. */
    size?: number;
};

let { icon, size = 20, ...rest }: Props = $props();

const Icon = $derived(glyphs[icon]);
const mirrors = $derived(icon === "arrow-left" || icon === "chevron-right");
</script>

<Icon {...rest} {size} class={[rest.class, mirrors && "nav-icon--mirrors"]} aria-hidden="true" />

<style>
@layer components {
    :global(.nav-icon--mirrors:dir(rtl)) {
        scale: -1 1;
    }
}
</style>
