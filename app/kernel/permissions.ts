import { type Permission, permissions } from "@versia/client-api";

/** The permissions in `granted`, each once, in the order `permissions` lists them. */
export const permissionNames = (granted: Iterable<Permission>): Permission[] => {
    const set = new Set(granted);

    return permissions.filter((permission) => set.has(permission));
};
