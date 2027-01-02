/** Rounds to cents and keeps the sign. */
export function roundCents(value: number): number {
  const cents = Math.round(Math.abs(value) * 100);

  return (value < 0 ? -cents : cents) / 100;
}
