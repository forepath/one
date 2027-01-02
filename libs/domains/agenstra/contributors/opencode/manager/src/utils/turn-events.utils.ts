import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';
import {
  type AgenstraAutomationTurnStatus,
  parseAgenstraAutomationTurnStatus,
} from '@forepath/agenstra/shared/util-opencode-config';

import type { PendingInteractionKind } from '../types/opencode-session.types';

/** What OpenCode asks for with this event. */
export function interactionOf(
  obj: AgentResponseObject,
): { requestId: string; sessionId: string; kind: PendingInteractionKind } | null {
  if (obj.type !== 'question' || typeof obj.questionId !== 'string' || typeof obj.session_id !== 'string') {
    return null;
  }

  const isPermission = obj.subtype === 'permission' || obj.subtype === 'permission.v2';

  return { requestId: obj.questionId, sessionId: obj.session_id, kind: isPermission ? 'permission' : 'question' };
}

export function permissionTypeOf(obj: AgentResponseObject): string | undefined {
  const result = obj.result;

  if (result && typeof result === 'object' && 'permissionType' in result) {
    const permissionType = (result as { permissionType?: unknown }).permissionType;

    return typeof permissionType === 'string' ? permissionType : undefined;
  }

  return undefined;
}

/** The status that an automation turn reports: in its own field, as the result of a tool, or as text. */
export function automationTurnStatusOf(
  obj: AgentResponseObject,
  known: AgenstraAutomationTurnStatus | undefined,
): AgenstraAutomationTurnStatus | undefined {
  let status = known;

  if (typeof obj.automationTurnStatus === 'string') {
    status = parseAgenstraAutomationTurnStatus(obj.automationTurnStatus) ?? status;
  }

  if (obj.type === 'tool_result' && typeof obj.name === 'string') {
    const toolName = obj.name.toLowerCase();

    if (toolName === 'structuredoutput' || toolName === 'structured_output') {
      status = parseAgenstraAutomationTurnStatus(obj.result) ?? parseAgenstraAutomationTurnStatus(obj.args) ?? status;
    }
  }

  if (obj.type === 'result' && typeof obj.result === 'string' && !obj.is_error) {
    status = parseAgenstraAutomationTurnStatus(obj.result) ?? status;
  }

  return status;
}

/** `provider/model`. Without a provider it is one of OpenCode's own models. */
export function parseModelOption(model: string): { providerID: string; modelID: string } {
  const slash = model.indexOf('/');

  if (slash > 0) {
    return {
      providerID: model.slice(0, slash),
      modelID: model.slice(slash + 1),
    };
  }

  return {
    providerID: 'opencode',
    modelID: model,
  };
}
