import { AwsV4Signer } from "aws4fetch";
import type { Server } from "./fake_transport.ts";
import type { S3Bucket } from "../adapters/s3_files.ts";

/** The bucket a fake S3 server has, at `s3.test`. */
export const fakeBucket: S3Bucket = {
    endpoint: "https://s3.test",
    region: "garage",
    bucket: "media",
    accessKeyId: "GK0123",
    secretAccessKey: "secret",
};

/** The response to a GET of `bytes`, or of the part its `Range` header asks for. */
const got = (bytes: Uint8Array, range: string | null) => {
    const size = bytes.length;
    const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(range ?? "") ?? [];
    if (first === undefined) {
        return new Response(bytes.slice(), { headers: { "content-length": String(size) } });
    }

    const start = first === "" ? Math.max(size - Number(last), 0) : Number(first);
    const end = first === "" || last === "" ? size - 1 : Math.min(Number(last), size - 1);
    if (start > end) {
        return new Response("<Error><Code>InvalidRange</Code></Error>", {
            status: 416,
            headers: { "content-range": `bytes */${size}` },
        });
    }

    return new Response(bytes.slice(start, end + 1), {
        status: 206,
        headers: {
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${size}`,
        },
    });
};

export type FakeS3 = Server & {
    /** The objects in the bucket, by name, with their content types. */
    readonly objects: Map<string, { bytes: Uint8Array; type: string | null }>;
};

/**
 * Whether `request` is signed with the bucket's key, at the time in its `x-amz-date`. The expected
 * signature is computed with aws4fetch, so this checks what the app sent, not how aws4fetch signs.
 */
const signed = async (request: Request) => {
    const headers = new Headers(request.headers);
    headers.delete("authorization");
    const expected = await new AwsV4Signer({
        method: request.method,
        url: request.url,
        headers,
        accessKeyId: fakeBucket.accessKeyId,
        secretAccessKey: fakeBucket.secretAccessKey,
        service: "s3",
        region: fakeBucket.region,
        datetime: headers.get("x-amz-date") ?? "",
    }).authHeader();

    return request.headers.get("authorization") === expected;
};

/**
 * Responds as an S3 server would for `fakeBucket`, storing objects in memory. Like S3, it validates
 * that a request is signed with the bucket's key, and that a body's `x-amz-content-sha256` is its
 * SHA-256.
 */
export const fakeS3 = (): FakeS3 => {
    const objects: FakeS3["objects"] = new Map();
    const prefix = `/${fakeBucket.bucket}/`;

    const server = async (request: Request) => {
        const { pathname } = new URL(request.url);

        if (!await signed(request)) {
            return new Response("<Error><Code>SignatureDoesNotMatch</Code></Error>", {
                status: 403,
            });
        }

        if (!pathname.startsWith(prefix)) {
            return new Response("<Error><Code>NoSuchBucket</Code></Error>", { status: 404 });
        }

        const name = pathname.slice(prefix.length);
        const object = objects.get(name);
        const missing = () =>
            new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });

        switch (request.method) {
            case "PUT": {
                const bytes = new Uint8Array(await request.arrayBuffer());
                const sha256 = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();

                if (request.headers.get("x-amz-content-sha256") !== sha256) {
                    return new Response("<Error><Code>XAmzContentSHA256Mismatch</Code></Error>", {
                        status: 400,
                    });
                }

                objects.set(name, { bytes, type: request.headers.get("content-type") });
                return new Response(null, { status: 200 });
            }
            case "GET":
                return object ? got(object.bytes, request.headers.get("range")) : missing();
            case "HEAD":
                return object
                    ? new Response(null, {
                        headers: { "content-length": String(object.bytes.length) },
                    })
                    : missing();
            case "DELETE":
                objects.delete(name);
                return new Response(null, { status: 204 });
            default:
                return new Response(null, { status: 405 });
        }
    };

    return Object.assign(server, { objects });
};
