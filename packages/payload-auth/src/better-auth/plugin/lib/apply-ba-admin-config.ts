import type {
  AdminViewConfig,
  CollectionConfig,
  Config,
  PayloadComponent
} from "payload";
import {
  adminRoutes,
  baModelKey,
  baseSlugs,
  supportedBAPluginIds
} from "../constants";
import { checkPluginExists } from "../helpers/check-plugin-exists";
import type { BetterAuthSchemas, PayloadAuthOptions } from "../types";
import { stripSecretsFromPluginOptions } from "./strip-secrets";

type AuthViewKey =
  | "adminLogin"
  | "adminSignup"
  | "forgotPassword"
  | "resetPassword"
  | "twoFactorVerify";

/**
 * Keys under `admin.components.views` that replace a plugin auth view.
 * The plugin key comes first; the others are the Payload view keys the same
 * screen has without the plugin, so a config written for vanilla Payload keeps
 * working once the plugin is added.
 */
export const authViewOverrideKeys: Record<AuthViewKey, readonly string[]> = {
  adminLogin: ["adminLogin", "login"],
  adminSignup: ["adminSignup"],
  forgotPassword: ["forgotPassword", "forgot"],
  resetPassword: ["resetPassword", "reset"],
  twoFactorVerify: ["twoFactorVerify"]
};

/**
 * Builds a plugin auth view, letting a view the user configured replace the
 * plugin's component. The route stays the plugin's, since the plugin's
 * redirects point at it, and the plugin's server props are passed to the
 * user's component alongside its own.
 */
function resolveAuthView({
  key,
  userViews,
  path,
  Component
}: {
  key: AuthViewKey;
  userViews: Record<string, AdminViewConfig | undefined>;
  path: `/${string}`;
  Component: { path: string; serverProps: Record<string, unknown> };
}): AdminViewConfig {
  const userView = authViewOverrideKeys[key]
    .map((viewKey) => userViews[viewKey])
    .find((view) => view?.Component);
  if (!userView) return { path, Component };

  const { Component: userComponent, path: _ignoredPath, ...rest } = userView;
  const component =
    typeof userComponent === "string"
      ? { path: userComponent }
      : (userComponent as Exclude<PayloadComponent, string | false>);

  return {
    ...rest,
    path,
    Component: {
      ...component,
      serverProps: { ...Component.serverProps, ...component.serverProps }
    }
  };
}

/**
 * Applies Better Auth admin UI overrides to the Payload config.
 * Replaces default Payload login/signup/password views with Better Auth equivalents,
 * unless `admin.components.views` already sets one (see `authViewOverrideKeys`).
 * Mutates the provided Payload config in-place.
 */
export function applyBetterAuthAdminConfig({
  config,
  pluginOptions,
  collectionMap,
  resolvedBetterAuthSchemas
}: {
  config: Config;
  pluginOptions: PayloadAuthOptions;
  collectionMap: Record<string, CollectionConfig>;
  resolvedBetterAuthSchemas: BetterAuthSchemas;
}): void {
  // serverProps get serialized into the admin client config and embedded in
  // the RSC payload of the HTML response, so anything passed here is public.
  // Strip secret and socialProviders[*].clientSecret before handing them off.
  const safePluginOptions = stripSecretsFromPluginOptions(pluginOptions);

  // The vanilla keys are consumed here. Left in place, Payload would match
  // `login` against `routes.login` (the plugin's /login-redirect) and render
  // the user's login view there instead of the redirect.
  const userViews: Record<string, AdminViewConfig | undefined> = {
    ...config.admin?.components?.views
  };
  const hasTwoFactor = checkPluginExists(
    pluginOptions.betterAuthOptions ?? {},
    supportedBAPluginIds.twoFactor
  );
  const remainingUserViews = { ...userViews };
  for (const [key, keys] of Object.entries(authViewOverrideKeys)) {
    if (key === "twoFactorVerify" && !hasTwoFactor) continue;
    for (const viewKey of keys) delete remainingUserViews[viewKey];
  }

  config.admin = {
    ...config.admin,
    components: {
      ...config.admin?.components,
      afterLogin: [
        {
          path: "payload-auth/better-auth/plugin/rsc#RSCRedirect",
          serverProps: {
            pluginOptions: safePluginOptions,
            redirectTo: `${config.routes?.admin === undefined ? "/admin" : config.routes.admin.replace(/\/+$/, "")}${adminRoutes.adminLogin}`
          }
        },
        ...(config.admin?.components?.afterLogin || [])
      ],
      logout: {
        Button: {
          path: "payload-auth/better-auth/plugin/client#LogoutButton"
        }
      },
      views: {
        ...remainingUserViews,
        adminLogin: resolveAuthView({
          key: "adminLogin",
          userViews,
          path: adminRoutes.adminLogin,
          Component: {
            path: "payload-auth/better-auth/plugin/rsc#AdminLogin",
            serverProps: {
              pluginOptions: safePluginOptions,
              adminInvitationsSlug:
                collectionMap[baseSlugs.adminInvitations].slug
            }
          }
        }),
        adminSignup: resolveAuthView({
          key: "adminSignup",
          userViews,
          path: adminRoutes.adminSignup,
          Component: {
            path: "payload-auth/better-auth/plugin/rsc#AdminSignup",
            serverProps: {
              pluginOptions: safePluginOptions,
              adminInvitationsSlug:
                collectionMap[baseSlugs.adminInvitations].slug
            }
          }
        }),
        forgotPassword: resolveAuthView({
          key: "forgotPassword",
          userViews,
          path: adminRoutes.forgotPassword,
          Component: {
            path: "payload-auth/better-auth/plugin/rsc#ForgotPassword",
            serverProps: {
              pluginOptions: safePluginOptions
            }
          }
        }),
        resetPassword: resolveAuthView({
          key: "resetPassword",
          userViews,
          path: adminRoutes.resetPassword,
          Component: {
            path: "payload-auth/better-auth/plugin/rsc#ResetPassword",
            serverProps: {
              pluginOptions: safePluginOptions
            }
          }
        }),
        ...(hasTwoFactor && {
          twoFactorVerify: resolveAuthView({
            key: "twoFactorVerify",
            userViews,
            path: adminRoutes.twoFactorVerify,
            Component: {
              path: "payload-auth/better-auth/plugin/rsc#TwoFactorVerify",
              serverProps: {
                pluginOptions: safePluginOptions,
                verificationsSlug:
                  resolvedBetterAuthSchemas[baModelKey.verification].modelName
              }
            }
          })
        })
      }
    },
    routes: {
      ...config.admin?.routes,
      login: adminRoutes.loginRedirect
    }
  };
}
