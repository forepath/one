import {
  type NetworkFirewallBackend,
  type NetworkHostState,
  ruleChain,
  type UfwStatusRule,
} from '@decabill/network-manager-api';

import type { NetworkFirewallRuleDto } from '../dto/network-overview.dto';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import type { ManagedRuleRow } from '../types/network-overview.types';

import { ufwInterfaceName } from './detect/detect-firewall.utils';
import { buildFirewalldRichRules, describeFirewalldRule, firewalldRuleKind } from './firewall/firewalld.utils';
import { buildNftRule } from './firewall/nftables.utils';
import { formatRulePort } from './firewall/protected-ports.utils';

/**
 * Backend whose rules are listed and managed: the active firewall, else (firewall off) the one that already holds
 * Decabill rules, else the distribution default. Null when none of them is installed.
 */
export function resolveRulesBackend(
  state: Pick<NetworkHostState, 'activeBackend' | 'defaultBackend' | 'backends'>,
  managed: readonly Pick<ManagedRuleRow, 'backend'>[],
): NetworkFirewallBackend | null {
  if (state.activeBackend) return state.activeBackend;

  const installed = (name: string): boolean => state.backends.some((backend): boolean => backend.name === name);
  const staged = [...managed].reverse().find((row) => installed(row.backend));

  if (staged) return staged.backend as NetworkFirewallBackend;

  return installed(state.defaultBackend) ? state.defaultBackend : null;
}

/**
 * Firewall rules of `backend` (see {@link resolveRulesBackend}): Decabill rules (managed) merged with the host's own
 * rules (read-only). While that firewall is off its stored rules are listed (`ufw show added`, the permanent firewalld
 * configuration, the Decabill nftables file) with `inEffect: false`.
 */
export function buildFirewallRuleList(
  state: NetworkHostState,
  managed: readonly ManagedRuleRow[],
  rulesBackend: NetworkFirewallBackend | null = state.activeBackend,
): NetworkFirewallRuleDto[] {
  const inEffect = !!rulesBackend && rulesBackend === state.activeBackend;

  return listRules(state, managed, rulesBackend, inEffect).map((rule) => ({ ...rule, inEffect }));
}

function listRules(
  state: NetworkHostState,
  managed: readonly ManagedRuleRow[],
  backend: NetworkFirewallBackend | null,
  inEffect: boolean,
): Omit<NetworkFirewallRuleDto, 'inEffect'>[] {
  if (!backend) {
    return managed.map((row) => managedRuleDto(row, row.backend as NetworkFirewallBackend, false, ruleRaw(row)));
  }

  const own = managed.filter((row) => row.backend === backend);

  if (backend === 'ufw' && !inEffect) {
    const seen = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    state.ufwAdded.forEach((line, index) => {
      const tag = /decabill:([a-f0-9-]{36})/.exec(line.comment ?? '')?.[1];
      const row = tag ? own.find((candidate) => candidate.id === tag) : undefined;

      if (row) {
        seen.add(row.id);
        result.push(managedRuleDto(row, 'ufw', false, line.line));

        return;
      }

      result.push(
        nativeRule(`native-${index + 1}`, 'ufw', line.line, {
          action:
            line.action === 'deny'
              ? 'deny'
              : line.action === 'reject'
                ? 'reject'
                : line.action === 'limit'
                  ? 'limit'
                  : 'allow',
          protocol: line.protocol,
          port: line.port,
          source: line.source,
          comment: line.comment,
          chain: line.route ? 'forward' : 'input',
          inInterface: line.inInterface,
          outInterface: line.outInterface,
          destination: line.destination,
        }),
      );
    });

    for (const row of own) {
      if (!seen.has(row.id)) result.push(managedRuleDto(row, 'ufw', true, ruleRaw(row)));
    }

    return result;
  }

  if (backend === 'ufw') {
    const seen = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    for (const line of state.ufwRules) {
      const tag = /decabill:([a-f0-9-]{36})/.exec(line.comment ?? '')?.[1];
      const row = tag ? own.find((candidate) => candidate.id === tag) : undefined;

      if (row) {
        if (!seen.has(row.id)) {
          seen.add(row.id);
          result.push(managedRuleDto(row, 'ufw', false, ufwLineText(line)));
        }

        continue;
      }

      result.push(ufwNativeRule(line));
    }

    for (const row of own) {
      if (!seen.has(row.id)) result.push(managedRuleDto(row, 'ufw', true, ruleRaw(row)));
    }

    return result;
  }

  if (backend === 'firewalld') {
    const zone = inEffect ? state.firewalld : state.firewalldOffline;
    const hostRich = new Set((zone?.richRules ?? []).map(normalizeRich));
    const claimed = new Set<string>();
    const result: Omit<NetworkFirewallRuleDto, 'inEffect'>[] = [];

    for (const row of own) {
      const kind = firewalldRuleKind(row.spec);
      const raw = describeFirewalldRule(row.spec).join('\n');

      if (kind === 'zone-interface') {
        const present = (state.firewalldDecabill.zone?.interfaces ?? []).includes(row.spec.inInterface ?? '');

        result.push(managedRuleDto(row, 'firewalld', !present, raw));
        continue;
      }

      if (kind === 'forward-out' || kind === 'forward-in') {
        const policy =
          kind === 'forward-out' ? state.firewalldDecabill.forwardPolicy : state.firewalldDecabill.reversePolicy;
        const policyRich = new Set((policy?.richRules ?? []).map(normalizeRich));
        const present = buildFirewalldRichRules(row.spec).every((rule) => policyRich.has(normalizeRich(rule)));

        result.push(managedRuleDto(row, 'firewalld', !present, raw));
        continue;
      }

      const rich = buildFirewalldRichRules(row.spec).map(normalizeRich);
      const present = rich.every((rule) => hostRich.has(rule));

      rich.forEach((rule) => claimed.add(rule));
      result.push(managedRuleDto(row, 'firewalld', !present, rich.join('\n')));
    }

    (zone?.services ?? []).forEach((service, index) =>
      result.push(nativeRule(`native-service-${index}`, 'firewalld', `service ${service}`, { comment: service })),
    );
    (zone?.ports ?? []).forEach((portSpec, index) => {
      const [port, protocol] = portSpec.split('/');

      result.push(
        nativeRule(`native-port-${index}`, 'firewalld', `port ${portSpec}`, {
          port: port.replace(':', '-'),
          protocol: protocol === 'udp' ? 'udp' : 'tcp',
        }),
      );
    });
    (zone?.richRules ?? []).forEach((rich, index) => {
      if (!claimed.has(normalizeRich(rich))) result.push(firewalldNativeRich(`native-rich-${index}`, rich));
    });

    return result;
  }

  const present = new Set(inEffect ? state.nftDecabillRuleIds : state.nftFileRuleIds);
  const protectedRule = nativeRule('protected', 'nftables', 'tcp dport { protected ports } accept', {
    comment: 'SSH / node agent',
  });

  protectedRule.protected = true;

  return [
    protectedRule,
    ...own.map((row) => managedRuleDto(row, 'nftables', !present.has(row.id), buildNftRule(row.spec, row.id))),
  ];
}

function managedRuleDto(
  row: ManagedRuleRow,
  backend: NetworkFirewallBackend,
  missing: boolean,
  raw: string,
): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const chain = ruleChain(row.spec);

  return {
    id: row.id,
    managed: true,
    protected: row.isProtected,
    backend,
    direction: chain === 'forward' ? 'forward' : 'in',
    chain,
    action: row.spec.action,
    protocol: row.spec.protocol,
    port: formatRulePort(row.spec),
    source: row.spec.source,
    destination: row.spec.destination ?? null,
    inInterface: row.spec.inInterface ?? null,
    outInterface: row.spec.outInterface ?? null,
    family: row.spec.family,
    comment: row.spec.comment || null,
    raw,
    missing,
    owner: row.owner ?? null,
  };
}

function ruleRaw(row: ManagedRuleRow): string {
  return row.backend === 'firewalld' ? describeFirewalldRule(row.spec).join('\n') : buildNftRule(row.spec, null);
}

function nativeRule(
  id: string,
  backend: NetworkFirewallBackend,
  raw: string,
  values: Partial<
    Pick<
      NetworkFirewallRuleDto,
      | 'action'
      | 'protocol'
      | 'port'
      | 'source'
      | 'family'
      | 'comment'
      | 'chain'
      | 'inInterface'
      | 'outInterface'
      | 'destination'
    >
  > = {},
): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const chain = values.chain ?? 'input';

  return {
    id,
    managed: false,
    protected: false,
    backend,
    direction: chain === 'forward' ? 'forward' : 'in',
    chain,
    action: values.action ?? 'allow',
    protocol: values.protocol ?? 'any',
    port: values.port ?? null,
    source: values.source ?? null,
    destination: values.destination ?? null,
    inInterface: values.inInterface ?? null,
    outInterface: values.outInterface ?? null,
    family: values.family ?? 'both',
    comment: values.comment ?? null,
    raw,
    missing: false,
    owner: null,
  };
}

function ufwLineText(line: UfwStatusRule): string {
  return `${line.to}  ${line.action} ${line.direction}  ${line.from}`.replace(/\s+/g, ' ').trim();
}

/** `Anywhere on dic-+` / `22/tcp on eth1` of `ufw status numbered`: the value and the interface. */
function splitUfwInterface(value: string): { value: string; iface: string | null } {
  const match = /^(.*?)\s+on\s+(\S+)$/.exec(value);

  return match ? { value: match[1].trim(), iface: ufwInterfaceName(match[2]) } : { value, iface: null };
}

function ufwNativeRule(line: UfwStatusRule): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const toSide = splitUfwInterface(line.to.replace(/\s*\(v6\)/, '').trim());
  const fromSide = splitUfwInterface(line.from.replace(/\s*\(v6\)/, '').trim());
  const to = toSide.value;
  const match = /^(\d+(?:[:,]\d+)*)(?:\/(tcp|udp))?/.exec(to);
  const from = fromSide.value;
  const forward = line.direction === 'FWD';

  return nativeRule(`native-${line.number}`, 'ufw', ufwLineText(line), {
    action:
      line.action === 'DENY'
        ? 'deny'
        : line.action === 'REJECT'
          ? 'reject'
          : line.action === 'LIMIT'
            ? 'limit'
            : 'allow',
    protocol: match?.[2] === 'udp' ? 'udp' : match?.[2] === 'tcp' ? 'tcp' : 'any',
    port: match ? match[1].replace(':', '-') : null,
    source: /^Anywhere/i.test(from) ? null : from,
    family: line.v6 ? 'ipv6' : 'both',
    comment: line.comment,
    chain: forward ? 'forward' : 'input',
    // ufw prints the incoming interface on the `To` side of input rules, on the `From` side of route rules.
    inInterface: forward ? fromSide.iface : toSide.iface,
    outInterface: forward ? toSide.iface : null,
  });
}

function firewalldNativeRich(id: string, rich: string): Omit<NetworkFirewallRuleDto, 'inEffect'> {
  const action = /\breject\b/.test(rich) ? 'reject' : /\bdrop\b/.test(rich) ? 'deny' : 'allow';
  const port = /port port="([^"]+)"/.exec(rich)?.[1] ?? null;
  const protocol =
    /protocol="(tcp|udp)"/.exec(rich)?.[1] ??
    (/protocol value="(ipv6-)?icmp"/.test(rich) ? 'icmp' : (/protocol value="(gre|esp)"/.exec(rich)?.[1] ?? 'any'));
  const source = /source address="([^"]+)"/.exec(rich)?.[1] ?? null;
  const family = /family="ipv6"/.test(rich) ? 'ipv6' : /family="ipv4"/.test(rich) ? 'ipv4' : 'both';

  return nativeRule(id, 'firewalld', rich, {
    action,
    port,
    protocol: protocol as NetworkFirewallRuleDto['protocol'],
    source,
    family,
  });
}

function normalizeRich(rich: string): string {
  return rich.replace(/\s+/g, ' ').trim();
}

export function toRuleRow(row: NetworkManagerRuleEntity): ManagedRuleRow {
  return { id: row.id, backend: row.backend, spec: row.spec, isProtected: row.isProtected };
}
