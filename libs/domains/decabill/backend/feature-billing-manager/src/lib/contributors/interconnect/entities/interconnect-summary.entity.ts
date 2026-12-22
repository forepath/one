import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

import type { InterconnectWarning } from '../utils/interconnect-warnings.utils';

/** Private network of a host (Network Manager detection), cached for the underlay choice of links. */
export interface InterconnectSummaryPrivateNetwork {
  interface: string;
  cidr: string;
  address: string | null;
  family: 'ipv4' | 'ipv6';
  providerMatch: boolean;
}

/**
 * Interconnect state of one service (collect / reconcile): tooling, the host's public key (the private key never leaves
 * the server), WireGuard availability (EL10 RHEL-84185), FRR, the private networks of the host (underlay choice) and the
 * hash of the last applied host bundle (unchanged desired state = no host change).
 */
@Entity('billing_interconnect_summaries')
export class InterconnectSummaryEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'boolean', name: 'tooling_installed', default: false })
  toolingInstalled!: boolean;

  @Column({ type: 'varchar', length: 44, name: 'public_key', nullable: true })
  publicKey!: string | null;

  @Column({ type: 'boolean', name: 'wireguard_available', default: true })
  wireguardAvailable!: boolean;

  @Column({ type: 'boolean', name: 'frr_installed', default: false })
  frrInstalled!: boolean;

  /** frr.conf has routing configuration Decabill did not write (dynamic mode refused). */
  @Column({ type: 'boolean', name: 'frr_foreign', default: false })
  frrForeign!: boolean;

  @Column({ type: 'boolean', name: 'docker_detected', default: false })
  dockerDetected!: boolean;

  @Column({ type: 'varchar', length: 16, name: 'firewall_backend', nullable: true })
  firewallBackend!: string | null;

  @Column({ type: 'varchar', length: 15, name: 'public_ipv4', nullable: true })
  publicIpv4!: string | null;

  @Column({ type: 'varchar', length: 39, name: 'public_ipv6', nullable: true })
  publicIpv6!: string | null;

  @Column({ type: 'jsonb', name: 'private_networks', default: () => "'[]'" })
  privateNetworks!: InterconnectSummaryPrivateNetwork[];

  /**
   * Networks of the primary (underlay) interface (`address/prefix`, global scope): peering prefixes overlapping them
   * are never routed into the mesh on this host, and gateways cannot announce them (self-lockout guard).
   */
  @Column({ type: 'jsonb', name: 'primary_networks', default: () => "'[]'" })
  primaryNetworks!: string[];

  /** Warnings of the last desired host state (e.g. peering prefixes dropped by the import filter), capped. */
  @Column({ type: 'jsonb', name: 'host_warnings', default: () => "'[]'" })
  hostWarnings!: InterconnectWarning[];

  /** SHA-256 of the last host bundle applied (files without secrets, openings, entries). */
  @Column({ type: 'char', length: 64, name: 'applied_hash', nullable: true })
  appliedHash!: string | null;

  @Column({ type: 'timestamp', name: 'last_collected_at', nullable: true })
  lastCollectedAt!: Date | null;

  @Column({ type: 'timestamp', name: 'last_reconciled_at', nullable: true })
  lastReconciledAt!: Date | null;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
