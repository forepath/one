/** Reads a choice without regard to case and spaces. */
export function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  const normalized = value?.trim().toLowerCase();

  return allowed.find((entry) => entry === normalized) ?? fallback;
}
