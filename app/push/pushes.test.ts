import denoConfig from "../../deno.json" with { type: "json" };
import { assertEquals, assertMatch, assertRejects } from "@std/assert";
import { jwtVerify } from "@panva/jose";
import { createLocalAccount, createRole, giveRole } from "../accounts/testing.ts";
import { registerTestApp } from "../auth/testing.ts";
import { issueToken } from "../auth/tokens.ts";
import { follow } from "../graph/follows.ts";
import { mute } from "../graph/mutes.ts";
import { suspend } from "../moderation/suspensions.ts";
import { drain, PermanentFailure } from "../jobs/worker.ts";
import { notifyQueue } from "../notifications/notifications.ts";
import { editNote } from "../notes/notes.ts";
import { postNote } from "../notes/testing.ts";
import { fileReport } from "../reports/reports.ts";
import type { Context } from "../kernel/context.ts";
import { createTestContext } from "../testing/context.ts";
import { vapidKey } from "./keys.ts";
import { pushQueue } from "./pushes.ts";
import { findSubscriptionById, replaceSubscription } from "./subscription_queries.ts";
import { unsubscribedId } from "./unsubscribe.ts";
import type { PushAlert, PushPolicy } from "./tables.ts";

const queues = {
    [pushQueue.name]: { ...pushQueue, concurrency: 1 },
    [notifyQueue.name]: { ...notifyQueue, concurrency: 1 },
};

const base64url = (bytes: Uint8Array) =>
    bytes.toBase64({ alphabet: "base64url", omitPadding: true });

/** The subscription a push's `Unsubscribe-URL` removes, if it is one of this instance's. */
const unsubscribes = async (ctx: Context, request: Request) => {
    const [, token] = /^https:\/\/social\.example\/api\/web\/push_subscriptions\/(.+)$/
        .exec(request.headers.get("unsubscribe-url") ?? "") ?? [];

    return token === undefined ? undefined : await unsubscribedId(ctx, token);
};

const hkdf = async (
    salt: Uint8Array<ArrayBuffer>,
    ikm: Uint8Array<ArrayBuffer>,
    info: string,
    length: number,
) => {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const info_ = new TextEncoder().encode(info);

    return new Uint8Array(
        await crypto.subtle.deriveBits(
            { name: "HKDF", hash: "SHA-256", salt, info: info_ },
            key,
            length * 8,
        ),
    );
};

/**
 * A browser that subscribed: it decrypts what is pushed to it, as RFC 8291 has it, or in `aesgcm`
 * as its draft did, by the salt and key in the headers.
 */
const browser = async () => {
    const curve = { name: "ECDH", namedCurve: "P-256" };
    const pair = await crypto.subtle.generateKey(curve, true, ["deriveBits"]);
    const p256dh = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));

    const decryptLegacy = async (body: Uint8Array<ArrayBuffer>, headers: Headers) => {
        const fromBase64 = (text: string) => Uint8Array.fromBase64(text, { alphabet: "base64url" });
        const salt = fromBase64(/^salt=(\S+)$/.exec(headers.get("encryption") ?? "")?.[1] ?? "");
        const serverKey = fromBase64(
            /^dh=([^;]+);/.exec(headers.get("crypto-key") ?? "")?.[1] ?? "",
        );
        const sender = await crypto.subtle.importKey("raw", serverKey, curve, false, []);
        const shared = new Uint8Array(
            await crypto.subtle.deriveBits({ name: "ECDH", public: sender }, pair.privateKey, 256),
        );

        const ikm = await hkdf(auth, shared, "Content-Encoding: auth\0", 32);
        const context = `P-256\0\0A${String.fromCharCode(...p256dh)}\0A${
            String.fromCharCode(...serverKey)
        }`;
        const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
        const derive = async (info: string, length: number) => {
            const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
            const bits = await crypto.subtle.deriveBits(
                { name: "HKDF", hash: "SHA-256", salt, info: latin1(info + context) },
                key,
                length * 8,
            );

            return new Uint8Array(bits);
        };
        const cek = await derive("Content-Encoding: aesgcm\0", 16);
        const nonce = await derive("Content-Encoding: nonce\0", 12);

        const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
        const record = new Uint8Array(
            await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, body),
        );
        // No padding.
        assertEquals(record.slice(0, 2), new Uint8Array(2));

        return JSON.parse(new TextDecoder().decode(record.slice(2)));
    };

    const decrypt = async (body: Uint8Array<ArrayBuffer>, headers: Headers) => {
        if (headers.get("content-encoding") === "aesgcm") return await decryptLegacy(body, headers);

        const salt = body.slice(0, 16);
        const serverKey = body.slice(21, 86);
        const sender = await crypto.subtle.importKey("raw", serverKey, curve, false, []);
        const shared = new Uint8Array(
            await crypto.subtle.deriveBits({ name: "ECDH", public: sender }, pair.privateKey, 256),
        );

        const info = new Uint8Array([
            ...new TextEncoder().encode("WebPush: info\0"),
            ...p256dh,
            ...serverKey,
        ]);
        const key = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
        const ikm = new Uint8Array(
            await crypto.subtle.deriveBits(
                { name: "HKDF", hash: "SHA-256", salt: auth, info },
                key,
                256,
            ),
        );
        const cek = await hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16);
        const nonce = await hkdf(salt, ikm, "Content-Encoding: nonce\0", 12);

        const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
        const record = new Uint8Array(
            await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, body.slice(86)),
        );
        // The last record, with no padding.
        assertEquals(record.at(-1), 2);

        return JSON.parse(new TextDecoder().decode(record.slice(0, -1)));
    };

    return { p256dh: base64url(p256dh), auth: base64url(auth), decrypt };
};

const open = async () => {
    const test = await createTestContext();
    for (const id of ["alice", "bob", "carol"]) await createLocalAccount(test.ctx, id);
    const { app } = await registerTestApp(test.ctx);

    /** What the push service was sent, as each push's path and decrypted payload. */
    const pushed: [string, Record<string, unknown>][] = [];
    const browsers = new Map<string, Awaited<ReturnType<typeof browser>>>();
    let answer: number | Error = 201;
    test.transport.servers.set("push.example", async (request) => {
        const path = new URL(request.url).pathname;
        const body = new Uint8Array(await request.arrayBuffer());
        pushed.push([path, await browsers.get(path)?.decrypt(body, request.headers)]);
        if (answer instanceof Error) throw answer;

        return new Response(null, { status: answer });
    });
    /** Has the push service answer with `status`, or fail with `error`, as `fetch` would. */
    const answering = (answered: number | Error) => answer = answered;

    /** Subscribes `accountId` at `/<name>` to `alerts`, with `policy`, returning its id. */
    const subscribe = async (
        accountId: string,
        name: string,
        alerts: PushAlert[] = ["mention", "follow", "favourite"],
        policy: PushPolicy = "all",
        standard = true,
    ) => {
        const subscriber = await browser();
        browsers.set(`/${name}`, subscriber);
        const issued = await issueToken(test.ctx, app, accountId, ["push"]);
        const id = test.ctx.ids();
        await replaceSubscription(test.ctx, {
            id,
            token_id: issued.id,
            account_id: accountId,
            access_token: issued.token,
            endpoint: `https://push.example/${name}`,
            p256dh: subscriber.p256dh,
            auth: subscriber.auth,
            alerts,
            policy,
            standard,
            created_at: test.clock.now(),
        });

        return { id, token: issued.token };
    };

    const post = async (
        accountId: string,
        text: string,
        spoilerText = "",
        quotedStatusId?: string,
    ) => {
        const note = await postNote(test.ctx, accountId, {
            text,
            format: "text/plain",
            spoilerText,
            quotedStatusId,
        });
        if (note === undefined) throw new Error("Not posted");

        return note.id;
    };

    return { ...test, pushed, answering, subscribe, post, drain: () => drain(test.ctx, queues) };
};

Deno.test("a notification is pushed encrypted and signed, with what Mastodon pushes", async () => {
    await using test = await open();
    const { id: subscriptionId, token } = await test.subscribe("alice", "a");

    await test.post("bob", "Hi @alice, how are you?");
    assertEquals(await test.drain(), 1);

    const [[path, payload]] = test.pushed;
    assertEquals(path, "/a");
    assertEquals(payload, {
        access_token: token,
        preferred_locale: "en",
        notification_id: payload.notification_id,
        notification_type: "mention",
        icon: payload.icon,
        title: "You were mentioned by bob",
        body: "Hi @alice, how are you?",
    });
    assertEquals(typeof payload.icon, "string");

    const [request] = test.transport.sent;
    assertEquals(
        [...["content-encoding", "content-type", "ttl", "urgency", "user-agent"].map((name) =>
            request.headers.get(name)
        )],
        [
            "aes128gcm",
            "application/octet-stream",
            "172800",
            "normal",
            `Verso/${denoConfig.version} (+https://social.example)`,
        ],
    );
    assertEquals(await unsubscribes(test.ctx, request), subscriptionId);
    assertEquals([request.headers.get("encryption"), request.headers.get("crypto-key")], [
        null,
        null,
    ]);
    const [, jwt] = /^vapid t=(\S+), k=/.exec(request.headers.get("authorization") ?? "") ?? [];
    const key = await crypto.subtle.importKey(
        "raw",
        (await vapidKey(test.ctx)).publicKey,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
    );
    const { payload: claims } = await jwtVerify(jwt, key, { currentDate: test.clock.now() });
    assertEquals([claims.aud, claims.sub], ["https://push.example", "https://social.example"]);

    test.clock.advance(172_799_000);
    assertEquals(await unsubscribes(test.ctx, request), subscriptionId);
    test.clock.advance(1_000);
    assertEquals(await unsubscribes(test.ctx, request), undefined);
});

Deno.test("a subscription that isn't standard is pushed to as Mastodon's older pushes were", async () => {
    await using test = await open();
    const { id, token } = await test.subscribe("alice", "a", undefined, undefined, false);

    await test.post("bob", "Hi @alice");
    assertEquals(await test.drain(), 1);

    const [[, payload]] = test.pushed;
    assertEquals([payload.access_token, payload.body], [token, "Hi @alice"]);

    const [request] = test.transport.sent;
    const vapid = await vapidKey(test.ctx);
    assertEquals(request.headers.get("content-encoding"), "aesgcm");
    assertEquals(await unsubscribes(test.ctx, request), id);
    assertMatch(request.headers.get("encryption") ?? "", /^salt=[A-Za-z0-9_-]{22}$/);
    assertMatch(
        request.headers.get("crypto-key") ?? "",
        new RegExp(
            `^dh=B[A-Za-z0-9_-]{86};p256ecdsa=${
                vapid.publicKey.toBase64({ alphabet: "base64url", omitPadding: true })
            }$`,
        ),
    );
    const [, jwt] = /^WebPush (\S+)$/.exec(request.headers.get("authorization") ?? "") ?? [];
    const key = await crypto.subtle.importKey(
        "raw",
        vapid.publicKey,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
    );
    const { payload: claims } = await jwtVerify(jwt, key, { currentDate: test.clock.now() });
    assertEquals([claims.aud, claims.sub], ["https://push.example", "https://social.example"]);
});

Deno.test("pushes go through the transport for web servers, not the one for instances", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");
    await test.post("bob", "Hi @alice");

    const instances = () => Promise.reject(new TypeError("not for instances"));
    assertEquals(await drain({ ...test.ctx, transport: instances }, queues), 1);
    assertEquals(test.pushed.length, 1);
});

Deno.test("a push's body is the content warning, or the status cut to 140 characters", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");

    await test.post("bob", "@alice Spoilers ahead", "The <b>ending</b>");
    await test.post("bob", `@alice ${"x".repeat(200)}`);
    await follow(test.ctx, "carol", "alice");
    await test.drain();

    assertEquals(test.pushed.map(([, payload]) => [payload.title, payload.body]), [
        ["You were mentioned by bob", "The <b>ending</b>"],
        ["You were mentioned by bob", `@alice ${"x".repeat(130)}...`],
        // Carol's profile says nothing.
        ["carol followed you", ""],
    ]);
});

Deno.test("quotes and edits of quoted statuses are pushed with Mastodon's titles", async () => {
    await using test = await open();
    await test.subscribe("alice", "a", ["quote", "quoted_update"]);
    await test.subscribe("bob", "b", ["quote", "quoted_update"]);

    const note = await test.post("alice", "Hi");
    await test.post("bob", "Look", "", note);
    await test.drain();
    await editNote(test.ctx, "alice", note, { text: "Hi again" });
    await test.drain();

    assertEquals(
        test.pushed.map(([path, payload]) => [path, payload.notification_type, payload.title]),
        [
            ["/a", "quote", "bob quoted your post"],
            ["/b", "quoted_update", "alice edited a post you have quoted"],
        ],
    );
    assertEquals(test.pushed[0][1].body, "Look");
});

Deno.test("a report is pushed to the moderators who ask for it, titled by who filed it", async () => {
    await using test = await open();
    await createRole(test.ctx, "Moderator", ["reports"]);
    await giveRole(test.ctx, "alice", "Moderator");
    await test.subscribe("alice", "a", ["admin.report"]);
    await test.subscribe("bob", "b", ["admin.report"]);

    await fileReport(test.ctx, "bob", {
        targetId: "carol",
        noteIds: [],
        comment: "Rude",
        ruleIds: [],
        forward: false,
    }, new Set());
    await test.drain();

    assertEquals(
        test.pushed.map(([path, payload]) => [path, payload.notification_type, payload.title]),
        [["/a", "admin.report", "bob submitted a report"]],
    );
});

Deno.test("only subscriptions that ask for a notification's type, from whom it is from, get it", async () => {
    await using test = await open();
    await follow(test.ctx, "alice", "bob");
    await follow(test.ctx, "carol", "alice");
    await test.subscribe("alice", "all");
    await test.subscribe("alice", "follows", ["mention"]);
    await test.subscribe("alice", "none", ["mention"], "none");
    await test.subscribe("alice", "followed", ["mention"], "followed");
    await test.subscribe("alice", "follower", ["mention"], "follower");
    await test.subscribe("alice", "favourites", ["favourite"]);
    await test.subscribe("bob", "bob");

    await test.post("bob", "Hi @alice");
    await test.post("carol", "Hi @alice");
    await follow(test.ctx, "bob", "alice");
    // Only those that ask for one are queued.
    assertEquals(await test.drain(), 7);

    const told = test.pushed.map(([path, payload]) => `${path} ${payload.title}`).toSorted();
    assertEquals(told, [
        "/all You were mentioned by bob",
        "/all You were mentioned by carol",
        "/all bob followed you",
        "/followed You were mentioned by bob",
        "/follower You were mentioned by carol",
        "/follows You were mentioned by bob",
        "/follows You were mentioned by carol",
    ]);
});

Deno.test("nothing is pushed if the user isn't shown the notification, or unsubscribed", async () => {
    await using test = await open();
    await test.subscribe("alice", "kept");
    const { id } = await test.subscribe("alice", "removed");

    // Muted after being notified, and unsubscribed after it was queued.
    await test.post("bob", "Hi @alice");
    await mute(test.ctx, "alice", "bob", { notifications: true, duration: 0 });
    await test.ctx.db.deleteFrom("push_subscriptions").where("id", "=", id).execute();

    assertEquals(await test.drain(), 2);
    assertEquals(test.pushed, []);
    // Done with, rather than given up on.
    assertEquals(
        await test.ctx.db.selectFrom("jobs").select("id").where("queue", "=", "push").execute(),
        [],
    );
});

Deno.test("nothing is pushed to a suspended user, whose subscriptions are kept", async () => {
    await using test = await open();
    const { id } = await test.subscribe("alice", "alice");

    // Pushed after the suspension, and not queued at all.
    await test.post("bob", "Hi @alice");
    await suspend(test.ctx, "alice");
    await test.post("bob", "Still there, @alice?");

    assertEquals(await test.drain(), 1);
    assertEquals(test.pushed, []);
    const kept = await test.ctx.db.selectFrom("push_subscriptions").select("id").execute();
    assertEquals(kept, [{ id }]);
});

Deno.test("a subscription its push service says is gone is deleted, and others are retried", async () => {
    await using test = await open();
    const gone = await test.subscribe("alice", "gone");
    const missing = await test.subscribe("bob", "missing");

    for (const status of [410, 404]) {
        test.answering(status);
        await test.post("carol", status === 410 ? "Hi @alice" : "Hi @bob");
        await test.drain();
    }

    assertEquals(await findSubscriptionById(test.ctx, gone.id), undefined);
    assertEquals(await findSubscriptionById(test.ctx, missing.id), undefined);

    await test.subscribe("alice", "a");
    test.answering(400);
    await test.post("carol", "Hi @alice");
    await test.drain();
    test.clock.advance(24 * 60 * 60 * 1000);
    await test.drain();
    // Refused, so not tried again.
    assertEquals(test.pushed.length, 3);

    for (const status of [503, 429, 201]) {
        test.answering(status);
        if (status === 503) await test.post("carol", "Hi again @alice");
        test.clock.advance(24 * 60 * 60 * 1000);
        await test.drain();
    }

    assertEquals(test.pushed.length, 6);

    // Pushed at last, so not again.
    test.clock.advance(24 * 60 * 60 * 1000);
    await test.drain();
    assertEquals(test.pushed.length, 6);
    const kept = await test.ctx.db.selectFrom("push_subscriptions").select("endpoint").execute();
    assertEquals(kept, [{ endpoint: "https://push.example/a" }]);
});

Deno.test("pushes are grouped by their push service, and one that takes too long isn't retried", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");

    await test.post("bob", "Hi @alice");
    const groups = await test.ctx.db.selectFrom("jobs").select("group_key")
        .where("queue", "=", "push").execute();
    assertEquals(groups, [{ group_key: "push.example" }]);

    test.answering(new DOMException("Took too long", "TimeoutError"));
    await test.drain();
    test.clock.advance(24 * 60 * 60 * 1000);
    await test.drain();
    assertEquals(test.pushed.length, 1);

    // Unlike one that can't be reached, or stops being waited for.
    for (
        const error of [new TypeError("Can't reach it"), new DOMException("Stopped", "AbortError")]
    ) {
        test.answering(error);
        await test.post("bob", "Hi again @alice");
        await test.drain();
        test.answering(201);
        test.clock.advance(24 * 60 * 60 * 1000);
        await test.drain();
    }

    assertEquals(test.pushed.length, 5);
});

Deno.test("the key pushes are signed with is read once in a while, not for every push", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");
    const key = await vapidKey(test.ctx);

    await test.post("bob", "Hi @alice");
    await test.drain();
    await test.ctx.db.deleteFrom("vapid_keys").execute();
    await test.post("bob", "Hi again @alice");
    await test.drain();

    const verified = await Promise.all(test.transport.sent.map(async (request) => {
        const [, jwt] = /^vapid t=(\S+), k=/.exec(request.headers.get("authorization") ?? "") ??
            [];
        const publicKey = await crypto.subtle.importKey(
            "raw",
            key.publicKey,
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["verify"],
        );
        return (await jwtVerify(jwt, publicKey, { currentDate: test.clock.now() })).payload.aud;
    }));
    assertEquals(verified, ["https://push.example", "https://push.example"]);
});

Deno.test("a push stops being waited for once its worker stops, to be retried", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");
    await test.post("bob", "Hi @alice");
    const job = await test.ctx.db.selectFrom("jobs").selectAll().where("queue", "=", "push")
        .executeTakeFirstOrThrow();

    // Answers only once the push is given up on.
    test.transport.servers.set("push.example", (request) =>
        new Promise((_, reject) => {
            if (request.signal.aborted) reject(request.signal.reason);
            request.signal.addEventListener("abort", () => reject(request.signal.reason));
        }));
    const stopping = new AbortController();
    const pushing = pushQueue.handler({ ...test.ctx, signal: stopping.signal }, job);
    stopping.abort(new DOMException("Stopping", "AbortError"));

    const error = await assertRejects(() => pushing, DOMException);
    assertEquals(error.name, "AbortError");
});

Deno.test("a push service has as long to answer as settings give it", async () => {
    await using test = await open();
    await test.subscribe("alice", "a");
    await test.post("bob", "Hi @alice");
    const job = await test.ctx.db.selectFrom("jobs").selectAll().where("queue", "=", "push")
        .executeTakeFirstOrThrow();

    // Answers only once the push is given up on.
    test.transport.servers.set("push.example", (request) =>
        new Promise((_, reject) => {
            request.signal.addEventListener("abort", () => reject(request.signal.reason));
        }));
    const settings = { ...test.ctx.settings, pushTimeoutMs: 10 };
    const started = performance.now();

    await assertRejects(
        () => pushQueue.handler({ ...test.ctx, settings }, job),
        PermanentFailure,
        "took over 10 ms",
    );
    // Well under the default of 10 seconds.
    assertEquals(performance.now() - started < 1000, true);
});
