/**
 * One account's synced settings: a local cache, saved to the server with ETag and If-Match.
 * @module
 */
import { z } from "zod";
import { ApiError, type Client } from "../../api/mod.ts";
import { wait } from "../../timers.ts";
import type { KeyValueStore } from "../context.ts";
import {
    preferenceDefinitions,
    type PreferenceKey,
    preferenceKeys,
    type PreferenceValues,
    valuesOfBlob,
    withValues,
} from "./mod.ts";
import { stored } from "../stored.ts";

/** How the settings stand with the server. */
export type SyncStatus = "saved" | "saving" | "offline" | "error";

type Cache = {
    readonly data: Record<string, unknown>;
    /** The server's ETag for `data` as last fetched or saved, `null` if never fetched. */
    readonly etag: string | null;
    /** The keys set here that the server hasn't got yet. */
    readonly unsaved: PreferenceKey[];
};

const emptyCache: Cache = { data: {}, etag: null, unsaved: [] };

const parseCache = (raw: unknown): Cache => {
    if (typeof raw !== "object" || raw === null) return emptyCache;

    const { data, etag, unsaved } = raw as Record<string, unknown>;

    return {
        data: typeof data === "object" && data !== null && !Array.isArray(data)
            ? data as Record<string, unknown>
            : {},
        etag: typeof etag === "string" ? etag : null,
        unsaved: Array.isArray(unsaved)
            ? preferenceKeys.filter((key) => unsaved.includes(key))
            : [],
    };
};

/** How many times in a row a save may meet a newer version on the server. */
const maxConflicts = 3;

/** The most JSON bytes the server takes for the blob. */
const maxBlobBytes = 256 * 1024;

/** The settings of one account: kept in the device store, and saved to the server after a pause. */
export class PreferenceSync {
    readonly #accounts: Pick<Client["accounts"], "webPreferences" | "saveWebPreferences">;
    readonly #record;
    readonly #sleep: (ms: number) => Promise<void>;
    readonly #debounceMs: number;
    readonly #listeners = new Set<() => void>();
    readonly #unlisten: () => void;
    /** How often each key was set here, so a save knows which keys changed while it ran. */
    readonly #revisions = new Map<PreferenceKey, number>();
    /** The cache when the store can't hold it. */
    #memory: Cache | undefined;
    /** The values of the blob last read, so they are parsed once per change. */
    #parsed:
        | { readonly data: Record<string, unknown>; readonly values: Partial<PreferenceValues> }
        | undefined;
    #timer = false;
    /** Changes when a scheduled save is dropped or done early, so its timer does nothing. */
    #timerId = 0;
    /** How many saves have succeeded, so a GET that began before one can be dropped. */
    #saves = 0;
    #running: Promise<boolean> | undefined;
    #failure: "offline" | "error" | undefined;
    #stopped = false;

    constructor(options: {
        readonly accounts: Pick<Client["accounts"], "webPreferences" | "saveWebPreferences">;
        /** The device store, where the cache is kept under `verso.preferences.<accountId>`. */
        readonly store: KeyValueStore;
        readonly accountId: string;
        /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
        readonly sleep?: (ms: number) => Promise<void>;
        /** How long a change waits for more before it is saved. */
        readonly debounceMs?: number;
        /** Where other tabs' `storage` events arrive, the window by default. */
        readonly events?: EventTarget;
    }) {
        this.#accounts = options.accounts;
        this.#record = stored(
            options.store,
            `verso.preferences.${options.accountId}`,
            z.unknown().transform(parseCache),
            emptyCache,
            { events: options.events },
        );
        this.#sleep = options.sleep ?? wait;
        this.#debounceMs = options.debounceMs ?? 1000;
        this.#unlisten = this.#record.listen(() => this.#emit());
    }

    /** The synced settings in the cache, before any fetch too. The same object until they change. */
    values(): Partial<PreferenceValues> {
        const { data } = this.#read();
        if (this.#parsed?.data !== data) this.#parsed = { data, values: valuesOfBlob(data) };

        return this.#parsed.values;
    }

    /** Whether the settings are saved, being saved, or couldn't be. */
    get status(): SyncStatus {
        if (this.#timer || this.#running !== undefined) return "saving";
        if (this.#failure !== undefined) return this.#failure;
        if (this.#stopped) return "saved";

        return this.#read().unsaved.length === 0 ? "saved" : "saving";
    }

    /** Calls `onChange` when the values or the status may have changed. Returns a stop. */
    listen(onChange: () => void): () => void {
        const listener = () => onChange();
        this.#listeners.add(listener);

        return () => void this.#listeners.delete(listener);
    }

    /** Changes a setting and saves it after a pause. Throws if `value` isn't valid for `key` or the settings get too large. */
    set<K extends PreferenceKey>(key: K, value: PreferenceValues[K]): void {
        const parsed = preferenceDefinitions[key].schema.parse(value);
        const cache = this.#read();
        const next: Cache = {
            ...cache,
            data: withValues(cache.data, { [key]: parsed }),
            unsaved: cache.unsaved.includes(key) ? cache.unsaved : [...cache.unsaved, key],
        };

        if (new TextEncoder().encode(JSON.stringify(next.data)).length > maxBlobBytes) {
            throw new RangeError("The settings are too large to save.");
        }

        this.#revisions.set(key, (this.#revisions.get(key) ?? 0) + 1);
        this.#write(next);
        this.#schedule();
    }

    /** Fetches the server's settings and puts the unsaved ones back over them. */
    async refresh(): Promise<void> {
        await this.#running;
        if (!await this.#fetch()) return;

        if (this.#read().unsaved.length > 0) this.#schedule();
    }

    /** Saves what is unsaved now, after the save that is running. */
    async flush(): Promise<void> {
        this.#cancelTimer();
        await this.#running;
        if (this.#read().unsaved.length === 0) return;

        await this.#run();
    }

    /** Tries again to save what is unsaved, after a failure. */
    retry(): Promise<void> {
        return this.flush();
    }

    /** Stops listening and drops a save that hasn't started. The unsaved keys stay cached. */
    stop(): void {
        this.#stopped = true;
        this.#cancelTimer();
        this.#unlisten();
        this.#listeners.clear();
    }

    #read(): Cache {
        if (this.#memory !== undefined) return this.#memory;

        try {
            return this.#record.get();
        } catch {
            return emptyCache;
        }
    }

    #write(cache: Cache): void {
        try {
            this.#record.set(cache);
            this.#memory = undefined;
        } catch {
            this.#memory = cache;
            this.#emit();
        }
    }

    #emit(): void {
        for (const listener of [...this.#listeners]) listener();
    }

    #cancelTimer(): void {
        this.#timerId++;
        this.#timer = false;
    }

    #schedule(): void {
        if (this.#stopped || this.#timer || this.#running !== undefined) return;

        const id = ++this.#timerId;

        this.#timer = true;
        this.#emit();
        void this.#sleep(this.#debounceMs).then(() => {
            if (id !== this.#timerId) return;

            this.#timer = false;
            if (this.#running !== undefined) return this.#emit();

            return this.#run();
        });
    }

    async #run(): Promise<void> {
        if (this.#running !== undefined) {
            await this.#running;

            return;
        }

        const running = this.#save();
        this.#running = running;
        this.#emit();

        const again = await running.finally(() => {
            this.#running = undefined;
        });
        this.#emit();
        if (again) this.#schedule();
    }

    /** GETs the settings into the cache. Whether it worked. */
    async #fetch(): Promise<boolean> {
        const saves = this.#saves;

        try {
            const { data, etag } = await this.#accounts.webPreferences();
            // A save finished meanwhile, so this response is older than the cache.
            if (saves !== this.#saves) return true;

            const local = this.#read();
            const mine = valuesOfBlob(local.data);
            const changes: Partial<PreferenceValues> = {};

            for (const key of local.unsaved) {
                if (mine[key] !== undefined) Object.assign(changes, { [key]: mine[key] });
            }
            // An empty If-Match names no version, so every save would be refused.
            this.#write({
                data: withValues(data, changes),
                etag: etag || null,
                unsaved: local.unsaved,
            });
            this.#failure = undefined;
            this.#emit();

            return true;
        } catch (error) {
            this.#fail(error);

            return false;
        }
    }

    #fail(error: unknown): void {
        this.#failure = error instanceof TypeError ? "offline" : "error";
        this.#emit();
    }

    /** PUTs the cache, refetching on a conflict. Whether keys are still unsaved after a success. */
    async #save(): Promise<boolean> {
        let conflicts = 0;

        for (;;) {
            const cache = this.#read();
            if (cache.unsaved.length === 0) return false;

            const sent = new Map(cache.unsaved.map((key) => [key, this.#revisions.get(key)]));

            try {
                const etag = await this.#accounts.saveWebPreferences(cache.data, {
                    ifMatch: cache.etag ?? undefined,
                });
                const now = this.#read();
                const unsaved = now.unsaved.filter((key) =>
                    sent.get(key) !== this.#revisions.get(key)
                );

                this.#write({ ...now, etag: etag || null, unsaved });
                this.#saves++;
                this.#failure = undefined;

                return unsaved.length > 0;
            } catch (error) {
                if (!(error instanceof ApiError && error.status === 412)) {
                    this.#fail(error);

                    return false;
                }
            }

            conflicts++;
            if (conflicts >= maxConflicts) {
                this.#failure = "error";

                return false;
            }
            if (!await this.#fetch()) return false;
        }
    }
}
