import type { DBFieldAttribute } from "better-auth/db";
import type { Field, RelationshipField } from "payload";
import type {
  BuiltBetterAuthSchema,
  FieldRule
} from "@/better-auth/plugin/types";
import { getAdditionalFieldProperties } from "./model-field-transformations";

/**
 * True when a Better Auth field points at another table's `id`. Only those
 * become Payload relationships: references to other keys (an OAuth client's
 * `clientId`, a resource `identifier`) hold opaque strings, not document IDs.
 */
export function isIdReference(field: DBFieldAttribute): boolean {
  return Boolean(field.references) && (field.references?.field ?? "id") === "id";
}

export function getCollectionFields({
  schema,
  fieldRules = [],
  additionalProperties = {}
}: {
  schema: BuiltBetterAuthSchema;
  fieldRules?: FieldRule[];
  additionalProperties?: Record<
    string,
    (field: DBFieldAttribute) => Partial<Field>
  >;
}): Field[] | null {
  const payloadFields = Object.entries(schema.fields).map(
    ([fieldKey, field]) => {
      return convertSchemaFieldToPayload({
        field,
        fieldKey,
        fieldRules,
        additionalProperties
      });
    }
  );

  return payloadFields;
}

export function convertSchemaFieldToPayload({
  field,
  fieldKey,
  fieldRules = [],
  additionalProperties = {}
}: {
  field: DBFieldAttribute;
  fieldKey: string;
  fieldRules?: FieldRule[];
  additionalProperties?: Record<
    string,
    (field: DBFieldAttribute) => Partial<Field>
  >;
}): Field {
  const { type, hasMany } = getPayloadFieldProperties({ field });
  const additionalFieldProperties = getAdditionalFieldProperties({
    field,
    fieldKey,
    fieldRules,
    additionalProperties
  });
  const baseField = {
    name: field.fieldName ?? fieldKey,
    type,
    ...(hasMany && { hasMany }),
    ...(field.required && { required: true }),
    ...(field.unique && { unique: true }),
    ...additionalFieldProperties,
    custom: {
      betterAuthFieldKey: fieldKey
    }
  } as Field;

  if (field.references && isIdReference(field)) {
    return {
      ...baseField,
      ...("relationTo" in additionalFieldProperties
        ? { relationTo: additionalFieldProperties.relationTo }
        : { relationTo: field.references.model })
    } as RelationshipField;
  }

  // A reference to a non-id key stays a scalar column; index it like a foreign key.
  if (field.references && !("index" in additionalFieldProperties)) {
    return { ...baseField, index: true } as Field;
  }

  return baseField;
}

export function getPayloadFieldProperties({
  field
}: {
  field: DBFieldAttribute;
}): {
  type: Field["type"];
  hasMany?: boolean;
} {
  const type = field.type;

  if (isIdReference(field)) {
    return { type: "relationship" };
  }

  if (type === "number[]") {
    return { type: "number", hasMany: true };
  }

  if (type === "string[]") {
    return { type: "text", hasMany: true };
  }

  switch (type) {
    case "boolean":
      return { type: "checkbox" };
    case "date":
      return { type: "date" };
    case "string":
      return { type: "text" };
    case "number":
      return { type: "number" };
    case "json":
      return { type: "json" };
    default:
      return { type: "text" };
  }
}
