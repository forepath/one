import {
  DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE,
  UPDATE_MANAGER_AUTOMATIC_MODES,
  UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
  type UpdateManagerAutomaticMode,
} from '../constants/update-manager.constants';

/**
 * The automatic-updates mode as the module's own constant (the value ends up in a host script), or undefined for
 * anything that is not a known mode.
 */
export function toAutomaticMode(value: unknown): UpdateManagerAutomaticMode | undefined {
  return UPDATE_MANAGER_AUTOMATIC_MODES.find((mode) => mode === value);
}

export function readDefaultAutomaticMode(
  config: Record<string, unknown> | undefined | null,
): UpdateManagerAutomaticMode {
  const raw = config?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES];
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';

  return (UPDATE_MANAGER_AUTOMATIC_MODES as readonly string[]).includes(value)
    ? (value as UpdateManagerAutomaticMode)
    : DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE;
}

/** Admin booleans: `true`, `1` or `yes` (any case); everything else is false. */
export function parseConfigBoolean(value: unknown): boolean {
  return ['true', '1', 'yes'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase(),
  );
}
