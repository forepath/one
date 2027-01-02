import { isValidationError, parseCidr, parsePortRange, type ValidationResult } from '@decabill/network-manager-api';

import { MAX_INTERCONNECT_POLICY_RULES } from '../../constants/interconnect-limits.constants';
import {
  INTERCONNECT_POLICY_ACTIONS,
  INTERCONNECT_POLICY_ENDPOINT_KINDS,
  INTERCONNECT_POLICY_PROTOCOLS,
} from '../../constants/interconnect-model.constants';
import type {
  InterconnectPolicyAction,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
} from '../../types/interconnect-model.types';
import type {
  InterconnectPolicyRuleInput,
  InterconnectPolicyRuleSpec,
} from '../../types/interconnect-validation.types';

import { isUuid } from './interconnect-peers.utils';
import { validateComment } from './interconnect-texts.utils';

export function normalizeEndpoint(
  kindRaw: unknown,
  refRaw: unknown,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
  label: string,
): ValidationResult<{ kind: InterconnectPolicyEndpointKind; ref: string | null }> {
  const kind = kindRaw ?? 'any';

  if (typeof kind !== 'string' || !(INTERCONNECT_POLICY_ENDPOINT_KINDS as readonly string[]).includes(kind)) {
    return { error: `${label} kind must be one of any, member, subnet, cidr` };
  }

  switch (kind) {
    case 'any':
      return { value: { kind: 'any', ref: null } };
    case 'member':
      return isUuid(refRaw) && context.memberIds.has(refRaw)
        ? { value: { kind: 'member', ref: refRaw } }
        : { error: `${label} member is not part of the network` };
    case 'subnet':
      return isUuid(refRaw) && context.subnetIds.has(refRaw)
        ? { value: { kind: 'subnet', ref: refRaw } }
        : { error: `${label} subnet is not part of the network` };

    default: {
      const parsed = parseCidr(refRaw);

      if (isValidationError(parsed)) return parsed;

      return parsed.value.prefixLength === 0
        ? { value: { kind: 'any', ref: null } }
        : { value: { kind: 'cidr', ref: parsed.value.cidr } };
    }
  }
}

/** One ordered policy rule (members and subnets must belong to the network). */
export function normalizePolicyRule(
  input: InterconnectPolicyRuleInput,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): ValidationResult<InterconnectPolicyRuleSpec> {
  const action = input.action;
  const protocol = input.protocol ?? 'any';

  if (typeof action !== 'string' || !(INTERCONNECT_POLICY_ACTIONS as readonly string[]).includes(action)) {
    return { error: 'action must be one of allow, deny' };
  }

  if (typeof protocol !== 'string' || !(INTERCONNECT_POLICY_PROTOCOLS as readonly string[]).includes(protocol)) {
    return { error: 'protocol must be one of any, tcp, udp, icmp' };
  }

  const ports = parsePortRange(input.port);

  if (isValidationError(ports)) return ports;

  if (ports.value && protocol !== 'tcp' && protocol !== 'udp') {
    return { error: 'Ports need the protocol tcp or udp' };
  }

  const source = normalizeEndpoint(input.sourceKind, input.sourceRef, context, 'Source');

  if (isValidationError(source)) return source;

  const destination = normalizeEndpoint(input.destinationKind, input.destinationRef, context, 'Destination');

  if (isValidationError(destination)) return destination;

  const comment = validateComment(input.comment);

  if (isValidationError(comment)) return comment;

  return {
    value: {
      action: action as InterconnectPolicyAction,
      protocol: protocol as InterconnectPolicyProtocol,
      portFrom: ports.value?.from ?? null,
      portTo: ports.value?.to ?? null,
      sourceKind: source.value.kind,
      sourceRef: source.value.ref,
      destinationKind: destination.value.kind,
      destinationRef: destination.value.ref,
      comment: comment.value,
    },
  };
}

/** The whole ordered policy of a network (replace semantics). */
export function normalizePolicyRules(
  input: unknown,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): ValidationResult<InterconnectPolicyRuleSpec[]> {
  if (!Array.isArray(input)) return { error: 'Rules must be a list' };

  if (input.length > MAX_INTERCONNECT_POLICY_RULES) {
    return { error: `At most ${MAX_INTERCONNECT_POLICY_RULES} rules are allowed` };
  }

  const rules: InterconnectPolicyRuleSpec[] = [];

  for (const [index, entry] of input.entries()) {
    if (!entry || typeof entry !== 'object') return { error: `Rule ${index + 1}: invalid rule` };

    const rule = normalizePolicyRule(entry as InterconnectPolicyRuleInput, context);

    if (isValidationError(rule)) return { error: `Rule ${index + 1}: ${rule.error}` };

    rules.push(rule.value);
  }

  return { value: rules };
}
