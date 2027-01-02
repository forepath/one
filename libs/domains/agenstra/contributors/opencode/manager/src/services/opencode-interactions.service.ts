import type { AgentInteractions } from '@forepath/agenstra/backend/util-contributor-host';
import {
  isAgenstraPlanExplorePermission,
  isAgenstraPlanWritePermission,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable, Logger } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OPENCODE_HTTP_REQUEST_TIMEOUT_MS } from '../constants/opencode.constants';
import type { PermissionReply } from '../types/opencode-sdk.types';
import type { OpenCodeSessionKey, PendingInteraction, PendingInteractionKind } from '../types/opencode-session.types';

/** Permissions and questions that OpenCode asks for, and the answers to them. */
@Injectable()
export class OpenCodeInteractionsService implements AgentInteractions {
  private readonly logger = new Logger(OpenCodeInteractionsService.name);
  /** Request by `agentId:requestId`, so that an answer needs no session. */
  private readonly pendingInteractions = new Map<string, PendingInteraction>();

  constructor(private readonly server: OpenCodeServerClient) {}

  /**
   * Reply to an OpenCode permission request (`once` | `always` | `reject`).
   * "Permission request not found" is treated as success — OpenCode auto-clears sibling
   * requests after `always`, so follow-up replies for the same tool are often already gone.
   */
  async replyPermission(
    agentId: string,
    containerId: string,
    permissionId: string,
    reply: PermissionReply,
    sessionId?: string,
  ): Promise<string[]> {
    const mapKey = `${agentId}:${permissionId}`;
    const pending = this.pendingInteractions.get(mapKey);

    if (pending && pending.kind !== 'permission') {
      throw new Error(`Request '${permissionId}' is tracked as a question, not a permission`);
    }

    if (sessionId && pending && sessionId !== pending.sessionId) {
      throw new Error('sessionId does not match the pending permission request');
    }

    const resolvedSessionId = pending?.sessionId ?? sessionId;
    const client = await this.server.getClient(agentId, containerId);
    const clearSiblings = reply === 'always';

    try {
      if (resolvedSessionId && typeof client.postSessionIdPermissionsPermissionId === 'function') {
        const result = await client.postSessionIdPermissionsPermissionId({
          path: { id: resolvedSessionId, permissionID: permissionId },
          body: { response: reply },
        });

        if (result.error) {
          const err = result.error as { message?: string };
          const message = err.message ?? 'Unknown error';

          if (this.isPermissionRequestNotFound(message)) {
            return this.finalizeInteractionReply(agentId, permissionId, 'permission', clearSiblings);
          }

          throw new Error(`OpenCode permission reply failed: ${message}`);
        }

        return this.finalizeInteractionReply(agentId, permissionId, 'permission', clearSiblings);
      }

      if (client.permission?.reply) {
        const result = await client.permission.reply({
          requestID: permissionId,
          reply,
        });

        if (result.error) {
          const err = result.error as { message?: string };
          const message = err.message ?? 'Unknown error';

          if (this.isPermissionRequestNotFound(message)) {
            return this.finalizeInteractionReply(agentId, permissionId, 'permission', clearSiblings);
          }

          throw new Error(`OpenCode permission reply failed: ${message}`);
        }

        return this.finalizeInteractionReply(agentId, permissionId, 'permission', clearSiblings);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (this.isPermissionRequestNotFound(message)) {
        return this.finalizeInteractionReply(agentId, permissionId, 'permission', clearSiblings);
      }

      throw error;
    }

    throw new Error('OpenCode client does not support permission replies');
  }

  /**
   * Reply to (or reject) an OpenCode question / form request.
   * `answers` are selected option labels for a single question (wrapped as [[...]] for the API).
   *
   * Uses raw HTTP because `@opencode-ai/sdk` v1 does not expose `client.question`.
   */
  async replyQuestion(
    agentId: string,
    containerId: string,
    questionId: string,
    answers: string[] | undefined,
    reject: boolean,
    sessionId?: string,
  ): Promise<string[]> {
    const mapKey = `${agentId}:${questionId}`;
    const pending = this.pendingInteractions.get(mapKey);

    if (pending && pending.kind !== 'question') {
      throw new Error(`Request '${questionId}' is tracked as a permission, not a question`);
    }

    if (sessionId && pending && sessionId !== pending.sessionId) {
      throw new Error('sessionId does not match the pending question request');
    }

    const { baseUrl, authorization } = await this.server.resolveConnection(agentId, containerId);
    const encodedId = encodeURIComponent(questionId);

    if (reject) {
      const response = await fetch(`${baseUrl}/question/${encodedId}/reject`, {
        method: 'POST',
        signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
        headers: { Authorization: authorization },
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');

        throw new Error(`OpenCode question reject failed: ${response.status}${detail ? ` ${detail}` : ''}`);
      }

      return this.finalizeInteractionReply(agentId, questionId, 'question', false);
    }

    if (!answers || answers.length === 0) {
      throw new Error('Question reply requires at least one answer');
    }

    const response = await fetch(`${baseUrl}/question/${encodedId}/reply`, {
      method: 'POST',
      signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ answers: [answers] }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');

      throw new Error(`OpenCode question reply failed: ${response.status}${detail ? ` ${detail}` : ''}`);
    }

    return this.finalizeInteractionReply(agentId, questionId, 'question', false);
  }

  /** Record a pending permission/question so replies can be validated. */
  trackPendingInteraction(agentId: string, requestId: string, sessionId: string, kind: PendingInteractionKind): void {
    this.pendingInteractions.set(`${agentId}:${requestId}`, { agentId, sessionId, kind });
  }

  autoReplyAutomationInteraction(key: OpenCodeSessionKey, questionId: string, kind: PendingInteractionKind): void {
    const run = async (): Promise<void> => {
      try {
        if (kind === 'permission') {
          await this.replyPermission(key.agentId, key.containerId, questionId, 'always');
        } else {
          await this.replyQuestion(key.agentId, key.containerId, questionId, undefined, true);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Automation auto-reply failed for ${kind} ${questionId} on agent ${key.agentId}: ${message}`);
      }
    };

    void run();
  }

  /**
   * Plan sessions: auto-allow explore permissions, reject write/mutation (and unknown) asks.
   * Non-permission questions are rejected so the explore turn cannot stall on interactive forms.
   */
  autoReplyPlanInteraction(
    key: OpenCodeSessionKey,
    questionId: string,
    kind: PendingInteractionKind,
    permissionType: string | undefined,
  ): void {
    const run = async (): Promise<void> => {
      try {
        if (kind === 'permission') {
          const reply: PermissionReply =
            isAgenstraPlanExplorePermission(permissionType) && !isAgenstraPlanWritePermission(permissionType)
              ? 'always'
              : 'reject';

          await this.replyPermission(key.agentId, key.containerId, questionId, reply);
        } else {
          await this.replyQuestion(key.agentId, key.containerId, questionId, undefined, true);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.warn(`Plan auto-reply failed for ${kind} ${questionId} on agent ${key.agentId}: ${message}`);
      }
    };

    void run();
  }

  private isPermissionRequestNotFound(message: string): boolean {
    return /permission request not found/i.test(message);
  }

  /**
   * Drop the answered request from the pending map; optionally clear sibling pending
   * interactions of the same kind (OpenCode `always` auto-clears other permissions).
   */
  private finalizeInteractionReply(
    agentId: string,
    requestId: string,
    kind: PendingInteractionKind,
    clearSiblings: boolean,
  ): string[] {
    const answered = [requestId];

    this.pendingInteractions.delete(`${agentId}:${requestId}`);

    if (clearSiblings) {
      for (const [key, pending] of [...this.pendingInteractions.entries()]) {
        if (pending.agentId !== agentId || pending.kind !== kind) {
          continue;
        }

        const siblingId = key.startsWith(`${agentId}:`) ? key.slice(agentId.length + 1) : key;

        answered.push(siblingId);
        this.pendingInteractions.delete(key);
      }
    }

    return answered;
  }
}
