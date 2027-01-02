/** Hears of every event: name, tenant, data and the customer it is about. */
export type NotificationListener = (
  type: string,
  tenantId: string,
  data: Readonly<Record<string, unknown>>,
  userId?: string,
) => void;
