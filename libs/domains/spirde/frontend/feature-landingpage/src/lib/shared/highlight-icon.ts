/** Classes of a plan highlight's icon. Plans store the full class (`bi bi-cpu`) or only the name (`cpu`). */
export function highlightIconClass(icon: string | null | undefined): string {
  const name = icon
    ?.trim()
    .split(/\s+/)
    .filter((part) => part !== 'bi')
    .join(' ')
    .replace(/^bi-/, '');

  return `bi bi-${name || 'check-circle-fill'}`;
}
