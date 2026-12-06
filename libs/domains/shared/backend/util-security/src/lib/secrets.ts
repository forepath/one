/** Minimum length (in characters) accepted for symmetric signing secrets such as `JWT_SECRET`. */
export const MIN_SIGNING_SECRET_LENGTH = 32;

/**
 * Throws when a symmetric signing secret is shorter than {@link MIN_SIGNING_SECRET_LENGTH} characters.
 * 32 characters of a random base64 / hex string carry at least 128 bits; HS256 keys should be at least that long.
 */
export function assertStrongSigningSecret(
  name: string,
  value: string | undefined,
  minLength = MIN_SIGNING_SECRET_LENGTH,
): void {
  const trimmed = value?.trim() ?? '';

  if (trimmed.length < minLength) {
    throw new Error(
      `${name} must be at least ${minLength} characters long (use a random value, e.g. \`openssl rand -base64 48\`).`,
    );
  }
}
