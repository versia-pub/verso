import { assert, assertEquals } from "@std/assert";
import { hexToOklch, hexToRgb, oklchToHex } from "./oklch.ts";
import { paletteFor, paletteProperties, type PaletteProperty } from "./palette.ts";

type Theme = "light" | "dark";

const lilac = "#e6a9fe";

/** The `#rrggbb` of a palette value in a theme, without any alpha. */
const part = (value: string, theme: Theme): string => {
    const match = value.match(/^light-dark\((#[0-9a-f]{6,8}), (#[0-9a-f]{6,8})\)$/);
    const picked = match ? match[theme === "light" ? 1 : 2] : value;

    return picked.slice(0, 7);
};

const luminance = (hex: string): number => {
    const [r, g, b] = hexToRgb(hex).map((v) =>
        v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    );

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string): number => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);

    return (high + 0.05) / (low + 0.05);
};

const mix = (a: string, b: string, share: number): string =>
    "#" +
    hexToRgb(a).map((v, i) =>
        Math.round((v * share + hexToRgb(b)[i] * (1 - share)) * 255).toString(16).padStart(2, "0")
    ).join("");

const closeTo = (actual: string, expected: string, tolerance = 3): boolean =>
    hexToRgb(actual).every((v, i) => Math.abs(v - hexToRgb(expected)[i]) * 255 <= tolerance);

Deno.test("the default lilac gives the colours of the default theme", () => {
    const palette = paletteFor(lilac);
    const expected: Record<string, [string, string]> = {
        "--bg": ["#f6f1f9", "#120a17"],
        "--surface": ["#ffffff", "#1d1325"],
        "--soft": ["#f3ecf7", "#2a1e34"],
        "--text": ["#22162b", "#f4ecf8"],
        "--muted": ["#665870", "#b4a6bf"],
        "--mention-lead": ["#766a80", "#8d809a"],
        "--border": ["#e8dfee", "#34263f"],
        "--on-accent": ["#22162b", "#22162b"],
        "--on-inverse": ["#f4ecf8", "#f4ecf8"],
    };

    for (const [property, [light, dark]] of Object.entries(expected)) {
        const value = palette[property as PaletteProperty];

        assert(closeTo(part(value, "light"), light), `${property} light ${value}`);
        assert(closeTo(part(value, "dark"), dark), `${property} dark ${value}`);
    }
    assert(closeTo(palette["--accent"], lilac), palette["--accent"]);
});

Deno.test("the scrim colour is opaque and black in dark, and the image label keeps its opacity", () => {
    const palette = paletteFor(lilac);

    assertEquals(palette["--scrim-color"].match(/#[0-9a-f]+/g)?.map((v) => v.length), [7, 7]);
    assert(closeTo(part(palette["--scrim-color"], "light"), "#22162b"));
    assertEquals(part(palette["--scrim-color"], "dark"), "#000000");
    assert(closeTo(part(palette["--image-label"], "dark"), "#120a17"));
    assertEquals(palette["--image-label"].length, 9);
    assertEquals(palette["--image-label"].slice(7), "c7");
});

Deno.test("a grey accent gives grey neutrals", () => {
    const palette = paletteFor("#808080");

    for (const property of paletteProperties.filter((name) => name !== "--accent")) {
        for (const theme of ["light", "dark"] as const) {
            assert(
                hexToOklch(part(palette[property], theme)).c < 0.002,
                `${property} ${theme} ${palette[property]}`,
            );
        }
    }
});

Deno.test("a black or white accent still gives an accent of the pinned lightness", () => {
    for (const pick of ["#000000", "#ffffff"]) {
        const { l } = hexToOklch(paletteFor(pick)["--accent"]);

        assert(Math.abs(l - 0.821) < 0.01, `${pick} ${l}`);
    }
});

Deno.test("a more vivid accent colours the neutrals more", () => {
    const chromaOf = (accent: string) => hexToOklch(part(paletteFor(accent)["--bg"], "dark")).c;

    assert(chromaOf(oklchToHex({ l: 0.8, c: 0.2, h: 150 })) > chromaOf(lilac));
});

Deno.test("the neutrals stop gaining chroma at one and a half times lilac's", () => {
    const chromaOf = (c: number) =>
        hexToOklch(part(paletteFor(oklchToHex({ l: 0.6, c, h: 316 }))["--border"], "dark")).c;

    assert(Math.abs(chromaOf(0.25) - chromaOf(0.2)) < 0.003, `${chromaOf(0.25)} ${chromaOf(0.2)}`);
});

Deno.test("a yellow accent gives every tone darker than the middle less chroma", () => {
    const chromaOf = (h: number, property: PaletteProperty, theme: Theme) =>
        hexToOklch(part(paletteFor(oklchToHex({ l: 0.9, c: 0.12, h }))[property], theme)).c;
    const darkTones = [
        ["--bg", "dark"],
        ["--surface", "dark"],
        ["--soft", "dark"],
        ["--border", "dark"],
        ["--muted", "light"],
    ] as const;

    for (const [property, theme] of darkTones) {
        const yellow = chromaOf(95, property, theme) / chromaOf(95, "--bg", "light");
        const blue = chromaOf(240, property, theme) / chromaOf(240, "--bg", "light");

        assert(yellow < blue * 0.6, `${property} ${theme} ${yellow} ${blue}`);
    }
});

Deno.test("every colour of every accent is a valid colour and meets its contrast", () => {
    const valid = /^(#[0-9a-f]{6,8}|light-dark\(#[0-9a-f]{6,8}, #[0-9a-f]{6,8}\))$/;
    const failures: string[] = [];
    const check = (name: string, ratio: number, least: number) => {
        if (ratio < least) failures.push(`${name} ${ratio.toFixed(2)} < ${least}`);
    };

    for (let hue = 0; hue < 360; hue += 10) {
        for (const chroma of [0, 0.03, 0.1, 0.2, 0.37]) {
            const accent = oklchToHex({ l: 0.8, c: chroma, h: hue });
            const palette = paletteFor(accent);

            for (const property of paletteProperties) {
                assert(valid.test(palette[property]), `${accent} ${palette[property]}`);
            }

            for (const theme of ["light", "dark"] as const) {
                const at = (property: PaletteProperty) => part(palette[property], theme);
                const name = (what: string) => `${accent} ${theme} ${what}`;

                for (const surface of ["--bg", "--surface", "--soft"] as const) {
                    check(
                        name(`text/${surface}`),
                        contrast(at("--text"), at(surface)),
                        7,
                    );
                    check(
                        name(`muted/${surface}`),
                        contrast(at("--muted"), at(surface)),
                        4.5,
                    );
                }
                check(
                    name("mention-lead/text"),
                    contrast(at("--mention-lead"), at("--text")),
                    3,
                );
                check(
                    name("on-accent/accent"),
                    contrast(at("--on-accent"), at("--accent")),
                    4.5,
                );
                check(
                    name("on-inverse/on-accent"),
                    contrast(at("--on-inverse"), at("--on-accent")),
                    4.5,
                );
            }

            const link = mix(palette["--accent"], part(palette["--text"], "light"), 0.45);
            check(
                `${accent} link/surface`,
                contrast(link, part(palette["--surface"], "light")),
                4.5,
            );
        }
    }

    assertEquals(failures, []);
});
