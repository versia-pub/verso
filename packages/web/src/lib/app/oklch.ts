/**
 * Colour maths for the palette: sRGB hex to OKLCH and back, mapping into the sRGB gamut.
 * @module
 */

/** A colour in OKLCH: lightness 0 to 1, chroma from 0 and hue in degrees. */
export type Oklch = { l: number; c: number; h: number };

const toLinear = (v: number): number => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

const fromLinear = (v: number): number =>
    v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** The sRGB channels, 0 to 1, of a `#rrggbb` colour. */
export const hexToRgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
];

/** The OKLCH colour of a `#rrggbb` colour. */
export const hexToOklch = (hex: string): Oklch => {
    const [r, g, b] = hexToRgb(hex).map(toLinear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

    return {
        l: lightness,
        c: Math.hypot(a, bb),
        h: (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360,
    };
};

const linearRgb = ({ l, c, h }: Oklch): [number, number, number] => {
    const a = c * Math.cos(h * Math.PI / 180);
    const b = c * Math.sin(h * Math.PI / 180);
    const lp = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const mp = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const sp = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

    return [
        4.0767416621 * lp - 3.3077115913 * mp + 0.2309699292 * sp,
        -1.2684380046 * lp + 2.6097574011 * mp - 0.3413193965 * sp,
        -0.0041960863 * lp - 0.7034186147 * mp + 1.707614701 * sp,
    ];
};

const inGamut = (color: Oklch): boolean =>
    linearRgb(color).every((v) => v >= -0.0001 && v <= 1.0001);

const byte = (linear: number): string =>
    Math.round(Math.min(Math.max(fromLinear(Math.min(Math.max(linear, 0), 1)), 0), 1) * 255)
        .toString(16)
        .padStart(2, "0");

/**
 * The `#rrggbb` colour of an OKLCH one, or `#rrggbbaa` with an `alpha` below 1. A colour outside
 * sRGB keeps its lightness and hue and loses chroma, which clipping would not do.
 */
export const oklchToHex = (color: Oklch, alpha = 1): string => {
    let { c } = color;

    if (!inGamut(color)) {
        let low = 0;
        let high = c;
        for (let i = 0; i < 24; i++) {
            const mid = (low + high) / 2;
            if (inGamut({ ...color, c: mid })) low = mid;
            else high = mid;
        }
        c = low;
    }

    const hex = linearRgb({ ...color, c }).map(byte).join("");

    return alpha < 1
        ? `#${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`
        : `#${hex}`;
};
