/** Switch of a schedule: `true`/`1` or `false`/`0` in the setting, otherwise the default. */
export function enabledBySetting(setting: string, fallback: boolean): () => boolean {
  return () => {
    const value = process.env[setting]?.trim().toLowerCase();

    if (value === 'true' || value === '1') return true;

    if (value === 'false' || value === '0') return false;

    return fallback;
  };
}
