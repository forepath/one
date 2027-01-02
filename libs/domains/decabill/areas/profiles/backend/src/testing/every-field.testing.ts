/** A record in which every field says its own name, so that a document shows what it takes from where. */
export const everyField = (values: Record<string, unknown> = {}): never =>
  new Proxy(values, {
    get: (known, field) => (typeof field === 'symbol' || field in known ? known[field as string] : `<${field}>`),
  }) as never;
