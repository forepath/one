import { Module } from '@nestjs/common';

import { BackupJobs } from './backups/backup-jobs';
import { BackupService } from './backups/backup.manager';
import { KopiaServerManager } from './backups/kopia-server.manager';
import { ControlPlaneRoleManager } from './control-plane/control-plane-role.manager';
import { PostgresLeaderProxy } from './control-plane/postgres-leader-proxy';
import { AuthoritativeDnsManager } from './dns/authoritative-dns.manager';
import { DnsResolverService } from './dns/dns-resolver.service';
import { CommandRunner } from './host/command-runner';
import { dockerProvider } from './host/docker.provider';
import { HostInfoService } from './host/host-info.service';
import { IsolationProbeService } from './host/isolation-probe.service';
import { ManagedContainers } from './host/managed-containers';
import { ImageScanner } from './images/image-scanner';
import { DiscoveryService } from './import/discovery.service';
import { ImportExecutor } from './import/import-executor.service';
import { IngressManager } from './ingress/ingress.manager';
import { DrRestoreService } from './join/dr-restore.service';
import { JoinService } from './join/join.service';
import { LiveSessionsService } from './live/live-sessions.service';
import { LogCollectorsService } from './logs/log-collectors.service';
import { LogShipper } from './logs/log-shipper';
import { MeshManager } from './mesh/mesh.manager';
import { WorkloadIdentityManager } from './mesh/workload-identity.manager';
import { MetricsCollectorService } from './metrics/metrics-collector.service';
import { GuestNetwork } from './microvm/guest-network';
import { GuestVolumes } from './microvm/guest-volumes';
import { MicrovmProbe } from './microvm/microvm-probe';
import { RootfsCache } from './microvm/rootfs-cache';
import { MigrationSessions } from './migration/migration-sessions';
import { MigrationService } from './migration/migration.service';
import { TransferService } from './migration/transfer.service';
import { VmMigrationService } from './migration/vm-migration.service';
import { BirdManager } from './network/bird.manager';
import { DockerForwardManager } from './network/docker-forward.manager';
import { EgressRoutingManager } from './network/egress-routing.manager';
import { KeptAddressPlugin } from './network/kept-address.plugin';
import { LoopbackManager } from './network/loopback.manager';
import { NftablesManager } from './network/nftables.manager';
import { PodNetworkManager } from './network/pod-network.manager';
import { PublicAddressManager } from './network/public-address.manager';
import { VpnManager } from './network/vpn.manager';
import { WireguardManager } from './network/wireguard.manager';
import { ObjectStoreManager } from './object-store/object-store.manager';
import { ProbeManager } from './probes/probe.manager';
import { RateLimiterManager } from './ratelimit/ratelimit.manager';
import { ReconcilerService } from './reconciler/reconciler.service';
import { RegistryRouter } from './registry/registry-router';
import { RegistryManager } from './registry/registry.manager';
import { AgentStateStore } from './state/agent-state.store';
import { AgentConnectionService } from './stream/agent-connection.service';
import { UpdatesService } from './updates/updates.service';
import { CloudInitSeed } from './vm/cloud-init-seed';
import { VmImageImporter } from './vm/vm-image-import';
import { VmPower } from './vm/vm-power';
import { VmSupport } from './vm/vm-support.service';
import { VolumePluginServer } from './volumes/volume-plugin.server';
import { VolumeManager } from './volumes/volume.manager';
import { CheckpointManager } from './workloads/checkpoint.manager';
import { RestoredRuntime } from './workloads/restored-runtime';
import { SecretBroker } from './workloads/secret-broker.service';
import { WorkloadManager } from './workloads/workload.manager';
import {
  VM_BLOCK_DEVICES,
  VM_DISK_JOBS,
  VM_LAUNCH_FILES,
  type VmBlockDevices,
  type VmLaunchFiles,
} from './workloads/workload.manager';

/**
 * The Loadweaver node agent (5): a Node.js SEA run by systemd, outside Docker, managing the host network,
 * the container runtime and the control-plane role of its node.
 */
@Module({
  providers: [
    dockerProvider,
    CommandRunner,
    // Release components (3.26).
    UpdatesService,
    // Isolation levels (3.1): per-level probes, KVM facts, the node spec's KVM opt-out.
    IsolationProbeService,
    HostInfoService,
    ManagedContainers,
    AgentStateStore,
    LoopbackManager,
    WireguardManager,
    BirdManager,
    NftablesManager,
    PodNetworkManager,
    DockerForwardManager,
    PublicAddressManager,
    IngressManager,
    AuthoritativeDnsManager,
    EgressRoutingManager,
    MeshManager,
    WorkloadIdentityManager,
    ImageScanner,
    ProbeManager,
    VpnManager,
    LogShipper,
    LogCollectorsService,
    MetricsCollectorService,
    LiveSessionsService,
    RateLimiterManager,
    DnsResolverService,
    PostgresLeaderProxy,
    ControlPlaneRoleManager,
    SecretBroker,
    WorkloadManager,
    // MicroVMs (3.35): image unpack cache (guest roots) and tap networking of launcher containers.
    RootfsCache,
    GuestNetwork,
    GuestVolumes,
    MicrovmProbe,
    // Full VMs (3.35): disk images into block volumes, cloud-init seeds, power; the workload manager's VM hooks.
    VmImageImporter,
    CloudInitSeed,
    VmPower,
    VmSupport,
    {
      provide: VM_BLOCK_DEVICES,
      useFactory:
        (vms: VmSupport): VmBlockDevices =>
        (spec) =>
          vms.blockDevices(spec),
      inject: [VmSupport],
    },
    { provide: VM_DISK_JOBS, useExisting: VmSupport },
    {
      provide: VM_LAUNCH_FILES,
      useFactory:
        (vms: VmSupport): VmLaunchFiles =>
        (spec, runDir, devices) =>
          vms.launchFiles(spec, runDir, devices),
      inject: [VmSupport],
    },
    VolumeManager,
    VolumePluginServer,
    ObjectStoreManager,
    RegistryManager,
    RegistryRouter,
    CheckpointManager,
    RestoredRuntime,
    KeptAddressPlugin,
    TransferService,
    MigrationSessions,
    VmMigrationService,
    MigrationService,
    // Backups (3.20).
    KopiaServerManager,
    BackupJobs,
    BackupService,
    ReconcilerService,
    // Import of existing hosts and former nodes (3.21).
    DiscoveryService,
    ImportExecutor,
    AgentConnectionService,
    JoinService,
    // Whole-cluster disaster recovery (3.20).
    DrRestoreService,
  ],
  exports: [AgentConnectionService, JoinService, DrRestoreService, AgentStateStore],
})
export class NodeAgentModule {}
