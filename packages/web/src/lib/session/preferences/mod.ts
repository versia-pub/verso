/**
 * The web app's settings: which exist, their defaults and scopes, and how the synced blob and the
 * device record are read.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "../context.ts";
import { type Stored, stored } from "../stored.ts";
import { appearance } from "./appearance.ts";
import type { Scope } from "./define.ts";

export type { Scope } from "./define.ts";

/** The settings by section. A new section is added here and spread into `preferenceDefinitions`. */
export const sections = [appearance];

/** Every setting by key: its schema, default and scope. */
export const preferenceDefinitions = { ...appearance };

/** The name of a setting. */
export type PreferenceKey = keyof typeof preferenceDefinitions;

/** The value of every setting. */
export type PreferenceValues = {
    [K in PreferenceKey]: z.output<(typeof preferenceDefinitions)[K]["schema"]>;
};

/** The setting names. */
export const preferenceKeys = Object.keys(preferenceDefinitions) as PreferenceKey[];

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** The valid settings in `raw`. A bad value drops only its key, and unknown keys are ignored. */
export const parseValues = (raw: unknown): Partial<PreferenceValues> => {
    const values: Partial<PreferenceValues> = {};
    if (!isRecord(raw)) return values;

    for (const key of preferenceKeys) {
        if (!Object.hasOwn(raw, key)) continue;

        const parsed = preferenceDefinitions[key].schema.safeParse(raw[key]);
        if (parsed.success) Object.assign(values, { [key]: parsed.data });
    }

    return values;
};

/** The settings in a synced blob, `{ version, values }`, of any version. */
export const valuesOfBlob = (data: Record<string, unknown>): Partial<PreferenceValues> =>
    parseValues(data.values);

/**
 * A copy of the synced blob with `changes` written over its values. The other fields and the
 * values of unknown keys are kept, so an older tab never erases what a newer app saved.
 */
export const withValues = (
    data: Record<string, unknown>,
    changes: Partial<PreferenceValues>,
): Record<string, unknown> => ({
    ...data,
    version: typeof data.version === "number" ? data.version : 1,
    values: { ...(isRecord(data.values) ? data.values : {}), ...changes },
});

/** What this device keeps of the settings, for every account and for a signed-out visitor. */
export type DeviceRecord = {
    readonly scopes: Partial<Record<PreferenceKey, Scope>>;
    readonly values: Partial<PreferenceValues>;
};

const Scopes = z.enum(["all", "device"]);

const parseDeviceRecord = (raw: unknown): DeviceRecord => {
    const scopes: Partial<Record<PreferenceKey, Scope>> = {};
    const rawScopes = isRecord(raw) ? raw.scopes : undefined;

    if (isRecord(rawScopes)) {
        for (const key of preferenceKeys) {
            const parsed = Scopes.safeParse(rawScopes[key]);
            if (parsed.success) scopes[key] = parsed.data;
        }
    }

    return { scopes, values: parseValues(isRecord(raw) ? raw.values : undefined) };
};

const emptyDeviceRecord: DeviceRecord = { scopes: {}, values: {} };

/** The device record in `store`, read leniently. */
export const deviceRecord = (
    store: KeyValueStore,
    options: { readonly events?: EventTarget } = {},
): Stored<DeviceRecord> =>
    stored(
        store,
        "verso.preferences",
        z.unknown().transform(parseDeviceRecord),
        emptyDeviceRecord,
        options,
    );

/** The scope of `key`: the device record's, or the default. */
export const scopeOf = (key: PreferenceKey, device: DeviceRecord): Scope =>
    device.scopes[key] ?? preferenceDefinitions[key].scope;

/**
 * The value of `key`: this device's if the scope is `"device"` or nobody is signed in, the synced
 * one otherwise, and the default if that has none.
 */
export const resolve = <K extends PreferenceKey>(
    key: K,
    state: {
        readonly scope: Scope;
        readonly device: Partial<PreferenceValues>;
        readonly synced: Partial<PreferenceValues>;
        readonly signedIn: boolean;
    },
): PreferenceValues[K] => {
    const source = state.scope === "device" || !state.signedIn ? state.device : state.synced;

    return (source[key] ?? preferenceDefinitions[key].default) as PreferenceValues[K];
};
