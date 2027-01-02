import { Injectable, computed, inject, signal } from '@angular/core';
import { composeLayerOverlay, type JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

import type { AgentEgressStatusDto } from '../../types/configuration.types';
import { isPlainObject } from '../../utils/config-path.utils';
import {
  draftEgressPolicy,
  draftMessageFilterRules,
  editorLayerSource,
  nextMessageFilterRuleName,
  parseDestinationList,
  testEgressDestination,
  testMessageFilters,
} from '../../utils/security-policy.utils';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { ListsStore } from '../configuration-editor/lists.store';

/** Web traffic and message filters of the draft, with what the levels above say, and a way to try them. */
@Injectable()
export class SecurityPolicyStore {
  private readonly context = inject(EditorContextStore);
  private readonly draft = inject(DraftStore);
  private readonly lists = inject(ListsStore);

  /** Egress guard status of the environment (agent layer only). */
  readonly egressStatus = signal<AgentEgressStatusDto | null>(null);
  readonly egressTestInput = signal('');
  readonly messageFilterTestInput = signal('');
  readonly messageFilterTestDirection = signal<'incoming' | 'outgoing'>('incoming');

  readonly egressTestResult = computed(() => testEgressDestination(this.draftEgress(), this.egressTestInput()));

  readonly inheritedMessageFilters = computed(() =>
    this.draftMessageFilters().filter((rule) => rule.source !== this.policyLayerSource()),
  );

  readonly messageFilterRuleEntries = computed(() => this.lists.ruleEntries('message_filters'));

  readonly egressNetworkRuleEntries = computed(() => this.lists.ruleEntries('egress.network_allow'));

  readonly messageFilterTestResult = computed(() => {
    const message = this.messageFilterTestInput();

    return message ? testMessageFilters(this.draftMessageFilters(), message, this.messageFilterTestDirection()) : null;
  });

  private readonly policyLayerSource = computed(() => editorLayerSource(this.context.layer()));

  /** Composed draft (config + overrides) of this layer, used by the policy testers. */
  private readonly composedDraft = computed(() => composeLayerOverlay(this.draft.config(), this.draft.overrides()));

  private readonly draftEgress = computed(() =>
    draftEgressPolicy(this.draft.platformPolicy(), this.context.layer(), this.composedDraft()),
  );

  private readonly draftMessageFilters = computed(() =>
    draftMessageFilterRules(this.draft.platformPolicy(), this.context.layer(), this.composedDraft()),
  );

  /** Inherited (read-only) entries of an egress list from higher layers. */
  inheritedEgressItems(list: 'allow_hosts' | 'deny_hosts' | 'deny_url_patterns'): string[] {
    return this.draft.inheritedItems(`/egress/${list}`).filter((item): item is string => typeof item === 'string');
  }

  /** Inherited (read-only) network exceptions from higher layers. */
  inheritedEgressNetworkRules(): JsonObject[] {
    return this.draft.inheritedItems('/egress/network_allow').filter(isPlainObject);
  }

  /** Effective value of an egress scalar with its source (shown as a hint next to the local control). */
  egressScalarHint(key: 'mode' | 'blockPrivateNetworks' | 'blockIpLiterals' | 'logAllowed'): {
    value: string;
    source: string | null;
  } {
    const policy = this.draftEgress();

    return { value: String(policy[key]), source: policy.scalarSources[key] };
  }

  /** Tri-state select value for egress booleans (`''` = inherit / default). */
  egressBooleanSelectValue(key: 'block_private_networks' | 'block_ip_literals' | 'log_allowed'): string {
    const value = this.draft.getDisplayPath(`egress.${key}`);

    return value === true ? 'true' : value === false ? 'false' : '';
  }

  setEgressBoolean(key: 'block_private_networks' | 'block_ip_literals' | 'log_allowed', value: string): void {
    if (this.draft.isLocked(`/egress/${key}`)) {
      return;
    }

    this.draft.patchPath(`egress.${key}`, value === 'true' ? true : value === 'false' ? false : undefined);
  }

  setEgressMode(value: string): void {
    if (this.draft.isLocked('/egress/mode')) {
      return;
    }

    this.draft.patchPath('egress.mode', value ? value : undefined);
  }

  addEgressNetworkRule(): void {
    if (this.draft.isLocked('/egress/network_allow')) {
      return;
    }

    this.draft.patchPath('egress.network_allow', [
      ...this.draft.objectArray('egress.network_allow'),
      { protocol: 'tcp', ports: '22', destinations: [] },
    ]);
  }

  egressNetworkDestinations(rule: JsonObject): string {
    return Array.isArray(rule['destinations']) ? (rule['destinations'] as unknown[]).map(String).join(', ') : '';
  }

  updateEgressNetworkDestinations(index: number, value: string): void {
    if (this.draft.isPathMutationLocked('egress.network_allow')) {
      return;
    }

    const rules = this.draft.objectArray('egress.network_allow').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['destinations'] = parseDestinationList(value);
    this.draft.patchPath('egress.network_allow', rules);
  }

  addMessageFilterRule(): void {
    if (this.draft.isLocked('/message_filters')) {
      return;
    }

    const current = this.draft.objectArray('message_filters');

    this.draft.patchPath('message_filters', [
      ...current,
      {
        name: nextMessageFilterRuleName(current),
        pattern: '',
        flags: 'gi',
        direction: 'bidirectional',
        action: 'flag',
        enabled: true,
      },
    ]);
  }

  updateMessageFilterAction(index: number, action: string): void {
    if (this.draft.isPathMutationLocked('message_filters')) {
      return;
    }

    const rules = this.draft.objectArray('message_filters').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['action'] = action;

    if (action === 'replace') {
      rules[index]['replacement'] = typeof rules[index]['replacement'] === 'string' ? rules[index]['replacement'] : '';
    } else {
      delete rules[index]['replacement'];
    }

    this.draft.patchPath('message_filters', rules);
  }

  setMessageFilterEnabled(index: number, enabled: boolean): void {
    if (this.draft.isPathMutationLocked('message_filters')) {
      return;
    }

    const rules = this.draft.objectArray('message_filters').map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index]['enabled'] = enabled;
    this.draft.patchPath('message_filters', rules);
  }
}
