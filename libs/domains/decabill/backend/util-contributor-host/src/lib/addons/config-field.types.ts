/** Fixed choice of a config field. */
export interface ConfigFieldOption {
  value: string;
  label: string;
}

/** Ordered env var metadata for a script template (defaults stored separately, encrypted). */
export interface ScriptEnvVariableDefinition {
  key: string;
  label: string;
  description?: string;
  showInOrderForm: boolean;
  hasDefault: boolean;
  useRandomDefault?: boolean;
  randomDefaultLength?: number;
  randomDefaultSpecialChars?: boolean;
  /** Only these values are accepted from customers (select in the forms). Never use it for secrets. */
  options?: ConfigFieldOption[];
}

export type AddonConfigFieldDefinition = Omit<ScriptEnvVariableDefinition, 'hasDefault'> & {
  hasDefault?: boolean;
  /** Module default used when the admin sets none (module config fields only). */
  defaultValue?: string;
};
