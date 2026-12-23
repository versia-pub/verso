import { createHash } from "node:crypto";
import type { FileSource } from "../kernel/files.ts";
import {
    holdsImages,
    type PlayableDetails,
    type PlayableProcessor,
    type PlayableRefusal,
    startsPlayable,
} from "../kernel/playable.ts";
import { attemptsFor, outputArgs, type Plan } from "./ffmpeg_plan.ts";
import { type Source, sourceOf } from "./ffmpeg_probe.ts";
import { headOf } from "./vips_images.ts";

export type FfmpegOptions = {
    /** How many pixels a stored video's frames may have. Larger ones are scaled down. */
    readonly maxPixels: number;
    /** How many pixels an upload's frames may have, to be read at all. */
    readonly maxInputPixels?: number;
    /** How long copying or converting a file may take, in milliseconds. Defaults to half an hour. */
    readonly convertTimeoutMs?: number;
    /** Where files are stored while they are processed. Defaults to the temporary directory. */
    readonly directory?: string;
};

/**
 * The demuxers ffmpeg may read an upload with, by one of their names. Those of playlists, such as
 * HLS, DASH and concat, read the files they name, so they are left out.
 */
const demuxers = "mov,matroska,webm,ogg,wav,w64,mp3,flac,aac,avi,asf,mpegts,mpeg,flv,aiff,amr,caf";

/** How many threads ffmpeg may decode or encode with. */
const threads = ["-threads", "4"];

/** How long reading a file may take. */
const probeTimeoutMs = 60_000;

/** Fits a picture, with square pixels, in a 1280-pixel square. */
const stillFilter = "scale=w='min(1280,iw*sar)':h='min(1280,ih)'" +
    ":force_original_aspect_ratio=decrease:reset_sar=1";

const refuse = (reason: PlayableRefusal) => ({ ok: false, reason }) as const;

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** Runs `program`, killing it if it takes longer than `timeoutMs`. */
const run = async (program: string, args: string[], timeoutMs: number) => {
    const child = new Deno.Command(program, {
        args,
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
    }).spawn();
    // ffmpeg can go on for hours after a SIGTERM, which is all that `signal` would send.
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    const output = child.output();
    const { signal } = await child.status;
    clearTimeout(timer);

    return { ...await output, timedOut: signal === "SIGKILL" };
};

/** The file at `path` as one to store, hashed without holding it all in memory. */
const fileSource = async (path: string): Promise<FileSource> => {
    const hash = createHash("sha256");
    let size = 0;
    for await (const chunk of (await Deno.open(path)).readable) {
        hash.update(chunk);
        size += chunk.length;
    }

    return {
        size,
        sha256: hash.digest("hex"),
        open: async () => (await Deno.open(path)).readable,
    };
};

const detailsOf = (
    { video, duration }: Source,
    still: Uint8Array<ArrayBuffer> | undefined,
): PlayableDetails => ({
    kind: video ? "video" : "audio",
    width: video?.width,
    height: video?.height,
    duration,
    still,
});

/**
 * Processes video and audio with the ffmpeg and ffprobe command-line tools, which must be on the
 * PATH. Uploads are untrusted: ffmpeg reads them only as files, with the demuxers of single files.
 * @see https://ffmpeg.org/ffmpeg.html
 */
export const ffmpegPlayable = (options: FfmpegOptions): PlayableProcessor => {
    const {
        maxPixels,
        maxInputPixels = 36_000_000,
        convertTimeoutMs = 30 * 60_000,
        directory,
    } = options;

    /** The options that limit what reading a file can do. */
    const limits = [
        ["-max_pixels", `${maxInputPixels}`],
        ["-protocol_whitelist", "file"],
        ["-format_whitelist", demuxers],
    ].flat();

    const ffprobe = (path: string) =>
        run("ffprobe", [
            ...["-v", "error", "-hide_banner", ...limits],
            ...["-of", "json", "-show_format", "-show_streams", path],
        ], probeTimeoutMs);

    const ffmpeg = (input: string, args: string[], timeoutMs: number) =>
        run("ffmpeg", [
            ...["-v", "error", "-nostdin", "-hide_banner", "-y", ...limits],
            ...[...threads, "-i", input, ...args],
        ], timeoutMs);

    /**
     * A PNG of what `input` holds: a frame that stands for its video, rather than the first, or
     * else its cover art. `undefined` if it has neither, or it can't be read.
     */
    const stillOf = async (dir: string, input: string, { video, cover }: Source) => {
        const stream = video ? video.index : cover;
        if (stream === undefined) return undefined;

        const path = `${dir}/still.png`;
        const output = await ffmpeg(input, [
            ...["-map", `0:${stream}`, "-frames:v", "1", "-pix_fmt", "rgb24"],
            ...["-vf", video ? `${stillFilter},thumbnail=60` : stillFilter],
            ...["-map_metadata", "-1", "-bitexact", "-c:v", "png", "-f", "image2"],
            ...["-update", "1", path],
        ], probeTimeoutMs);

        return output.success ? await Deno.readFile(path) : undefined;
    };

    /** What the upload at `input` holds, if Verso can take it. */
    const examine = async (input: string) => {
        const head = await headOf(input);
        if (holdsImages(head)) return refuse("unsupported");

        const output = await ffprobe(input);
        if (output.timedOut) return refuse("broken");

        const source = output.success ? sourceOf(text(output.stdout)) : undefined;
        const pixels = source?.video && source.video.width * source.video.height;
        // ffprobe may give a video it can't read no size.
        if (!source || pixels === 0) {
            return refuse(startsPlayable(head) ? "broken" : "unsupported");
        }
        if (pixels !== undefined && pixels > maxInputPixels) return refuse("too-large");

        return { ok: true, source } as const;
    };

    /** Carries out `plan`, and reads what it made, as `output`. */
    const attempt = async (input: string, output: string, source: Source, plan: Plan) => {
        const carried = await ffmpeg(input, [
            ...outputArgs(plan, source, maxPixels),
            ...threads,
            output,
        ], convertTimeoutMs);
        if (carried.timedOut) return refuse("too-large");
        if (!carried.success) return refuse("broken");

        const probe = await ffprobe(output);
        const made = probe.success ? sourceOf(text(probe.stdout)) : undefined;

        return made ? { ok: true, made, mediaType: plan.mediaType } as const : refuse("broken");
    };

    const processIn = async (dir: string, stream: ReadableStream<Uint8Array>) => {
        const input = `${dir}/upload`;
        const output = `${dir}/output`;
        await Deno.writeFile(input, stream);

        const examined = await examine(input);
        if (!examined.ok) return examined;

        const { source } = examined;
        const [first, fallback] = attemptsFor(source, maxPixels);
        let result = await attempt(input, output, source, first);
        if (!result.ok && result.reason === "broken" && fallback) {
            result = await attempt(input, output, source, fallback);
        }
        if (!result.ok) return result;

        // Cover art is left out of the output, so it's read from the upload.
        const still = result.made.video
            ? await stillOf(dir, output, result.made)
            : await stillOf(dir, input, source);
        if (result.made.video && !still) return refuse("broken");

        return {
            ok: true,
            playable: {
                ...detailsOf(result.made, still),
                file: await fileSource(output),
                mediaType: result.mediaType,
                [Symbol.asyncDispose]: () => Deno.remove(dir, { recursive: true }),
            },
        } as const;
    };

    const inspectIn = async (dir: string, stream: ReadableStream<Uint8Array>) => {
        const input = `${dir}/upload`;
        await Deno.writeFile(input, stream);

        const examined = await examine(input);
        if (!examined.ok) return examined;

        const { source } = examined;
        const still = await stillOf(dir, input, source);
        if (source.video && !still) return refuse("broken");

        return { ok: true, details: detailsOf(source, still) } as const;
    };

    /** Runs `work` with a directory of its own, removed afterwards unless `keep` says not to. */
    const withDirectory = async <T>(
        work: (dir: string) => Promise<T>,
        keep: (result: T) => boolean = () => false,
    ) => {
        const dir = await Deno.makeTempDir({ dir: directory, prefix: "verso-playable-" });
        let kept = false;
        try {
            const result = await work(dir);
            kept = keep(result);
            return result;
        } finally {
            if (!kept) await Deno.remove(dir, { recursive: true });
        }
    };

    /** What `program` prints when given `flag`. */
    const printed = async (program: string, flag: string) => {
        const output = await run(program, ["-v", "error", "-hide_banner", flag], probeTimeoutMs);
        if (!output.success) throw new Error(`${program} ${flag} failed: ${text(output.stderr)}`);

        return text(output.stdout);
    };

    return {
        process: (stream) => withDirectory((dir) => processIn(dir, stream), (result) => result.ok),
        inspect: (stream) => withDirectory((dir) => inspectIn(dir, stream)),
        check: async () => {
            const [encoders] = await Promise.all([
                printed("ffmpeg", "-encoders"),
                printed("ffprobe", "-version"),
            ]);
            if (!encoders.includes("libx264")) throw new Error("ffmpeg lacks the libx264 encoder");
        },
    };
};
