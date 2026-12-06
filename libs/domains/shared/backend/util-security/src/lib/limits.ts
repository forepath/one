export interface PageLimitOptions {
  /** Value used when the caller sends none (or an invalid one). */
  defaultLimit: number;
  /** Upper bound; larger requests are clamped to it. */
  max: number;
}

/**
 * Clamps a client-supplied page size to `[1, max]`. Non-numeric, non-finite or missing values fall back to
 * `defaultLimit`. Use it for every `limit` / `take` / `pageSize` that reaches a query.
 */
export function clampPageLimit(value: unknown, options: PageLimitOptions): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : typeof value === 'number' ? value : NaN;

  if (!Number.isFinite(parsed)) {
    return Math.min(options.defaultLimit, options.max);
  }

  return Math.min(Math.max(1, Math.trunc(parsed)), options.max);
}

/** Clamps a client-supplied offset to `>= 0` (missing / invalid → 0). */
export function clampOffset(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : typeof value === 'number' ? value : NaN;

  if (!Number.isFinite(parsed)) {
    return 0;
  }

  return Math.min(Math.max(0, Math.trunc(parsed)), max);
}

/** Multer `limits` object for single-file uploads: multer aborts the stream instead of buffering oversized bodies. */
export interface UploadLimits {
  fileSize: number;
  files: number;
  fields: number;
  fieldSize: number;
  parts: number;
}

/**
 * Upload limits for `FileInterceptor(field, { limits: buildUploadLimits(maxBytes) })`. Without explicit limits multer
 * buffers files of any size in memory before the handler (and its access checks) runs.
 */
export function buildUploadLimits(
  maxFileBytes: number,
  options: { files?: number; fields?: number } = {},
): UploadLimits {
  const files = options.files ?? 1;
  const fields = options.fields ?? 20;

  return {
    fileSize: maxFileBytes,
    files,
    fields,
    fieldSize: 64 * 1024,
    parts: files + fields,
  };
}
