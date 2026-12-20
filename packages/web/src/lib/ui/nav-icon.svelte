<script lang="ts" module>
import type { SVGAttributes } from "svelte/elements";
import type { LucideIcon } from "@lucide/svelte";
import Bell from "@lucide/svelte/icons/bell";
import Bookmark from "@lucide/svelte/icons/bookmark";
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
import Cloud from "@lucide/svelte/icons/cloud";
import Compass from "@lucide/svelte/icons/compass";
import House from "@lucide/svelte/icons/house";
import Laptop from "@lucide/svelte/icons/laptop";
import List from "@lucide/svelte/icons/list";
import Menu from "@lucide/svelte/icons/menu";
import Palette from "@lucide/svelte/icons/palette";
import PenLine from "@lucide/svelte/icons/pen-line";
import Shield from "@lucide/svelte/icons/shield";
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import type { NavIcon } from "../routes/nav.ts";
import type { SettingsIcon } from "../routes/settings.ts";

/** Every icon the UI draws: the navigation's, and those of its actions. */
export type IconName =
    | NavIcon
    | SettingsIcon
    | "pen"
    | "menu"
    | "chevrons"
    | "chevron-left"
    | "chevron-right"
    | "laptop"
    | "cloud";

const glyphs: Readonly<Record<IconName, LucideIcon>> = {
    home: House,
    bell: Bell,
    compass: Compass,
    list: List,
    bookmark: Bookmark,
    shield: Shield,
    settings: SlidersHorizontal,
    pen: PenLine,
    menu: Menu,
    chevrons: ChevronsUpDown,
    palette: Palette,
    "chevron-left": ChevronLeft,
    "chevron-right": ChevronRight,
    laptop: Laptop,
    cloud: Cloud,
};
</script>

<script lang="ts">
type Props = SVGAttributes<SVGSVGElement> & {
    icon: IconName;
    /** Width and height in pixels. */
    size?: number;
};

let { icon, size = 20, ...rest }: Props = $props();

const Icon = $derived(glyphs[icon]);
</script>

<Icon {...rest} {size} strokeWidth={2} color="currentColor" aria-hidden="true" />
