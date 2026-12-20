import type { App } from "../../ui/app-context.ts";
import { type SettingsSection, settingsSections, visibleSections } from "../../routes/settings.ts";

/** The sections of the settings the current viewer may see. */
export const sectionsFor = (
    { session, instance }: Pick<App, "session" | "instance">,
): SettingsSection[] =>
    visibleSections(
        settingsSections,
        session.account,
        instance?.configuration.permissions.anonymous ?? [],
    );
