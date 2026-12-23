/**
 * The `Range` request header.
 * @module
 */
import type { ByteRange } from "../kernel/files.ts";

/** A position in a file, held to the largest safe integer, which is past the end of any file. */
const position = (digits: string) => Math.min(Number(digits), Number.MAX_SAFE_INTEGER);

/**
 * The one range of bytes `header` asks for, or `undefined` if it is ignored: in another unit, of
 * several ranges, or malformed.
 * @see https://www.rfc-editor.org/rfc/rfc9110#section-14.2
 */
export const byteRangeOf = (header: string): ByteRange | undefined => {
    const [, first, last] = /^bytes=[ \t]*(\d*)-(\d*)$/i.exec(header) ?? [];
    if (first === undefined) return undefined;
    if (first === "") return last === "" ? undefined : { suffix: position(last) };

    const start = position(first);
    if (last === "") return { start };

    const end = position(last);
    return start <= end ? { start, end } : undefined;
};
