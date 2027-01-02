import type { CustomerReferenceItem, CustomerReferenceKind } from '@decabill/profiles-api';

export function customerReferenceKindLabel(kind: CustomerReferenceKind): string {
  switch (kind) {
    case 'order':
      return $localize`:@@featureCustomerReferences-kindOrder:Purchase order`;
    case 'contract':
      return $localize`:@@featureCustomerReferences-kindContract:Contract`;
    case 'project':
      return $localize`:@@featureCustomerReferences-kindProject:Project`;
    default:
      return $localize`:@@featureCustomerReferences-kindBuyer:Buyer reference`;
  }
}

/** Server error text of a failed request (HttpErrorResponse body message, else the error message). */
export function referencesErrorMessage(error: unknown): string {
  const candidate = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = candidate?.error?.message ?? candidate?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || $localize`:@@featureCustomerReferences-genericError:The request failed. Please try again.`;
}

/** Invoice email route of a reference as one line (`ap@x.de (+2 CC)`), empty without a route. */
export function customerReferenceRouteLabel(item: Pick<CustomerReferenceItem, 'notificationRoute'>): string {
  const route = item.notificationRoute;

  if (!route?.email) return '';

  return route.cc.length > 0 ? `${route.email} (+${route.cc.length} CC)` : route.email;
}
