import type { NetworkRouteForm, NetworkRuleForm } from '../types/network-manager-tab.types';
import type { NetworkFirewallRuleInput, NetworkRouteInput } from '../types/network-manager.types';

import { looksLikeAddress, looksLikePort } from './network-inputs.utils';
import { hasPort } from './network-preset-forms.utils';

const MAX_COMMENT_LENGTH = 64;

export function emptyRuleForm(): NetworkRuleForm {
  return {
    action: 'allow',
    protocol: 'tcp',
    port: '',
    source: '',
    family: 'both',
    comment: '',
    inInterface: '',
    destination: '',
  };
}

export function isRuleFormValid(form: NetworkRuleForm, interfaces: readonly string[]): boolean {
  return (
    looksLikePort(form.port) &&
    (hasPort(form) || !form.port.trim()) &&
    (!form.source.trim() || looksLikeAddress(form.source)) &&
    (!form.destination.trim() || looksLikeAddress(form.destination)) &&
    (!form.inInterface || interfaces.includes(form.inInterface)) &&
    form.comment.length <= MAX_COMMENT_LENGTH
  );
}

/** The family follows from an address, so it is only sent without one. */
export function ruleInput(form: NetworkRuleForm, isInterfaceSupported: boolean): NetworkFirewallRuleInput {
  const [port, source, destination, comment] = [form.port, form.source, form.destination, form.comment].map((value) =>
    value.trim(),
  );

  return {
    action: form.action,
    protocol: form.protocol,
    ...(hasPort(form) && port ? { port } : {}),
    ...(source || destination ? {} : { family: form.family }),
    ...(source ? { source } : {}),
    ...(destination ? { destination } : {}),
    ...(form.inInterface && isInterfaceSupported ? { inInterface: form.inInterface } : {}),
    ...(comment ? { comment } : {}),
  };
}

export function emptyRouteForm(): NetworkRouteForm {
  return { destination: '', gateway: '', interface: '', metric: '' };
}

export function isRouteFormValid(form: NetworkRouteForm): boolean {
  const gateway = form.gateway.trim();
  const metric = form.metric.trim();

  return (
    looksLikeAddress(form.destination) &&
    (!!gateway || !!form.interface) &&
    (!gateway || looksLikeAddress(gateway)) &&
    (!metric || /^\d{1,10}$/.test(metric))
  );
}

export function routeInput(form: NetworkRouteForm): NetworkRouteInput {
  const gateway = form.gateway.trim();
  const metric = form.metric.trim();

  return {
    destination: form.destination.trim(),
    ...(gateway ? { gateway } : {}),
    ...(form.interface ? { interface: form.interface } : {}),
    ...(metric ? { metric: Number(metric) } : {}),
  };
}
