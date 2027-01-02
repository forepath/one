export type FpcFileRejectionReason = 'type' | 'size' | 'count';

export interface FpcFileRejection {
  readonly file: File;
  readonly reason: FpcFileRejectionReason;
}

export interface FpcFileLimits {
  /** The same text as for a file field, such as `image/*,.pdf`. Empty accepts everything. */
  readonly accept: string;
  readonly maxBytes: number | null;
  /** How many files may still be added. */
  readonly maxFiles: number | null;
}

/** One matching pattern is enough, like in the file dialog of the browser. Servers still check the content. */
export function isAcceptedFile({ name, type }: { name: string; type: string }, accept: string): boolean {
  const patterns = accept
    .toLowerCase()
    .split(',')
    .map((pattern) => pattern.trim())
    .filter(Boolean);
  const isUnknown = !type && !name.includes('.');

  return (
    patterns.length === 0 ||
    isUnknown ||
    patterns.some((pattern) => {
      if (pattern.startsWith('.')) return name.toLowerCase().endsWith(pattern);

      if (pattern.endsWith('/*')) return type.toLowerCase().startsWith(pattern.slice(0, -1));

      return pattern === '*' || type.toLowerCase() === pattern;
    })
  );
}

/** Splits the files into those that may be used and those that may not, with the reason. */
export function checkFiles(
  files: readonly File[],
  { accept, maxBytes, maxFiles }: FpcFileLimits,
): { accepted: File[]; rejected: FpcFileRejection[] } {
  const accepted: File[] = [];
  const rejected: FpcFileRejection[] = [];

  for (const file of files) {
    if (!isAcceptedFile(file, accept)) rejected.push({ file, reason: 'type' });
    else if (maxBytes !== null && file.size > maxBytes) rejected.push({ file, reason: 'size' });
    else if (maxFiles !== null && accepted.length >= maxFiles) rejected.push({ file, reason: 'count' });
    else accepted.push(file);
  }

  return { accepted, rejected };
}
