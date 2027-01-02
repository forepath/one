/** A size in the largest unit that fits, `-` without a value. */
export function formatBytes(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) {
    return '-';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = Math.max(0, value);
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

/** A share with one digit, `-` without a value. */
export function formatPercent(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? '-' : `${value.toFixed(1)}%`;
}
