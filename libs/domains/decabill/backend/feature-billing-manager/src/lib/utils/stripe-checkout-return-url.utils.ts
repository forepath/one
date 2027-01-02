const DEFAULT_RETURN_PATHS = {
  success: '/invoices?payment=success',
  cancel: '/invoices?payment=cancel',
} as const;

export type StripeCheckoutReturnType = keyof typeof DEFAULT_RETURN_PATHS;

/** Address to which Stripe sends people back. Only the path of the configured address counts, not its host. */
export function buildStripeCheckoutReturnUrl(
  frontendUrl: string,
  returnType: StripeCheckoutReturnType,
  params: { subscriptionId: string; invoiceRefId: string },
  configuredUrl = process.env[returnType === 'success' ? 'STRIPE_CHECKOUT_SUCCESS_URL' : 'STRIPE_CHECKOUT_CANCEL_URL'],
): string {
  const url = Object.entries(params).reduce(
    (current, [key, value]) => current.replace(`{${key}}`, encodeURIComponent(value)),
    `${frontendUrl}${findPath(configuredUrl) ?? DEFAULT_RETURN_PATHS[returnType]}`,
  );
  const separator = url.includes('?') ? '&' : '?';

  return `${url}${separator}subscriptionId=${encodeURIComponent(params.subscriptionId)}&invoiceRefId=${encodeURIComponent(params.invoiceRefId)}`;
}

function findPath(url: string | undefined): string | null {
  if (!url?.trim() || !URL.canParse(url.trim())) return null;

  const { pathname, search } = new URL(url.trim());

  return `${pathname}${search}`;
}
