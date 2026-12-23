import { assertEquals } from "@std/assert";
import { startsPlayable } from "./playable.ts";

const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(
        parts.flatMap((part) =>
            typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part
        ),
    );

/** An `ftyp` box of the major brand and the compatible ones. */
const ftyp = (major: string, ...compatible: string[]) =>
    bytes([0, 0, 0, 16 + 4 * compatible.length], "ftyp", major, [0, 0, 0, 0], ...compatible);

const playable: [string, Uint8Array][] = [
    ...[
        ...["isom", "iso2", "iso9", "isoa", "isoc", "mp41", "mp42", "avc1", "M4A ", "M4B "],
        ...["M4P ", "M4V ", "qt  ", "3gp4", "3g2a", "mmp4", "dash", "MSNV", "F4V ", "XAVC"],
    ].map((brand): [string, Uint8Array] => [`ftyp ${brand}`, ftyp(brand, "isom")]),
    ["QuickTime with moov", bytes([0, 0, 0, 8], "moov")],
    ["QuickTime with mdat", bytes([0, 0, 0, 8], "mdat")],
    ["QuickTime with wide", bytes([0, 0, 0, 8], "wide")],
    ["EBML", bytes([0x1a, 0x45, 0xdf, 0xa3])],
    ["Ogg", bytes("OggS")],
    ["FLAC", bytes("fLaC")],
    ["WAVE", bytes("RIFF", [0, 0, 0, 0], "WAVE")],
    ["AVI", bytes("RIFF", [0, 0, 0, 0], "AVI ")],
    ["AIFF", bytes("FORM", [0, 0, 0, 0], "AIFF")],
    ["AIFC", bytes("FORM", [0, 0, 0, 0], "AIFC")],
    ["ASF", bytes([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11])],
    ["FLV", bytes("FLV", [1])],
    ["AMR", bytes("#!AMR")],
    ["ID3", bytes("ID3", [4, 0])],
];

const other: [string, Uint8Array][] = [
    ["nothing", bytes()],
    ["a cut magic", bytes("Ogg")],
    ["a cut ftyp box", bytes([0, 0, 0, 16], "ftypisom")],
    ["a cut RIFF", bytes("RIFF")],
    ["WebP", bytes("RIFF", [0, 0, 0, 0], "WEBP")],
    ["an unknown ftyp brand", ftyp("abcd", "isom")],
    ...["avif", "avis", "heic", "heix", "msf1", "hevc", "mif1"].map(
        (brand): [string, Uint8Array] => [`${brand} brand`, ftyp("isom", brand)],
    ),
    ["bare MPEG audio", bytes([0xff, 0xfb, 0x90, 0x00])],
    ["MPEG-TS", bytes([0x47, 0x40, 0x00, 0x10])],
    ["text", bytes("export const movie = 1;")],
];

Deno.test("video and audio are recognised by how they start", () => {
    for (const [name, head] of playable) assertEquals(startsPlayable(head), true, name);
});

Deno.test("pictures, weak signatures and cut ones aren't taken for video or audio", () => {
    for (const [name, head] of other) assertEquals(startsPlayable(head), false, name);
});
