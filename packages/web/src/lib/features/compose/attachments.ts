/**
 * The rules for a draft's media and poll, apart from uploading and the composer's state.
 * @module
 */
import { ApiError, type MediaAttachment } from "../../api/mod.ts";
import type { Draft } from "./drafts.ts";
import type { ComposeLimits } from "./limits.ts";

type DraftMedia = Draft["media"][number];
type DraftPoll = NonNullable<Draft["poll"]>;

const sizeFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

const megabytes = (bytes: number): string => `${sizeFormat.format(bytes / 1_048_576)} MB`;

/** Why `file` can't be added when `taken` files are attached or uploading, or `undefined`. */
export const checkFile = (
    file: { readonly name: string; readonly type: string; readonly size: number },
    limits: ComposeLimits,
    taken: number,
): string | undefined => {
    if (taken >= limits.mediaAttachments) {
        return `Can't add ${file.name}: a post holds up to ${limits.mediaAttachments} files.`;
    }

    const accepted = limits.supportedMimeTypes;
    if (accepted !== undefined && !accepted.includes("*/*") && !accepted.includes(file.type)) {
        return `Can't add ${file.name}: this server doesn't accept that type of file.`;
    }

    const max = file.type.startsWith("image/") ? limits.imageSizeLimit : limits.videoSizeLimit;
    if (file.size > max) {
        return `Can't add ${file.name}: it is ${megabytes(file.size)} and the limit is ${
            megabytes(max)
        }.`;
    }

    return undefined;
};

/** What to tell the viewer when uploading the file `name` failed with `thrown`. */
export const uploadFailure = (name: string, thrown: unknown): string => {
    const status = thrown instanceof ApiError ? thrown.status : undefined;
    if (status === 413) return `Couldn't upload ${name}: it is too large for this server.`;
    if (status === 422) {
        return `Couldn't upload ${name}: this server can't process it. Try another file.`;
    }

    return `Couldn't upload ${name}. Try again.`;
};

const presets = [
    { seconds: 300, label: "5 minutes" },
    { seconds: 1_800, label: "30 minutes" },
    { seconds: 3_600, label: "1 hour" },
    { seconds: 21_600, label: "6 hours" },
    { seconds: 43_200, label: "12 hours" },
    { seconds: 86_400, label: "1 day" },
    { seconds: 259_200, label: "3 days" },
    { seconds: 604_800, label: "7 days" },
];

const units = [
    { seconds: 86_400, one: "day", other: "days" },
    { seconds: 3_600, one: "hour", other: "hours" },
    { seconds: 60, one: "minute", other: "minutes" },
];

/** `seconds` in the largest unit that divides it, or in minutes, rounded, when none does. */
const durationLabel = (seconds: number): string => {
    const unit = units.find((candidate) => seconds % candidate.seconds === 0) ?? units[2];
    const count = unit === units[2] && seconds % 60 !== 0
        ? Math.max(1, Math.round(seconds / 60))
        : seconds / (unit?.seconds ?? 60);

    return `${count} ${count === 1 ? unit?.one : unit?.other}`;
};

/**
 * The poll durations the instance allows, shortest first. `current`, a duration a saved draft
 * holds, is added when it is within the range and isn't offered.
 */
export const pollDurations = (
    limits: ComposeLimits,
    current?: number,
): { seconds: number; label: string }[] => {
    const fits = presets.filter(({ seconds }) =>
        seconds >= limits.pollMinExpiry && seconds <= limits.pollMaxExpiry
    );
    const offered = fits.length > 0
        ? fits
        : [{ seconds: limits.pollMinExpiry, label: durationLabel(limits.pollMinExpiry) }];

    if (
        current === undefined || current < limits.pollMinExpiry || current > limits.pollMaxExpiry ||
        offered.some(({ seconds }) => seconds === current)
    ) return offered;

    return [...offered, { seconds: current, label: durationLabel(current) }]
        .sort((a, b) => a.seconds - b.seconds);
};

/** One day if the instance allows it, else the offered duration nearest to it. */
export const defaultPollDuration = (limits: ComposeLimits): number => {
    const day = 86_400;
    const offered = pollDurations(limits).map(({ seconds }) => seconds);

    return offered.reduce((best, seconds) =>
        Math.abs(seconds - day) < Math.abs(best - day) ? seconds : best
    );
};

/** A new poll: two blank options, a single choice, open for the default duration. */
export const emptyPoll = (limits: ComposeLimits): DraftPoll => ({
    options: ["", ""],
    expiresIn: defaultPollDuration(limits),
    multiple: false,
});

/** `attachment`, uploaded by `accountId`, as a draft keeps it. */
export const draftMedia = (attachment: MediaAttachment, accountId: string): DraftMedia => ({
    id: attachment.id,
    description: attachment.description ?? "",
    previewUrl: attachment.preview_url,
    type: attachment.type,
    url: attachment.url ?? "",
    accountId,
    focus: attachment.meta?.focus ?? null,
});

/**
 * `items` with `added` after the last media that was picked before it, or else at the start.
 * `picked` numbers the uploaded media by id in the order their files were picked.
 */
export const placed = (
    items: readonly DraftMedia[],
    added: DraftMedia,
    picked: ReadonlyMap<string, number>,
): DraftMedia[] => {
    const turn = picked.get(added.id) ?? Infinity;
    // Media without a turn was in the draft before any upload.
    const before = items.findLastIndex(({ id }) => (picked.get(id) ?? -1) < turn);

    return items.toSpliced(before + 1, 0, added);
};

/** A copy of `items` with the one at `from` moved to index `to`, kept within the list. */
export const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
    const copy = [...items];
    if (from === to || from < 0 || from >= copy.length) return copy;

    const [item] = copy.splice(from, 1);
    copy.splice(Math.min(Math.max(to, 0), copy.length), 0, item as T);

    return copy;
};

/** How many of the draft's media have no description. */
export const undescribed = (draft: Draft): number =>
    draft.media.filter(({ description }) => description.trim() === "").length;

/**
 * `media` with what another account uploaded uploaded again as `posterId`, in the same order.
 * What can't be fetched is left out and counted. What fails to upload stays as it was, and
 * `error` is the first such failure.
 */
export const rehost = async (
    media: readonly DraftMedia[],
    posterId: string,
    upload: (blob: Blob, description: string) => Promise<MediaAttachment>,
    fetchFile: (url: string) => Promise<Blob>,
): Promise<{ media: DraftMedia[]; dropped: number; error: unknown }> => {
    const settled = await Promise.all(
        media.map(async (item): Promise<{ item?: DraftMedia; error?: unknown; failed?: true }> => {
            if (item.accountId === posterId) return { item };

            let blob: Blob;
            try {
                blob = await fetchFile(item.url);
            } catch {
                return {};
            }

            try {
                return {
                    item: {
                        ...draftMedia(await upload(blob, item.description), posterId),
                        focus: item.focus,
                    },
                };
            } catch (error) {
                return { item, error: error ?? new Error("The upload failed"), failed: true };
            }
        }),
    );
    const kept = settled.flatMap(({ item }) => item === undefined ? [] : [item]);

    return {
        media: kept,
        dropped: media.length - kept.length,
        error: settled.find(({ failed }) => failed)?.error,
    };
};
