/** Local applications of each product. The ports are in docs/port-allocation.md. */
export const PRODUCTS = {
  decabill: {
    api: 'http://localhost:3200/api',
    console: 'http://localhost:4202',
    mailbox: 'http://localhost:8026',
    database: 'billing-manager-postgres',
    containers: [
      'billing-manager-api',
      'billing-manager-worker',
      'billing-manager-scheduler',
    ],
    start: {
      api: 'decabill-backend-billing-manager:start-containers',
      console: 'decabill-frontend-billing-console:serve',
    },
    tenants: true,
  },
  agenstra: {
    api: 'http://localhost:3100/api',
    console: 'http://localhost:4100',
    mailbox: 'http://localhost:8025',
    database: 'agent-controller-postgres',
    containers: [
      'agent-controller-api',
      'agent-controller-worker',
      'agent-controller-scheduler',
    ],
    start: {
      api: 'agenstra-backend-agent-controller:start-containers',
      console: 'agenstra-frontend-agent-console:serve',
    },
    tenants: false,
  },
};

export function productOf(name) {
  const product = Object.hasOwn(PRODUCTS, name) ? PRODUCTS[name] : undefined;

  if (!product) {
    throw new Error(
      `Unknown product "${name}". Use ${Object.keys(PRODUCTS).join(' or ')}`,
    );
  }

  return product;
}
