import type { CollectionConfig, Config } from "payload";
import { describe, expect, it } from "vitest";
import { applyBetterAuthAdminConfig } from "../../plugin/lib/apply-ba-admin-config";
import type { BetterAuthSchemas, PayloadAuthOptions } from "../../plugin/types";

const collectionMap: Record<string, CollectionConfig> = {
  "admin-invitations": { slug: "admin-invitations", fields: [] }
};
const schemas = {
  verification: { modelName: "verifications" }
} as unknown as BetterAuthSchemas;

function apply(
  views: Record<string, unknown>,
  pluginOptions: PayloadAuthOptions = {}
) {
  const config = { admin: { components: { views } } } as unknown as Config;
  applyBetterAuthAdminConfig({
    config,
    pluginOptions,
    collectionMap,
    resolvedBetterAuthSchemas: schemas
  });
  return config.admin!.components!.views! as Record<string, any>;
}

describe("auth view overrides", () => {
  it("uses the plugin views when none are configured", () => {
    const views = apply({});
    expect(views.adminLogin.path).toBe("/login");
    expect(views.adminLogin.Component.path).toBe(
      "payload-auth/better-auth/plugin/rsc#AdminLogin"
    );
    expect(views.forgotPassword.Component.path).toBe(
      "payload-auth/better-auth/plugin/rsc#ForgotPassword"
    );
  });

  it("lets the vanilla login key replace the plugin login view", () => {
    const views = apply({
      login: { Component: "/components/Login#Login", path: "/elsewhere" }
    });
    expect(views.login).toBeUndefined();
    expect(views.adminLogin.path).toBe("/login");
    expect(views.adminLogin.Component.path).toBe("/components/Login#Login");
    expect(views.adminLogin.Component.serverProps).toMatchObject({
      adminInvitationsSlug: "admin-invitations",
      pluginOptions: expect.any(Object)
    });
  });

  it("lets the plugin keys replace their views and keeps the user's props", () => {
    const views = apply({
      adminSignup: {
        Component: {
          path: "/components/Signup#Signup",
          serverProps: { heading: "Join" },
          clientProps: { tone: "warm" }
        },
        meta: { title: "Sign up" }
      },
      reset: { Component: { path: "/components/Reset#Reset" } }
    });
    expect(views.reset).toBeUndefined();
    expect(views.adminSignup).toMatchObject({
      path: "/signup",
      meta: { title: "Sign up" },
      Component: {
        path: "/components/Signup#Signup",
        clientProps: { tone: "warm" },
        serverProps: {
          heading: "Join",
          adminInvitationsSlug: "admin-invitations"
        }
      }
    });
    expect(views.resetPassword.Component.path).toBe("/components/Reset#Reset");
  });

  it("prefers the plugin key over the vanilla alias", () => {
    const views = apply({
      forgot: { Component: "/components/A#A" },
      forgotPassword: { Component: "/components/B#B" }
    });
    expect(views.forgotPassword.Component.path).toBe("/components/B#B");
    expect(views.forgot).toBeUndefined();
  });

  it("falls back to the plugin view when the component is false", () => {
    const views = apply({ login: { Component: false } });
    expect(views.adminLogin.Component.path).toBe(
      "payload-auth/better-auth/plugin/rsc#AdminLogin"
    );
  });

  it("leaves other custom views alone", () => {
    const views = apply({
      dashboard: { Component: "/components/Dash#Dash" },
      twoFactorVerify: { Component: "/components/Other#Other", path: "/x" }
    });
    expect(views.dashboard.Component).toBe("/components/Dash#Dash");
    // No twoFactor plugin: the user's view of that name is theirs.
    expect(views.twoFactorVerify).toEqual({
      Component: "/components/Other#Other",
      path: "/x"
    });
  });

  it("replaces the two-factor view when the plugin is on", () => {
    const views = apply(
      { twoFactorVerify: { Component: "/components/TwoFa#TwoFa" } },
      { betterAuthOptions: { plugins: [{ id: "two-factor" } as any] } }
    );
    expect(views.twoFactorVerify.path).toBe("/two-factor-verify");
    expect(views.twoFactorVerify.Component).toMatchObject({
      path: "/components/TwoFa#TwoFa",
      serverProps: { verificationsSlug: "verifications" }
    });
  });
});
