import type { Access, PayloadRequest } from "payload";

/**
 * A check that only needs the request. It is assignable both to collection `Access` and to
 * field-level `FieldAccess` (Payload 4 typed them apart).
 */
export type RequestAccess = (args: { req: PayloadRequest }) => boolean;

/** Payload 4's `AuthenticatedUser` has no index signature; the plugin reads its own fields. */
const userFields = (req: PayloadRequest): Record<string, unknown> | null =>
  (req?.user as unknown as Record<string, unknown> | null | undefined) ?? null;

export type AdminRolesConfig = {
  adminRoles?: string[];
};

export type AdminOrCurrentUserConfig = AdminRolesConfig & {
  idField?: string;
};

export type AdminOrCurrentUserUpdateConfig = AdminOrCurrentUserConfig & {
  allowedFields?: string[];
  userSlug: string;
};

export const isAdminWithRoles =
  (config: AdminRolesConfig = {}): RequestAccess =>
  ({ req }) => {
    const { adminRoles = ["admin"] } = config;
    if (!req?.user || !userFields(req)?.role || !hasAdminRoles(adminRoles)({ req }))
      return false;
    return true;
  };

export const isAdminOrCurrentUserWithRoles =
  (config: AdminOrCurrentUserConfig = {}): Access =>
  ({ req }) => {
    const { adminRoles = ["admin"], idField = "id" } = config;
    if (isAdminWithRoles({ adminRoles })({ req })) return true;
    if (!req?.user) return false;
    return {
      [idField]: {
        equals: req?.user?.id
      }
    };
  };

export const hasAdminRoles = (adminRoles: string[]) => {
  return ({ req }: { req: PayloadRequest }): boolean => {
    let userRoles: string[] = [];
    const role = userFields(req)?.role;
    if (Array.isArray(role)) {
      userRoles = role as string[];
    } else if (typeof role === "string") {
      if (role.includes(",")) {
        userRoles = role
          .split(",")
          .map((r: string) => r.trim())
          .filter(Boolean);
      } else if (role) {
        userRoles = [role];
      }
    }
    if (!userRoles) return false;
    return userRoles.some((role) => adminRoles.includes(role));
  };
};

export const isAdminOrCurrentUserUpdateWithAllowedFields = (
  config: AdminOrCurrentUserUpdateConfig
): Access => {
  return async ({ req, id, data }) => {
    const {
      adminRoles = ["admin"],
      allowedFields = [],
      userSlug,
      idField = "id"
    } = config;
    const user = userFields(req);

    if (isAdminWithRoles({ adminRoles })({ req })) return true;

    if (!user) return false;

    if (user[idField] === id && data) {
      const dataKeys = Object.keys(data);
      let effectiveAllowedFields = allowedFields;

      const hasCurrentPassword = dataKeys.includes("currentPassword");
      const hasPassword = dataKeys.includes("password");

      if (hasPassword || hasCurrentPassword) {
        if (!(hasCurrentPassword && hasPassword)) return false;
        try {
          if (typeof user.email !== "string" || !user.email) return false;

          const result = await req.payload.login({
            collection: userSlug,
            data: {
              email: user.email,
              password: data.currentPassword
            },
            overrideAccess: true,
          });

          if (!result) return false;

          effectiveAllowedFields = [...allowedFields, "password", "currentPassword"];
        } catch (error) {
          return false;
        }
      }

      const hasDisallowedField = dataKeys.some(
        (key) => !effectiveAllowedFields.includes(key)
      );

      return !hasDisallowedField;
    }

    return false;
  };
};
