import type { CollectionConfig } from "payload";
import type { ModelKey } from "@/better-auth/generated-types";
import type {
  BuildCollectionProps,
  FieldRule
} from "@/better-auth/plugin/types";
import { getAdminAccess } from "../../helpers/get-admin-access";
import {
  assertAllSchemaFields,
  getSchemaCollectionSlug
} from "./utils/collection-schema";
import { getCollectionFields } from "./utils/transform-schema-fields-to-payload";

const staticDefault = (value: unknown) =>
  ["string", "number", "boolean"].includes(typeof value) ||
  (Array.isArray(value) &&
    value.every((item) => ["string", "number"].includes(typeof item)));

/**
 * Builds a collection for a Better Auth model this plugin has no dedicated
 * builder for (for example `@better-auth/oauth-provider`'s oauthClient,
 * oauthResource or oauthRefreshToken), straight from the model's schema.
 *
 * Better Auth owns the rows: its own createdAt/updatedAt fields stand in for
 * Payload's timestamps, and versions and authorship stay off. Override it
 * with `pluginCollectionOverrides[<slug>]`.
 */
export function buildPluginModelCollection({
  modelKey,
  incomingCollections,
  pluginOptions,
  resolvedSchemas
}: BuildCollectionProps & { modelKey: ModelKey }): CollectionConfig {
  const slug = getSchemaCollectionSlug(resolvedSchemas, modelKey);
  const schema = resolvedSchemas[modelKey];
  const existing = incomingCollections.find((c) => c.slug === slug);

  const fieldRules: FieldRule[] = [
    {
      condition: (field) => Boolean(field.index),
      transform: () => ({ index: true })
    },
    {
      condition: (field) =>
        typeof field.defaultValue !== "function" &&
        staticDefault(field.defaultValue),
      transform: (field) => ({ defaultValue: field.defaultValue })
    }
  ];

  let collection: CollectionConfig = {
    ...existing,
    slug,
    admin: {
      hidden: pluginOptions.hidePluginCollections ?? false,
      group: pluginOptions?.collectionAdminGroup ?? "Auth",
      ...existing?.admin
    },
    access: {
      ...getAdminAccess(pluginOptions),
      ...(existing?.access ?? {})
    },
    custom: {
      ...(existing?.custom ?? {}),
      betterAuthModelKey: modelKey
    },
    fields: [
      ...(existing?.fields ?? []),
      ...(getCollectionFields({ schema, fieldRules }) ?? [])
    ],
    ...(schema.indexes?.length
      ? {
          indexes: schema.indexes.map((index) => ({
            fields: index.fields.map(
              (key) => schema.fields[key]?.fieldName ?? key
            ),
            ...(index.unique ? { unique: true } : {})
          }))
        }
      : {}),
    timestamps: false,
    versions: false,
    authorship: false
  };

  const override = pluginOptions.pluginCollectionOverrides?.[slug];
  if (typeof override === "function") {
    collection = override({ collection });
  }

  assertAllSchemaFields(collection, schema);
  return collection;
}
