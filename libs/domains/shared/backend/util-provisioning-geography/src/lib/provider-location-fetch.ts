import { recordSharedCounter } from '@forepath/shared/backend/util-otel';

/** Asks a provider for its locations and counts whether that worked. */
export async function countLocationRequest<T>(provider: string, request: () => Promise<T>): Promise<T> {
  const count = (outcome: 'success' | 'failed') =>
    recordSharedCounter('provisioning_geography.catalog_fetch_total', { provider, outcome });

  try {
    const locations = await request();

    count('success');

    return locations;
  } catch (error) {
    count('failed');

    throw error;
  }
}
