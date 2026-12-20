/**
 * The colours of the page, derived from the accent colour in the Material You way, in both themes.
 * @module
 */
import { hexToOklch, oklchToHex } from "./oklch.ts";

/** The chroma of the default lilac accent, which the neutral tones were measured against. */
const lilacChroma = 0.132;

/** The most the neutrals' chroma grows with a more vivid accent, as a multiple of lilac's. */
const maxChromaScale = 1.5;

/** How yellow hue `h` is, from 0 outside 65-125 degrees to 1 at 95. */
const yellowness = (h: number): number => Math.max(0, 1 - Math.abs(h - 95) / 30);

/**
 * The accent's lightness in both themes: lilac's, and lighter for yellows, which turn mustard. A
 * near-grey's hue means nothing, so it counts only as far as there is chroma.
 */
const accentLightness = (c: number, h: number): number =>
    0.821 + 0.07 * yellowness(h) * Math.min(1, c / 0.05);

/**
 * How much of its chroma a tone darker than 0.5 keeps at hue `h`: dark yellow-greens read as olive,
 * so they keep less, as Material's DislikeAnalyzer does.
 */
const darkChromaKept = (l: number, h: number): number => l < 0.5 ? 1 - 0.6 * yellowness(h) : 1;

/** An OKLCH lightness, a chroma for the default lilac and an opacity. */
type Tone = readonly [l: number, c: number, alpha?: number];

type Tones = { light: Tone; dark: Tone };

const text: Tone = [0.226, 0.043];
const darkBg: Tone = [0.163, 0.029];
const pale: Tone = [0.953, 0.018];

const neutralTones = {
    "--bg": { light: [0.964, 0.012], dark: darkBg },
    "--surface": { light: [1, 0], dark: [0.209, 0.037] },
    "--soft": { light: [0.952, 0.016], dark: [0.26, 0.043] },
    "--text": { light: text, dark: pale },
    "--muted": { light: [0.483, 0.041], dark: [0.745, 0.039] },
    "--mention-lead": { light: [0.543, 0.037], dark: [0.62, 0.041] },
    "--border": { light: [0.915, 0.022], dark: [0.296, 0.048] },
    "--on-accent": { light: text, dark: text },
    "--on-inverse": { light: pale, dark: pale },
    "--scrim": { light: [text[0], text[1], 0.55], dark: [0, 0, 0.6] },
    "--image-label": { light: [darkBg[0], darkBg[1], 0.78], dark: [darkBg[0], darkBg[1], 0.78] },
} as const satisfies Record<string, Tones>;

/** The names of the custom properties the palette sets, `--accent` and the neutrals. */
export const paletteProperties = ["--accent", ...Object.keys(neutralTones)] as [
    "--accent",
    ...(keyof typeof neutralTones)[],
];

/** A custom property the palette sets. */
export type PaletteProperty = typeof paletteProperties[number];

/** The value of each palette property for an `accent` of `#rrggbb`, as `light-dark()` where the themes differ. */
export const paletteFor = (accent: string): Record<PaletteProperty, string> => {
    const { c, h } = hexToOklch(accent);
    const scale = Math.min(c / lilacChroma, maxChromaScale);
    const hex = ([l, chroma, alpha]: Tone): string =>
        oklchToHex({ l, c: chroma * scale * darkChromaKept(l, h), h }, alpha);

    const palette: Record<string, string> = {
        "--accent": oklchToHex({ l: accentLightness(c, h), c, h }),
    };
    for (const [property, { light, dark }] of Object.entries<Tones>(neutralTones)) {
        const [lightHex, darkHex] = [hex(light), hex(dark)];
        palette[property] = lightHex === darkHex ? lightHex : `light-dark(${lightHex}, ${darkHex})`;
    }

    return palette as Record<PaletteProperty, string>;
};
