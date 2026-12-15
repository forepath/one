export const SCRIPT_WORK_DIR_PATTERN = /^\/opt\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/;

export const DEFAULT_SCRIPT_WORK_DIR = '/opt/custom-app';

export function normalizeScriptWorkDir(workDir?: string | null): string {
  const trimmed = workDir?.trim();

  return trimmed || DEFAULT_SCRIPT_WORK_DIR;
}

export function validateScriptWorkDir(workDir?: string | null): string {
  const normalized = normalizeScriptWorkDir(workDir);

  if (!SCRIPT_WORK_DIR_PATTERN.test(normalized)) {
    throw new Error(
      `workDir must be an absolute path under /opt with alphanumeric segments (pattern: ${SCRIPT_WORK_DIR_PATTERN.source})`,
    );
  }

  return normalized;
}

export function quoteShellLiteral(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}
