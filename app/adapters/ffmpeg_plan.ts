/**
 * Decides which streams of an upload are copied and which converted, and the ffmpeg arguments that
 * do so.
 * @module
 */
import type { Source, VideoStream } from "./ffmpeg_probe.ts";

type Container = "mp4" | "webm" | "mp3" | "ogg" | "flac" | "wav";

/** How a file is made into the one Verso stores. A stream that isn't there has no action. */
export type Plan = {
    readonly container: Container;
    readonly mediaType: string;
    readonly video?: "copy" | "convert";
    readonly audio?: "copy" | "convert";
};

const audioTypes: Record<Container, string> = {
    mp4: "audio/mp4",
    webm: "audio/webm",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    flac: "audio/flac",
    wav: "audio/wav",
};

const h264Pixels: ReadonlySet<string> = new Set(["yuv420p", "yuvj420p"]);
/**
 * The formats H.264 is copied from. AVI and ASF lose the order of its frames, and AVCHD camcorders,
 * which record MPEG-TS, write GPS and dates in the video itself.
 */
const h264Formats: ReadonlySet<string> = new Set(
    ["mov,mp4,m4a,3gp,3g2,mj2", "matroska,webm", "flv"],
);
const fourTwoZero: ReadonlySet<string> = new Set([...h264Pixels, "yuv420p10le"]);
const wavCodecs: ReadonlySet<string> = new Set(
    ["pcm_u8", "pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le"],
);

const videoPlan = (
    container: "mp4" | "webm",
    video: "copy" | "convert",
    audio: "copy" | "convert" | undefined,
): Plan => ({ container, mediaType: `video/${container}`, video, audio });

const audioPlan = (container: Container, audio: "copy" | "convert"): Plan => ({
    container,
    mediaType: audioTypes[container],
    audio,
});

/** The plan that converts every stream, to H.264 and AAC in MP4. */
const conversionOf = ({ video, audio }: Source): Plan =>
    video ? videoPlan("mp4", "convert", audio && "convert") : audioPlan("mp4", "convert");

const planVideo = (source: Source, video: VideoStream, maxPixels: number) => {
    const { audio, formatName } = source;
    const { codec, pixelFormat = "" } = video;
    const fits = video.width * video.height <= maxPixels;
    const upright = !video.rotated && video.square;
    // Vorbis has its tags in the codec's own header, which WebM would keep.
    const webmAudio = !audio || audio.codec === "opus";
    const mp4Audio = audio && (audio.codec === "aac" ? "copy" : "convert");

    if (
        fits && codec === "h264" && h264Pixels.has(pixelFormat) && h264Formats.has(formatName)
    ) {
        return videoPlan("mp4", "copy", mp4Audio);
    }
    if (fits && upright && fourTwoZero.has(pixelFormat)) {
        const modern = codec === "vp9" || codec === "av1";
        if (webmAudio && (modern || codec === "vp8")) {
            return videoPlan("webm", "copy", audio && "copy");
        }
        if (modern) return videoPlan("mp4", "copy", mp4Audio);
    }

    return videoPlan("mp4", "convert", mp4Audio);
};

const planAudio = (source: Source, codec: string) => {
    if (codec === "mp3") return audioPlan("mp3", "copy");
    if (codec === "aac") return audioPlan("mp4", "copy");
    if (codec === "vorbis") return audioPlan("ogg", "copy");
    if (codec === "opus") {
        return audioPlan(source.formatName === "matroska,webm" ? "webm" : "ogg", "copy");
    }
    if (codec === "flac") return audioPlan("flac", "copy");
    if (source.formatName === "wav" && wavCodecs.has(codec)) return audioPlan("wav", "copy");

    return audioPlan("mp4", "convert");
};

/** The plan that converts as little as browsers allow, with video of at most `maxPixels`. */
export const planFor = (source: Source, maxPixels: number): Plan =>
    source.video
        ? planVideo(source, source.video, maxPixels)
        : planAudio(source, source.audio?.codec ?? "");

/** The plans to try in turn: one that copies anything is tried again as a conversion. */
export const attemptsFor = (source: Source, maxPixels: number): Plan[] => {
    const plan = planFor(source, maxPixels);

    return plan.video === "copy" || plan.audio === "copy" ? [plan, conversionOf(source)] : [plan];
};

/** H.264 of at most `maxPixels`, with square pixels and both sides even, as it needs. */
const convertVideo = ({ width, height }: VideoStream, maxPixels: number) => {
    const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
    const even = (side: number) => Math.max(2, Math.floor(side * scale / 2) * 2);

    return [
        ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"],
        ["-maxrate", "10M", "-bufsize", "20M", "-pix_fmt", "yuv420p"],
        // At a constant rate, a gap in the timestamps would be filled with frames.
        ["-fps_mode", "vfr"],
        ["-vf", `scale=${even(width)}:${even(height)},setsar=1`],
    ].flat();
};

/** The ffmpeg output arguments that carry `plan` out on `source`, without any metadata. */
export const outputArgs = (
    plan: Plan,
    { video, audio }: Source,
    maxPixels: number,
): string[] => {
    const args: string[] = [];
    if (video) {
        args.push("-map", `0:${video.index}`);
        args.push(
            ...plan.video === "copy" ? ["-c:v", "copy"] : convertVideo(video, maxPixels),
        );
    }
    if (audio) {
        args.push("-map", `0:${audio.index}`);
        const channels = audio.channels === 1 ? "1" : "2";
        args.push(
            ...plan.audio === "copy"
                ? ["-c:a", "copy"]
                : ["-c:a", "aac", "-b:a", "192k", "-ac", channels],
        );
    }

    args.push("-map_metadata", "-1", "-map_chapters", "-1", "-bitexact");
    if (plan.container === "mp4") args.push("-movflags", "+faststart");
    if (plan.container === "mp3") args.push("-id3v2_version", "0");

    return [...args, "-f", plan.container];
};
