import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { resolvePublicApiBaseUrl } from '../../utils/scripts/remote-user-data.utils';
import { nodeAgentListenPort, resolveNodeAgentSocketUrl } from '../node-agent.settings';
import { buildNodeAgentInstallerScript } from '../utils/node-agent-installer.utils';

import { NodeAgentBundleService } from './node-agent-bundle.service';
import { NodeAgentEnrollmentService } from './node-agent-enrollment.service';

export interface NodeAgentInstallation {
  nodeAgentId: string;
  script: string;
}

/**
 * Builds the agent installer for one subscription item: a fresh one-time enrollment, the pinned server key fingerprint
 * and the checksum of the bundle this API serves. Null when agent delivery is not possible (no public https API URL or
 * no bundle in this deployment).
 */
@Injectable()
export class NodeAgentInstallerService {
  constructor(
    private readonly bundles: NodeAgentBundleService,
    private readonly enrollment: NodeAgentEnrollmentService,
  ) {}

  publicApiBaseUrl(): string | null {
    return resolvePublicApiBaseUrl(process.env['BILLING_PUBLIC_API_URL']);
  }

  async isAvailable(): Promise<boolean> {
    return !!this.publicApiBaseUrl() && !!(await this.bundles.get());
  }

  async buildForItem(subscriptionItemId: string): Promise<NodeAgentInstallation | null> {
    const apiBaseUrl = this.publicApiBaseUrl();
    const bundle = await this.bundles.get();

    if (!apiBaseUrl || !bundle) return null;

    const enrollment = await this.enrollment.createEnrollment(subscriptionItemId);

    return {
      nodeAgentId: enrollment.nodeAgentId,
      script: buildNodeAgentInstallerScript({
        apiBaseUrl,
        socketUrl: resolveNodeAgentSocketUrl(apiBaseUrl),
        tenantId: getTenantIdOrDefault(),
        nodeId: enrollment.nodeAgentId,
        enrollmentToken: enrollment.enrollmentToken,
        serverKeyFingerprint: enrollment.serverKeyFingerprint,
        serverPublicKey: enrollment.serverPublicKey,
        bundleSha256: bundle.sha256,
        listenPort: nodeAgentListenPort(),
      }),
    };
  }
}
