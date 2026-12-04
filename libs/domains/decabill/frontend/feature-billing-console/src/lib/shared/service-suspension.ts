/** Customer-facing text of a suspended service (the admin's reason stays internal). */
export function suspendedServiceMessage(cause: string | null | undefined): string {
  return cause === 'payment'
    ? $localize`:@@featureServices-suspendedPayment:This service is suspended because of overdue invoices. It is restored automatically once they are paid.`
    : $localize`:@@featureServices-suspendedAdministrative:This service is suspended. Please contact support.`;
}

/** Suspended services reject every customer action. */
export function isServiceSuspended(item: { suspended?: boolean } | null | undefined): boolean {
  return item?.suspended === true;
}
