import type { BetterAuthSchemas } from "@/better-auth/plugin/types";

type PluginSchema = Record<
  string,
  {
    modelName?: string;
    fields?: Record<
      string,
      { fieldName?: string; references?: { model: string; field?: string } }
    >;
  }
>;

/**
 * Points a Better Auth plugin this package has no dedicated configurator for
 * at the collections built for its models: model names (collection slugs),
 * field names and the targets of its references, taken from the resolved
 * schemas. Without it, the plugin would read and write tables named after its
 * own model keys.
 */
export function configurePluginModels(
  plugin: { schema?: PluginSchema },
  resolvedSchemas: BetterAuthSchemas
): void {
  const schema = plugin.schema;
  if (!schema) return;

  const resolved = resolvedSchemas as Record<
    string,
    BetterAuthSchemas[keyof BetterAuthSchemas] | undefined
  >;

  for (const [modelKey, model] of Object.entries(schema)) {
    const resolvedModel = resolved[modelKey];
    if (!resolvedModel) continue;

    model.modelName = resolvedModel.modelName;
    for (const [fieldKey, field] of Object.entries(model.fields ?? {})) {
      const resolvedField = resolvedModel.fields[fieldKey];
      if (!resolvedField) continue;
      field.fieldName = resolvedField.fieldName ?? fieldKey;
      if (field.references && resolvedField.references) {
        field.references = {
          ...field.references,
          model: resolvedField.references.model
        };
      }
    }
  }
}
