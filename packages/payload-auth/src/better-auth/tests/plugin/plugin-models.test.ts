import type { CollectionConfig, Config, Field } from "payload";
import { describe, expect, it } from "vitest";
import { betterAuthPlugin } from "../../plugin";
import { getDefaultBetterAuthSchema } from "../../plugin/helpers/get-better-auth-schema";
import { applySaveToJwtReturned } from "../../plugin/lib/sanitize-better-auth-options/utils/apply-save-to-jwt-returned";
import type { PayloadAuthOptions } from "../../plugin/types";

/**
 * A plugin this package has no dedicated support for, shaped like
 * @better-auth/oauth-provider: one model references a user id, another
 * references a business key (`gadget.key`) that is not a document id.
 */
function fakePlugin() {
  return {
    id: "fake-plugin",
    schema: {
      widget: {
        fields: {
          ownerId: {
            type: "string",
            references: { model: "user", field: "id" }
          },
          gadgetKey: {
            type: "string",
            required: true,
            references: { model: "gadget", field: "key" }
          },
          metadata: { type: "json" },
          label: { type: "string", index: true, defaultValue: "none" },
          createdAt: { type: "date" }
        }
      },
      gadget: {
        fields: {
          key: { type: "string", required: true, unique: true },
          ownerId: { type: "string", references: { model: "user", field: "id" } }
        },
        indexes: [{ fields: ["key", "ownerId"], unique: true }]
      }
    }
  };
}

function build(options: Partial<PayloadAuthOptions> = {}) {
  const plugin = fakePlugin();
  const config = betterAuthPlugin({
    betterAuthOptions: { plugins: [plugin as any] },
    ...options
  })({ collections: [] } as unknown as Config);
  const collections = config.collections ?? [];
  const find = (slug: string) =>
    collections.find((c) => c.slug === slug) as CollectionConfig;
  const field = (slug: string, name: string) =>
    find(slug).fields.find((f) => "name" in f && f.name === name) as Field &
      Record<string, any>;
  return { plugin, find, field };
}

describe("plugin models without a dedicated builder", () => {
  it("get a collection built from their schema", () => {
    const { find } = build();
    expect(find("widget")).toMatchObject({
      timestamps: false,
      versions: false,
      custom: { betterAuthModelKey: "widget" }
    });
    expect(find("gadget")).toBeDefined();
  });

  it("make id references relationships and other references indexed scalars", () => {
    const { field } = build();
    expect(field("widget", "ownerId")).toMatchObject({
      type: "relationship",
      relationTo: "users"
    });
    expect(field("widget", "gadgetKey")).toMatchObject({
      type: "text",
      index: true,
      required: true
    });
    expect(field("widget", "gadgetKey").relationTo).toBeUndefined();
  });

  it("keep json, index and static defaults", () => {
    const { field } = build();
    expect(field("widget", "metadata").type).toBe("json");
    expect(field("widget", "label")).toMatchObject({
      index: true,
      defaultValue: "none"
    });
  });

  it("keep composite indexes under Payload field names", () => {
    const { find } = build();
    expect(find("gadget").indexes).toEqual([
      { fields: ["key", "ownerId"], unique: true }
    ]);
  });

  it("point the plugin at the built collections", () => {
    const { plugin } = build({ users: { slug: "members" } as any });
    const widget = plugin.schema.widget as any;
    expect(widget.modelName).toBe("widget");
    expect(widget.fields.ownerId.references.model).toBe("members");
    expect(widget.fields.gadgetKey.references.model).toBe("gadget");
  });

  it("accept an override keyed by collection slug", () => {
    const { find } = build({
      pluginCollectionOverrides: {
        widget: ({ collection }) => ({
          ...collection,
          access: { read: () => false }
        })
      }
    });
    expect(find("widget").access?.read?.({} as any)).toBe(false);
  });
});

describe("session timestamps", () => {
  it("stay readable by Better Auth when Payload keeps them out of the JWT", () => {
    const pluginOptions: PayloadAuthOptions = {};
    const resolvedSchemas = getDefaultBetterAuthSchema(pluginOptions);
    const betterAuthOptions: Record<string, any> = {};
    applySaveToJwtReturned({
      betterAuthOptions: betterAuthOptions as any,
      resolvedSchemas,
      modelKey: "session",
      collections: [
        {
          slug: "sessions",
          fields: [
            { name: "createdAt", type: "date", saveToJWT: false },
            { name: "ipAddress", type: "text", saveToJWT: false }
          ]
        } as CollectionConfig
      ]
    });
    const fields = betterAuthOptions.session.additionalFields;
    expect(fields.createdAt).toBeUndefined();
    expect(fields.ipAddress).toEqual({ returned: false });
  });
});
