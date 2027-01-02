import { STANDARD_ISOLATION_RUNTIME } from '@agenstra/containers-api';
import type Docker = require('dockerode');

import { MICROVM_KVM_DEVICE, MICROVM_LAUNCHER_CAPABILITIES } from '../constants/microvm.constants';
import type { ContainersSettings } from '../types/containers-settings.types';

const NO_NEW_PRIVILEGES_SECURITY_OPT = 'no-new-privileges';

/**
 * Hardening applied to agent worker containers:
 * - `SecurityOpt: no-new-privileges` (setuid binaries / file capabilities cannot raise privileges; the worker
 *   entrypoint starts as root and only drops privileges via `runuser`). Opt out with
 *   `AGENT_CONTAINER_NO_NEW_PRIVILEGES=false` for custom images whose agents rely on `sudo`.
 * - `PidsLimit` from `AGENT_CONTAINER_PIDS_LIMIT` (default {@link DEFAULT_AGENT_CONTAINER_PIDS_LIMIT}; `0` = unlimited).
 * - Optional `Memory` (`AGENT_CONTAINER_MEMORY_BYTES`) and `NanoCpus` (`AGENT_CONTAINER_NANO_CPUS`); unset = unlimited.
 *
 * Values already present on `existing` (e.g. a recreated container) are kept; only missing settings are added.
 */
export function buildWorkerHardeningHostConfig(
  limits: Pick<ContainersSettings, 'noNewPrivileges' | 'pidsLimit' | 'memoryBytes' | 'nanoCpus'>,
  existing: Docker.HostConfig = {},
): Docker.HostConfig {
  const hardening: Docker.HostConfig = {};
  const { noNewPrivileges, pidsLimit, memoryBytes, nanoCpus } = limits;
  const existingSecurityOpt = (existing.SecurityOpt as string[] | undefined) ?? [];

  if (noNewPrivileges && !existingSecurityOpt.some((opt) => opt.startsWith(NO_NEW_PRIVILEGES_SECURITY_OPT))) {
    hardening.SecurityOpt = [...existingSecurityOpt, NO_NEW_PRIVILEGES_SECURITY_OPT];
  }

  if (!existing.PidsLimit && pidsLimit) {
    hardening.PidsLimit = pidsLimit;
  }

  if (memoryBytes && !existing.Memory) {
    hardening.Memory = memoryBytes;
  }

  if (nanoCpus && !existing.NanoCpus) {
    hardening.NanoCpus = nanoCpus;
  }

  return hardening;
}

/**
 * HostConfig of a microVM launcher container: runc (QEMU needs the host kernel's KVM, never gVisor), only
 * `/dev/kvm`, all capabilities dropped except the set virtiofsd needs for the guest root (no NET_ADMIN /
 * NET_RAW / SYS_ADMIN: the launcher may share the egress guard's network namespace) and no privilege gain.
 */
export function microvmHostConfig(): Docker.HostConfig {
  return {
    Runtime: STANDARD_ISOLATION_RUNTIME,
    // tini is the image's entrypoint; Docker's init would bind-mount /sbin/docker-init outside /guest.
    Init: false,
    Devices: [{ PathOnHost: MICROVM_KVM_DEVICE, PathInContainer: MICROVM_KVM_DEVICE, CgroupPermissions: 'rwm' }],
    CapDrop: ['ALL'],
    CapAdd: [...MICROVM_LAUNCHER_CAPABILITIES],
    SecurityOpt: ['no-new-privileges'],
  };
}
