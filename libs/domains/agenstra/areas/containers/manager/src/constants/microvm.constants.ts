/** Container path below which a microVM worker keeps its guest root filesystem (volumes, archives). */
export const MICROVM_GUEST_ROOT = '/guest';

/**
 * Capabilities of a microVM launcher container (a strict subset of Docker's defaults): virtiofsd needs them to
 * give the guest root normal file semantics and to confine itself to /guest (chroot sandbox); the VMM itself runs
 * unprivileged. Never NET_ADMIN / NET_RAW /
 * SYS_ADMIN: the launcher shares the egress guard's network namespace.
 */
export const MICROVM_LAUNCHER_CAPABILITIES: readonly string[] = [
  'CHOWN',
  'DAC_OVERRIDE',
  'FOWNER',
  'FSETID',
  'SETUID',
  'SETGID',
  'MKNOD',
  'KILL',
  'SETPCAP',
  'SYS_CHROOT',
] as const;

/** Host device every microVM launcher gets (and the only one). */
export const MICROVM_KVM_DEVICE = '/dev/kvm';
