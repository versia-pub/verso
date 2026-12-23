import type { FileSource } from "./files.ts";
import { ascii, brandsOf, heifBrands, startsWith } from "./images.ts";

/** The major brands of ISO media files which hold video or audio. */
const playableBrand =
    /^(isom|iso[2-9a-c]|mp4[12]|avc1|M4[ABPV] |qt {2}|3g[p2].|mmp4|dash|MSNV|F4V |XAVC)$/;

/** The first bytes of EBML, which Matroska and WebM are, and of ASF. */
const binaryMagics = [
    [0x1a, 0x45, 0xdf, 0xa3],
    [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11],
];

const textMagics = ["OggS", "fLaC", "FLV\x01", "#!AMR", "ID3"];

/** Whether an ISO media file's brands say it holds HEIF or AVIF images. */
export const holdsImages = (bytes: Uint8Array): boolean =>
    brandsOf(bytes).some((brand) => heifBrands.has(brand));

/** Whether a file is strongly recognised as video or audio from its first bytes. */
export const startsPlayable = (bytes: Uint8Array): boolean => {
    const brands = brandsOf(bytes);
    if (brands.length > 0) return playableBrand.test(brands[0]) && !holdsImages(bytes);

    // QuickTime files may start without an `ftyp` box.
    if (["moov", "mdat", "wide"].includes(ascii(bytes, 4, 8))) return true;
    const chunk = ascii(bytes, 0, 4);
    const form = ascii(bytes, 8, 12);
    if (chunk === "RIFF") return form === "WAVE" || form === "AVI ";
    if (chunk === "FORM") return form === "AIFF" || form === "AIFC";

    return binaryMagics.some((magic) => startsWith(bytes, magic)) ||
        textMagics.some((magic) => ascii(bytes, 0, magic.length) === magic);
};

/** Why an upload isn't video or audio Verso can play. */
export type PlayableRefusal = "unsupported" | "broken" | "too-large";

/** What there is to know about a video or audio file. */
export type PlayableDetails = {
    readonly kind: "video" | "audio";
    /** As displayed, for video only. */
    readonly width?: number;
    readonly height?: number;
    /** In seconds, if known. */
    readonly duration?: number;
    /** A PNG: a frame of a video, or the cover art of audio. */
    readonly still?: Uint8Array<ArrayBuffer>;
};

/** An uploaded video or audio file, made ready to store and play. */
export type ProcessedPlayable = PlayableDetails & AsyncDisposable & {
    /** On disk until disposed of. */
    readonly file: FileSource;
    readonly mediaType: string;
};

/** Turns uploads into video and audio fit to store and play. */
export type PlayableProcessor = {
    /**
     * `input`'s video or audio without metadata, in a format browsers play, converted only if it
     * has to be. Throws if it can't try.
     */
    readonly process: (
        input: ReadableStream<Uint8Array>,
    ) => Promise<
        { ok: true; playable: ProcessedPlayable } | { ok: false; reason: PlayableRefusal }
    >;
    /** What `input` holds, without changing it. Throws if it can't try. */
    readonly inspect: (
        input: ReadableStream<Uint8Array>,
    ) => Promise<{ ok: true; details: PlayableDetails } | { ok: false; reason: PlayableRefusal }>;
    /** Throws unless Verso can process video and audio, so it stops when it starts. */
    readonly check: () => Promise<void>;
};
