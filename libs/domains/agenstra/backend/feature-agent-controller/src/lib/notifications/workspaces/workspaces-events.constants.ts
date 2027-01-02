export const CLIENT_EVENTS = ['client.created', 'client.updated', 'client.deleted'] as const;

export const ISOLATION_EVENTS = [
  'isolation.sandbox_available',
  'isolation.sandbox_unavailable',
  'isolation.sandbox_kvm_available',
  'isolation.sandbox_kvm_unavailable',
  'isolation.microvm_available',
  'isolation.microvm_unavailable',
  'isolation.baseline_failed',
] as const;

export const CREATION_ISOLATION_EVENTS = ['agent.isolation_overridden', 'agent.sandbox_creation_failed'] as const;
