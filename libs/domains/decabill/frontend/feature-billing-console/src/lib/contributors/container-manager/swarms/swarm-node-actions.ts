import type { FpcMenuItem } from '@forepath/shared/frontend/ui-components';

import { isDemoting, isFormerManager, serverName } from './container-swarms.labels';
import type { Swarm, SwarmNode } from './container-swarms.types';

/** `remove`: without the server, which does not answer. `removeFormer`: the same for a manager from before a recovery. */
export type NodeAction = 'promote' | 'demote' | 'drain' | 'activate' | 'leave' | 'remove' | 'removeFormer';

export interface NodeQuestion {
  action: NodeAction;
  title: string;
  message: string;
  danger: boolean;
}

type SwarmFacts = Pick<Swarm, 'managerCount' | 'nodeCount' | 'state'> & { nodes?: readonly SwarmNode[] };

function titles(): Record<NodeAction, string> {
  return {
    promote: $localize`:@@featureContainerSwarm-promote:Make manager`,
    demote: $localize`:@@featureContainerSwarm-demote:Make worker`,
    drain: $localize`:@@featureContainerSwarm-drain:Drain server`,
    activate: $localize`:@@featureContainerSwarm-activate:Let server take containers`,
    leave: $localize`:@@featureContainerSwarm-leave:Leave swarm`,
    remove: $localize`:@@featureContainerSwarm-forceRemove:Remove without the server`,
    removeFormer: $localize`:@@featureContainerSwarm-removeFormer:Remove former manager`,
  };
}

const JOINED: ReadonlySet<string> = new Set(['ready', 'unreachable', 'leaving', 'failed']);

/** The server is part of the running swarm, not only assigned to it. */
function joined(node: SwarmNode): boolean {
  return JOINED.has(node.state) && node.joinedAt !== null;
}

/** The managers that stay could not decide any more: some are off, or are just being made workers. */
function costsMajority(node: SwarmNode, { nodes = [] }: SwarmFacts): boolean {
  const managers = nodes.filter((entry) => entry.actualRole === 'manager' && !isFormerManager(entry));
  const others = managers.filter(({ id }) => id !== node.id);

  if (others.length === managers.length || others.length === 0) return false;

  return (
    others.filter((entry) => entry.state === 'ready' && !isDemoting(entry)).length < Math.floor(others.length / 2) + 1
  );
}

/** What can be done with a server of a swarm (swarm page and server tab). */
export function nodeMenu(node: SwarmNode, swarm: SwarmFacts): FpcMenuItem[] {
  if (swarm.state === 'dissolving' || swarm.state === 'recovering') return [];

  const labels = titles();
  const lastManager = node.role === 'manager' && swarm.managerCount <= 1 && swarm.nodeCount > 1;
  const lastManagerHint = lastManager
    ? $localize`:@@featureContainerSwarm-errorLastManager:This is the last manager. Make another server a manager first.`
    : costsMajority(node, swarm)
      ? $localize`:@@featureContainerSwarm-errorMajority:Without this manager, the others would have no majority. Wait until all managers answer and role changes are done.`
      : undefined;
  const needed = !!lastManagerHint;
  const running = joined(node);
  const down = node.role === 'manager' && running && node.state !== 'ready' && !!node.actualRole;
  const former = isFormerManager(node);
  const downHint = !down
    ? undefined
    : former
      ? $localize`:@@featureContainerSwarm-formerManagerHint:This manager is from before the recovery. It joins again on its own once it answers.`
      : $localize`:@@featureContainerSwarm-errorManagerDown:This manager does not answer. Wait until it is back, and remove it without the server only if it never comes back.`;
  const stuck = running && (node.state === 'unreachable' || node.state === 'failed' || node.state === 'leaving');

  return [
    ...(node.state === 'leaving'
      ? []
      : [
          node.role === 'manager'
            ? {
                id: 'demote',
                label: labels.demote,
                icon: 'arrow-down-circle',
                disabled: running && (needed || down),
                title: running ? (lastManagerHint ?? downHint) : undefined,
              }
            : { id: 'promote', label: labels.promote, icon: 'arrow-up-circle' },
          node.availability === 'active'
            ? { id: 'drain', label: labels.drain, icon: 'pause-circle' }
            : { id: 'activate', label: labels.activate, icon: 'play-circle' },
          {
            id: 'leave',
            label: labels.leave,
            icon: 'box-arrow-left',
            danger: true,
            dividerBefore: true,
            disabled: running && (needed || down),
            title: running ? (lastManagerHint ?? downHint) : undefined,
          },
        ]),
    ...(stuck
      ? [
          {
            id: former ? 'removeFormer' : 'remove',
            label: former ? labels.removeFormer : labels.remove,
            icon: 'trash',
            danger: true,
            dividerBefore: node.state === 'leaving',
            disabled: needed,
            title: lastManagerHint,
          },
        ]
      : []),
  ];
}

/** Question before an action that moves containers or weakens the swarm; null: runs at once. */
export function askNodeAction(node: SwarmNode, action: NodeAction, swarm: SwarmFacts): NodeQuestion | null {
  const name = serverName(node);
  const title = titles()[action];
  const losesManager = node.role === 'manager' && joined(node) && swarm.managerCount === 2;
  const risk = losesManager
    ? ` ${$localize`:@@featureContainerSwarm-oneManagerLeft:Only one manager is left then: if it fails, nothing can be changed.`}`
    : '';

  if (!joined(node) && action !== 'remove' && action !== 'removeFormer') return null;

  switch (action) {
    case 'promote':
    case 'activate':
      return null;
    case 'demote':
      return risk ? { action, title, message: risk.trim(), danger: false } : null;
    case 'drain':
      return {
        action,
        title,
        message: $localize`:@@featureContainerSwarm-drainText:The containers of ${name}:server: move to other servers and it takes no new ones. Services with local data stop until it takes containers again.`,
        danger: false,
      };
    case 'leave':
      return {
        action,
        title,
        message: `${$localize`:@@featureContainerSwarm-leaveText:The containers of ${name}:server: move to other servers, then it leaves the swarm. Services with local data stop, and their data stays on it.`}${risk}`,
        danger: true,
      };
    case 'remove':
      return {
        action,
        title,
        message: $localize`:@@featureContainerSwarm-forceRemoveText:${name}:server: does not answer. It is removed from the swarm without cleaning it up and keeps its part of the swarm. Only do this when it does not come back.`,
        danger: true,
      };
    case 'removeFormer':
      return {
        action,
        title,
        message: $localize`:@@featureContainerSwarm-removeFormerText:${name}:server: is a manager from before the recovery and joins again on its own once it answers. If you remove it now and it comes back, it can go on as a second swarm together with other former managers: the same services then run twice, and Decabill cannot stop them. Only do this when the server was deleted or installed anew.`,
        danger: true,
      };
  }
}
