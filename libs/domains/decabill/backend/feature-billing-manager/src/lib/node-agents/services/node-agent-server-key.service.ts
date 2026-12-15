import { generateSigningKeyPair, publicKeyFingerprint } from '@forepath/decabill/shared/util-node-agent-protocol';
import { Injectable, Logger } from '@nestjs/common';

import { NodeAgentServerKeysRepository } from '../repositories/node-agent-misc.repositories';

export interface NodeAgentServerKey {
  publicKey: string;
  privateKeyPem: string;
  fingerprint: string;
}

/**
 * Tenant signing key of the node agent protocol, generated on first use and stored encrypted. Agents pin its
 * fingerprint when they are installed. A unique partial index (one active key per tenant) settles concurrent creation.
 */
@Injectable()
export class NodeAgentServerKeyService {
  private readonly logger = new Logger(NodeAgentServerKeyService.name);
  private readonly cache = new Map<string, NodeAgentServerKey>();

  constructor(private readonly repository: NodeAgentServerKeysRepository) {}

  async getActive(tenantId: string): Promise<NodeAgentServerKey> {
    const cached = this.cache.get(tenantId);

    if (cached) return cached;

    let row = await this.repository.findActive(tenantId);

    if (!row) {
      const generated = generateSigningKeyPair();

      try {
        row = await this.repository.create(tenantId, generated.publicKey, generated.privateKeyPem);
        this.logger.log(`Created the node agent signing key of tenant ${tenantId}`);
      } catch {
        // Another process created it at the same time.
        row = await this.repository.findActive(tenantId);
      }
    }

    if (!row) {
      throw new Error('Node agent signing key is not available');
    }

    const key = {
      publicKey: row.publicKey,
      privateKeyPem: row.privateKeyPem,
      fingerprint: publicKeyFingerprint(row.publicKey),
    };

    this.cache.set(tenantId, key);

    return key;
  }
}
