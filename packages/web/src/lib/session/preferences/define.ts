/**
 * How one setting is defined: its schema, default and scope.
 * @module
 */
import type { z } from "zod";

/** Whether a setting follows the user to every device or stays on this one. */
export type Scope = "all" | "device";

/** One setting: the values it accepts, its value before anyone changes it, and where it is kept. */
export type PreferenceDefinition<T> = {
    readonly schema: z.ZodType<T>;
    readonly default: T;
    /** Where the setting is kept until the user says otherwise. */
    readonly scope: Scope;
};

/** Defines a setting. Throws if its default isn't a value its schema accepts. */
export const definePreference = <T>(
    definition: PreferenceDefinition<T>,
): PreferenceDefinition<T> => {
    if (!definition.schema.safeParse(definition.default).success) {
        throw new TypeError("The default of a setting must be valid for its schema.");
    }

    return definition;
};
