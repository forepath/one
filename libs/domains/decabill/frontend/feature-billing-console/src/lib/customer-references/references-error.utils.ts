/** Server error text of a failed request (HttpErrorResponse body message, else the error message). */
export function referencesErrorMessage(error: unknown): string {
  const candidate = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = candidate?.error?.message ?? candidate?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || $localize`:@@featureCustomerReferences-genericError:The request failed. Please try again.`;
}
