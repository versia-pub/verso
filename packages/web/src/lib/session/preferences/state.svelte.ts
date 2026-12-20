/**
 * The web app's settings as the UI reads them: this device's and the signed-in account's, merged.
 * @module
 */
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { type Client, createClient } from "../../api/mod.ts";
import type { KeyValueStore } from "../context.ts";
import { deviceStore } from "../stored.ts";
import {
    type DeviceRecord,
    deviceRecord,
    preferenceDefinitions,
    type PreferenceKey,
    preferenceKeys,
    type PreferenceValues,
    resolve,
    type Scope,
    scopeOf,
} from "./mod.ts";
import { PreferenceSync, type SyncStatus } from "./sync.ts";

type Accounts = Pick<Client["accounts"], "webPreferences" | "saveWebPreferences">;

/** The part of `document` that tells when the page comes back into view. */
type Visibility = {
    readonly visibilityState: DocumentVisibilityState;
    addEventListener(type: "visibilitychange", listener: () => void): void;
    removeEventListener(type: "visibilitychange", listener: () => void): void;
};

/** What `Preferences` works with. */
export type PreferencesOptions = {
    /** Who is signed in. Only the stored current account is read, so cached values apply at boot. */
    readonly session: {
        readonly current: { readonly id: string; readonly token: string } | undefined;
    };
    /** The device store. Defaults to `localStorage`. */
    readonly store?: KeyValueStore;
    /** The API of an account's settings, for its token. Defaults to the instance the page is on. */
    readonly accountsFor?: (token: string) => Accounts;
    /** Waits `ms` milliseconds, so tests don't. */
    readonly sleep?: (ms: number) => Promise<void>;
    /** Where `storage` and `online` events arrive, the window by default. */
    readonly events?: EventTarget;
    /** Where `visibilitychange` arrives, the document by default. */
    readonly visibility?: Visibility;
};

const emptyDevice: DeviceRecord = { scopes: {}, values: {} };

/** Whether two setting values differ, comparing objects and arrays by their JSON text. */
export const differ = (a: unknown, b: unknown): boolean =>
    typeof a === "object" && a !== null
        ? JSON.stringify(a) !== JSON.stringify(b)
        : !Object.is(a, b);

/**
 * The settings of this device and, when someone is signed in, of their account. Create it while a
 * component initialises: it keeps effects that follow the stored current account and the changes
 * to the settings. A reader of one setting only runs again when that setting changes.
 */
export class Preferences {
    readonly #store: KeyValueStore;
    readonly #device;
    /** The value of each setting for the viewer, so a reader tracks only the keys it reads. */
    readonly #values = new SvelteMap<PreferenceKey, unknown>();
    readonly #scopes = new SvelteMap<PreferenceKey, Scope>();
    #status = $state<SyncStatus>("saved");
    #sync: PreferenceSync | undefined;

    readonly #id;
    readonly #token;

    constructor(options: PreferencesOptions) {
        this.#id = $derived(options.session.current?.id);
        this.#token = $derived(options.session.current?.token);
        this.#store = options.store ?? deviceStore();
        this.#device = deviceRecord(this.#store, { events: options.events });
        this.#refresh();

        $effect(() => {
            const unlisten = this.#device.listen(() => this.#refresh());
            // The device may have changed before this effect ran.
            this.#refresh();

            return unlisten;
        });

        $effect(() => {
            const id = this.#id;
            const token = this.#token;
            if (id === undefined || token === undefined) return;

            // Starting reads reactive state, which mustn't restart what it started.
            return untrack(() => this.#start(id, token, options));
        });
    }

    /** The value of `key` for the viewer, which is the default if nothing sets it. */
    get<K extends PreferenceKey>(key: K): PreferenceValues[K] {
        return this.#values.get(key) as PreferenceValues[K];
    }

    /** Where `key` is kept: on every device of the account, or on this one. */
    scope(key: PreferenceKey): Scope {
        return this.#scopes.get(key) ?? preferenceDefinitions[key].scope;
    }

    /**
     * Changes `key` where its scope keeps it. Throws if `value` isn't valid for `key`, or if the
     * device can't store it.
     */
    set<K extends PreferenceKey>(key: K, value: PreferenceValues[K]): void {
        const parsed = preferenceDefinitions[key].schema.parse(value) as PreferenceValues[K];

        if (this.#sync === undefined || scopeOf(key, this.#readDevice()) === "device") {
            this.#writeDevice((device) => ({
                ...device,
                values: { ...device.values, [key]: parsed },
            }));

            return;
        }

        this.#sync.set(key, parsed);
    }

    /**
     * Moves `key` to `scope`, taking its current value along. Throws if the device can't store it,
     * or when moving to every device with nobody signed in.
     */
    setScope(key: PreferenceKey, scope: Scope): void {
        if (scopeOf(key, this.#readDevice()) === scope) return;

        const value = this.get(key);
        const sync = this.#sync;

        if (scope === "all") {
            if (sync === undefined) throw new Error("Sign in to keep settings on every device.");

            sync.set(key, value);
        }
        this.#writeDevice((device) => ({
            scopes: { ...device.scopes, [key]: scope },
            values: scope === "device" ? { ...device.values, [key]: value } : device.values,
        }));
    }

    /** Whether the account's settings are saved, being saved, or couldn't be. */
    get status(): SyncStatus {
        return this.#status;
    }

    /**
     * Fetches and saves the account's settings now, after a failure. Settles once that is done,
     * whether or not it worked. Does nothing signed out.
     */
    async retry(): Promise<void> {
        if (this.#sync !== undefined) await catchUp(this.#sync);
    }

    // A blocked store reads as an empty record.
    #readDevice(): DeviceRecord {
        try {
            return this.#device.get();
        } catch {
            return emptyDevice;
        }
    }

    #writeDevice(change: (device: DeviceRecord) => DeviceRecord): void {
        this.#device.set(change(this.#readDevice()));
    }

    /** Resolves every setting again and writes the ones whose value changed. */
    #refresh(): void {
        untrack(() => {
            const device = this.#readDevice();
            const synced = this.#sync?.values() ?? {};
            const signedIn = this.#sync !== undefined;

            for (const key of preferenceKeys) {
                const scope = scopeOf(key, device);
                const value = resolve(key, { scope, device: device.values, synced, signedIn });

                if (!this.#values.has(key) || differ(this.#values.get(key), value)) {
                    this.#values.set(key, value);
                }
                if (this.#scopes.get(key) !== scope) this.#scopes.set(key, scope);
            }

            this.#status = this.#sync?.status ?? "saved";
        });
    }

    /** Runs the account's sync until the returned function is called. */
    #start(id: string, token: string, options: PreferencesOptions): () => void {
        const sync = new PreferenceSync({
            accounts: (options.accountsFor ?? accountsOnThisInstance)(token),
            store: this.#store,
            accountId: id,
            sleep: options.sleep,
            events: options.events,
        });
        const unlisten = sync.listen(() => this.#refresh());
        const events = options.events ?? globalThis;
        const visibility: Visibility | undefined = options.visibility ?? globalThis.document;
        const onOnline = (): void => void catchUp(sync);
        const onVisible = (): void => {
            if (visibility?.visibilityState === "visible") void catchUp(sync);
        };

        events.addEventListener("online", onOnline);
        visibility?.addEventListener("visibilitychange", onVisible);
        this.#sync = sync;
        void sync.refresh();
        this.#refresh();

        return () => {
            events.removeEventListener("online", onOnline);
            visibility?.removeEventListener("visibilitychange", onVisible);
            unlisten();
            this.#sync = undefined;
            // The save may still be waiting on the network, so the sync stops once it is done.
            void sync.flush().finally(() => sync.stop());
            this.#refresh();
        };
    }
}

const catchUp = (sync: PreferenceSync): Promise<void> => sync.refresh().then(() => sync.retry());

const accountsOnThisInstance = (token: string): Accounts =>
    createClient(location.origin, { token }).accounts;
