# Media

Media is anything attached to a status, or used as an avatar, header or custom emoji. Local media is
an uploaded file, kept in the file store. Remote media is a URL and the metadata its instance sent,
and Verso stores a copy of its file, as [Remote media](#remote-media) explains.

The code is in [`app/media/`](../app/media/), with the file stores and image processing behind ports
in [`app/kernel/`](../app/kernel/) and their adapters in [`app/adapters/`](../app/adapters/).

## Uploading

```text
POST /api/v2/media
  │  stream to a temporary file, hashing it on the way (kernel/spool.ts)
  │  sniff the first bytes, and read the declared type
  │
  ├── any other file: store it as uploaded, ready at once ───────► 200
  │
  └── image, video or audio: store the original, queue a job ────► 202, "processing"
           │
           ├── image, in the media queue (media/processing.ts)
           │   vips: turn it upright, strip metadata, scale it down to [media] max_pixels,
           │         make a preview, a thumbhash and a blurhash
           │
           ├── video or audio, in the media-playable queue (media/playable_processing.ts)
           │   ffmpeg: strip metadata, convert if browsers can't play it, take a still
           │   vips:   make the still's preview, thumbhash and blurhash
           │
           ▼
           store the result and preview, remove the original
```

Files are stored under their SHA-256, so identical uploads share one file, and uploading an already
processed image again reuses the result.

Video and audio may be given a `thumbnail`, on upload or with `PUT /api/v1/media/:id` until a status
has them. It's processed in the request and only its preview is stored, which takes the place of the
one ffmpeg would give.

Any file type is accepted:

- An image is recognised by its bytes, in [`app/kernel/images.ts`](../app/kernel/images.ts): JPEG
  (including Ultra HDR), PNG, WebP, GIF, AVIF or HEIC.
- A file is treated as video or audio if its first bytes say so
  ([`app/kernel/playable.ts`](../app/kernel/playable.ts)) or the client declares a `video/*` or
  `audio/*` type.
- Anything else is stored as it is, and served as a download, so an uploaded page or script never
  runs.

The original of an image, video or audio file is never served, because it may contain metadata such
as where a photo was taken. It's only kept until processing finishes, and a file that can't be
processed is deleted. Avatars and headers are processed the same way, scaled to their own sizes.
Images and other files have separate size limits, in [`[media]`](admin/configuring.md#media).

## Attaching

`attach` in [`app/media/attachments.ts`](../app/media/attachments.ts) attaches uploads to a status,
in the transaction that creates it. Each upload must belong to the author, be processed, and not be
attached to another status. Edits keep the old version's media, so a status's history still shows
it.

## Processing with vips

Images are processed by running the [vips](https://www.libvips.org) command-line tools, built by
[`nix/vips.nix`](../nix/vips.nix), in
[`app/adapters/vips_images.ts`](../app/adapters/vips_images.ts). Versia Server used sharp, whose
native binaries needed workarounds under Nix. The CLI avoids native npm packages entirely, and it's
fast enough: turning a 48 MP photo upright and stripping its metadata takes about 0.4 s on a
desktop, and up to 1.4 s on CI runners.

vips runs with `VIPS_BLOCK_UNTRUSTED=1`, so it won't read formats such as SVG even if it was built
with them. Verso checks this at startup, and won't start with a vips older than 8.13, which can't
block them.

Each job runs vips a few times, for at most a minute each, so the media queue runs two jobs at a
time per worker, with a 15-minute lease. Stripping metadata re-encodes JPEGs, which loses a little
quality.

Verso's vips only has the libraries for the formats it accepts, plus colour profiles and EXIF
orientation. nixpkgs's vips also pulls in ImageMagick, Poppler and more. Even so, it adds about 90
MiB to the container image, over a third of that for HEIC and AVIF, which x265 and libaom encode.
The dev shell and the tests use the same vips.

In shell scripts, quote arguments such as `"in.jpg[autorotate]"`, or Nix's build shell drops them.

## Processing with ffmpeg

Video and audio are processed by running [ffmpeg](https://ffmpeg.org) and ffprobe, built by
[`nix/ffmpeg.nix`](../nix/ffmpeg.nix), in
[`app/adapters/ffmpeg_playable.ts`](../app/adapters/ffmpeg_playable.ts). The build only reads local
files, so an upload can't make it connect anywhere. Verso won't start without ffprobe and libx264.

Streams that browsers play are copied into a new file without their metadata. The rest is converted,
video to H.264 and audio to AAC. So is video over `[media] max_pixels`, H.264 from containers other
than MP4, QuickTime, Matroska, WebM and FLV, and a file whose copy fails. A video's preview is one
of its frames, and audio's is its cover art, if it has any. A silent video is a video, not a GIF.

A file that turns out to be neither video nor audio becomes an ordinary download. One that is broken
or too large, or that still fails on the third try, is deleted.

Copying and converting may each take half an hour, so the `media-playable` queue runs one job at a
time per worker, with a 90-minute lease. It's separate from the image queue, so images don't wait
for video.

## File stores

`ctx.files` is a `FileStore`, from [`app/kernel/files.ts`](../app/kernel/files.ts): `put`, `get`,
`read`, `has` and `delete` by key. `[media] storage` picks one:

| Store    | Config                               | Code                           |
| -------- | ------------------------------------ | ------------------------------ |
| a folder | `storage = { filesystem = "/path" }` | `adapters/filesystem_files.ts` |
| S3       | `[media.storage.s3]`                 | `adapters/s3_files.ts`         |

The S3 store works with any server that speaks S3, such as AWS, Garage, MinIO or R2. It signs
requests with AWS Signature Version 4 through `aws4fetch`, using path-style bucket URLs. With
`public_url`, such as a CDN in front of the bucket, `/media/<key>` redirects there. Otherwise Verso
serves the files itself.

`/media/<key>` answers [range requests](https://www.rfc-editor.org/rfc/rfc9110#section-14) for one
range, which players need to seek, and Safari needs to play a video at all. Only that part is read
from the store. The `ETag` is the quoted key, for `If-Range`.

Each store's `check` runs at startup, so Verso fails then if it can't write to the store, rather
than at the first upload. Files never change, since their key is their hash, so `/media/<key>` is
cached for a year.

## Remote media

When Verso receives remote media, a job in the `remote-media` queue fetches its file, in
[`app/media/remote_cache.ts`](../app/media/remote_cache.ts), unless `[media] cache_remote_media` is
off. Images are processed as uploads are. Video and audio are stored as fetched, up to 99 MiB. Other
files aren't fetched. A file that doesn't match the hash its instance gave isn't stored.

ffmpeg reads the size and length of cached video and audio, and takes a still for its preview, as
for uploads. A file it can't read is cached without a preview.

The job is grouped by the host the file is on, so one host is fetched from once at a time. It is
tried three times. Media that can't be fetched by then is marked processed with no file, and isn't
tried again until its URL or hash changes.

`url`, `media_type` and `remote_sha256` keep what the remote instance said. `sha256`, `cached_type`
and the preview columns describe the stored file, and so do `width`, `height` and `duration` where
the file gives them. Once stored, the file is served as `cached_type` and rendered at Verso's URL.
Custom emojis are still sent to other instances at their own instance's URL.

Until then, an attachment that will be cached is rendered at the media proxy, `/media/proxy/:id` and
`/media/proxy/:id/small` for the preview, in [`app/media/proxy.ts`](../app/media/proxy.ts). The
proxy fetches and stores the file on the spot, then redirects to it. Audio has no preview URL until
cached, and `/small` answers 404 for video or audio with no preview. The proxy also answers 404,
fetching nothing, for media that isn't attached to a status the viewer may see, that failed to
cache, or whose instance or host is blocked. If fetching fails, it answers 404 and leaves the media
for the job. Its requests are counted in their own rate limit bucket. Other remote media, and media
that failed to cache, is rendered at the remote instance's URL.

## Cleaning up

A job in the `media-cleanup` queue runs every hour, in
[`app/media/cleanup.ts`](../app/media/cleanup.ts). After `[media] unattached_hours`, 24 by default,
it deletes uploads and remote media nothing uses. For an upload, the hours start again when its
status is deleted or an edit removes it, so it can be attached to a redraft. A file is deleted once
no media uses it. Files that remote media stops using, when it is deleted or its file changes, are
deleted by a job in the `media-files` queue, after the transaction that stopped using them.

A job in the `remote-media-prune` queue runs every day, in
[`app/media/pruning.ts`](../app/media/pruning.ts). It removes the files of remote attachments cached
more than `[media] remote_media_days` ago, 30 by default, and marks them not cached, keeping what is
known of them. The media proxy fetches them again if anyone asks for them. Avatars, headers and
custom emojis stay cached until nothing uses them.

Deleting a file could race with something starting to use it, so both sides lock the file's key:
`deleteFileIfUnused` while it checks and deletes, and `keepUsed` in the transaction that starts
using the file.
