export interface ConfigSchemaProperty {
  type?: 'string' | 'number' | 'boolean' | 'object' | string;
  enum?: unknown[];
  visible?: boolean;
}

export interface ConfigSchema {
  required?: string[];
  properties?: Record<string, ConfigSchemaProperty>;
}

export interface ValidateConfigSchemaOptions {
  /**
   * Allowed values that replace a property's schema `enum` (e.g. `service`, whose values are the registered integrated
   * stacks plus custom and none: stored schemas keep a historic enum).
   */
  enumOverrides?: Record<string, readonly unknown[]>;
}

export function validateConfigSchema(
  schema: ConfigSchema | undefined,
  config: Record<string, unknown>,
  options: ValidateConfigSchemaOptions = {},
): string[] {
  if (!schema) {
    return [];
  }

  const errors: string[] = [];
  const required = schema.required ?? [];
  const properties = schema.properties ?? {};

  for (const key of required) {
    if (config[key] === undefined || config[key] === null) {
      errors.push(`Missing required config field: ${key}`);
    }
  }

  for (const [key, property] of Object.entries(properties)) {
    if (config[key] === undefined || config[key] === null || !property.type) {
      continue;
    }

    const type = typeof config[key];

    if (property.type === 'object') {
      if (type !== 'object' || Array.isArray(config[key])) {
        errors.push(`Invalid type for config field ${key}: expected object`);
      }

      continue;
    }

    if (type !== property.type) {
      errors.push(`Invalid type for config field ${key}: expected ${property.type}`);
      continue;
    }

    const enumList = options.enumOverrides?.[key] ?? property.enum;

    if (Array.isArray(enumList) && enumList.length > 0) {
      const value = config[key];

      if (!enumList.includes(value)) {
        errors.push(`Invalid value for config field ${key}: must be one of allowed options`);
      }
    }
  }

  return errors;
}
