import type { App } from "../../ui/app-context.ts";
import { visibleEntries } from "../../routes/nav.ts";
import { type SettingsSection, settingsSections } from "../../routes/settings.ts";

/** The sections of the settings the current viewer may see. */
export const sectionsFor = (
    { session, instance }: Pick<App, "session" | "instance">,
): SettingsSection[] =>
    visibleEntries<SettingsSection>(
        settingsSections,
        session.account,
        instance?.configuration.permissions.anonymous ?? [],
    );
