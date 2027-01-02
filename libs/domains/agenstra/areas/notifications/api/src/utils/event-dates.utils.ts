/** Time in an event. Texts stay as they are. */
export const toEventDate = (value: Date | string | null | undefined): string | null =>
  value instanceof Date ? value.toISOString() : (value ?? null);
