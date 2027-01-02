/** Parses an ISO date (or epoch millis) into a Date; null for missing / invalid values. */
export function parseDeploymentDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const d = typeof value === 'number' ? new Date(value) : new Date(String(value));

  return Number.isNaN(d.getTime()) ? null : d;
}

export function sleepDeployment(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
