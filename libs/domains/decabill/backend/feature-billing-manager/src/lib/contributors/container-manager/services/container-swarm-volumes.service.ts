import { Injectable } from '@nestjs/common';

import {
  SWARM_NOTICE_VOLUME_MISSING,
  SWARM_NOTICE_VOLUME_OUTDATED,
  SWARM_NOTICE_VOLUME_WAITING,
  SWARM_VOLUME_NODE_LABEL_PREFIX,
  type SwarmVolumeReason,
  type SwarmVolumeState,
} from '../constants/container-swarm-volumes.constants';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../entities/container-swarm-volume-copy.entity';
import {
  type ContainerSwarmVolumeEntity,
  foundData,
  type SwarmVolumeCandidate,
  uncheckedServers,
} from '../entities/container-swarm-volume.entity';
import {
  ContainerSwarmVolumesRepository,
  type SwarmVolumeCopyPatch,
  type SwarmVolumePatch,
} from '../repositories/container-swarm-volumes.repository';
import { volumeNodeLabel } from '../utils/container-compose-storage.utils';
import { brokenConstraint, rulesOf } from '../utils/container-swarm-volume-plan.utils';
import { type SwarmVolumeStatus, swarmVolumeLabelsScript } from '../utils/container-swarm-volume-scripts.utils';

import { ContainerSwarmEventsService } from './container-swarm-events.service';
import { ContainerSwarmServersService, runOnServer, type SwarmServer } from './container-swarm-servers.service';
import {
  ABANDONED_COPY,
  ContainerSwarmVolumeHostsService,
  type HostFailure,
  isJoined,
  joinedServers,
  serverLabel,
  type SwarmPass,
} from './container-swarm-volume-hosts.service';

/** While data is copied, or an old container still stops. */
const FOLLOW_UP_MS = 5_000;
/** While a large folder is deleted. */
const DELETION_LOOK_MS = 30_000;

type Row = ContainerSwarmVolumeEntity;
type Copy = ContainerSwarmVolumeCopyEntity;
type Status = Map<string, SwarmVolumeStatus> | 'unreachable' | 'no_guard';

/** Volumes of a swarm, their directories, and what the servers said about them in this pass. */
export interface SwarmVolumesView {
  rows: Row[];
  copies: Copy[];
  /** By server; missing: not asked. */
  status: Map<string, Status>;
  /** Labels on the servers, as far as this pass changed them. */
  labels: Map<string, Set<string>>;
}

interface Situation {
  state: SwarmVolumeState;
  reason: SwarmVolumeReason | null;
}

const NOTICES = {
  waiting: SWARM_NOTICE_VOLUME_WAITING,
  missing: SWARM_NOTICE_VOLUME_MISSING,
  outdated: SWARM_NOTICE_VOLUME_OUTDATED,
} as const;
/** The most important state of a volume with several directories. */
const BY_WEIGHT: readonly SwarmVolumeState[] = ['missing', 'outdated', 'failed', 'waiting', 'ready'];

/**
 * Keeps the volumes of a swarm where their data is: compares the directories on the servers with what was seen before,
 * does what the customer decided, and pins with node labels. A label is only set for a directory the server confirmed.
 */
@Injectable()
export class ContainerSwarmVolumesService {
  constructor(
    private readonly volumes: ContainerSwarmVolumesRepository,
    private readonly hosts: ContainerSwarmVolumeHostsService,
    private readonly servers: ContainerSwarmServersService,
    private readonly events: ContainerSwarmEventsService,
  ) {}

  /** One pass, before stacks are deployed. `next`: milliseconds until another look is worth it. */
  async sync(pass: SwarmPass): Promise<{ view: SwarmVolumesView; next: number | null }> {
    const rows = await this.volumes.findBySwarmId(pass.swarm.id);
    const copies = await this.volumes.findCopies(rows.map(({ id }) => id));
    const view: SwarmVolumesView = { rows, copies, status: new Map(), labels: currentLabels(pass) };
    let next: number | null = null;

    await this.ask(pass, view);

    next = await this.finishDeletions(pass, view);

    for (const copy of copies) await this.compare(pass, view, copy);

    for (const row of rows) {
      const wait = await this.work(pass, view, row);

      if (wait !== null) next = Math.min(next ?? wait, wait);
    }

    await this.pin(pass, view);
    await this.report(pass, view);

    return { view, next };
  }

  /** The server is no longer part of the swarm: its notices end (the volume itself shows where its data is). */
  forgetNode(node: Pick<ContainerSwarmNodeEntity, 'subscriptionId' | 'itemId'>): void {
    for (const code of Object.values(NOTICES)) {
      this.events.resolve({ subscriptionId: node.subscriptionId, itemId: node.itemId }, code);
    }
  }

  // ---- deletions that take long ----

  /** Large folders are deleted in the background: the entry ends once a server confirmed that nothing is left. */
  private async finishDeletions(pass: SwarmPass, view: SwarmVolumesView): Promise<number | null> {
    const open = view.copies.filter(({ state }) => state === 'deleting');
    const absent = open.some(({ itemId }) => !pass.servers.get(itemId));
    // Also on servers that left the swarm.
    const servers = new Map([
      ...(absent ? await this.servers.findByUser(pass.swarm.userId) : []).map((server): [string, SwarmServer] => [
        server.item.id,
        server,
      ]),
      ...pass.servers,
    ]);
    const gone = await this.servers.findDeleted(
      pass.swarm.userId,
      open.map(({ itemId }) => itemId).filter((itemId) => !servers.get(itemId)),
    );
    let next: number | null = null;

    for (const copy of open) {
      const row = view.rows.find(({ id }) => id === copy.volumeId);
      const server = servers.get(copy.itemId);
      const state = gone.has(copy.itemId) ? 'done' : server ? await this.hosts.deletion(server, copy.volumeId) : null;

      if (!row || !state || state === 'unreachable') continue;

      if (state === 'deleting') {
        next = DELETION_LOOK_MS;
      } else if (state === 'done') {
        await this.volumes.deleteCopy(copy.id);
        view.copies.splice(view.copies.indexOf(copy), 1);
        await this.happened(pass, row, 'volume.deleted', copy.itemId);
      } else {
        // Shown as it is on the server from now on; deleting it can be asked for again.
        await this.patchCopy(copy, {
          state: !row.placedAt ? 'creating' : copy.itemId === row.itemId || row.perServer ? 'ready' : 'retired',
        });

        // What else was decided meanwhile, like a move, goes on.
        if (row.decision?.action === 'delete') await this.patch(row, { decision: null, reason: null });

        await this.happened(pass, row, 'volume.deleted', copy.itemId, 'The server could not delete all of it');
      }
    }

    for (const row of view.rows.filter(({ decision }) => decision?.action === 'delete')) {
      const left = view.copies.filter(({ volumeId }) => volumeId === row.id);

      if (left.some(({ state }) => state === 'deleting')) continue;

      if (left.length > 0 || row.users.length > 0) {
        // Interrupted: while a request deletes something, there is no pass.
        await this.patch(row, { decision: null });
      } else {
        await this.volumes.delete(row.id);
        view.rows.splice(view.rows.indexOf(row), 1);
      }
    }

    return next;
  }

  // ---- what the servers say ----

  private async ask(pass: SwarmPass, view: SwarmVolumesView): Promise<void> {
    const wanted = new Set(view.copies.map(({ itemId }) => itemId));

    await Promise.all(
      joinedServers(pass)
        .filter(({ node }) => wanted.has(node.itemId))
        .map(async ({ node, server }) => {
          view.status.set(node.itemId, await this.hosts.status(server));
        }),
    );
  }

  /** Compares one directory with what was known about it. */
  private async compare(pass: SwarmPass, view: SwarmVolumesView, copy: Copy): Promise<void> {
    const row = view.rows.find(({ id }) => id === copy.volumeId);
    const status = view.status.get(copy.itemId);
    const server = pass.servers.get(copy.itemId);

    if (!row || !server || !(status instanceof Map) || row.kind === 'plugin') return;

    if (copy.state === 'creating' || copy.state === 'deleting') return;

    const seen = status.get(copy.volumeId);

    // Moved away: whatever comes back with the server stays locked.
    if (copy.state === 'retired') {
      if (seen && !(seen.held && copy.held)) await this.retire(server, copy, row);

      return;
    }

    if (!seen || seen.state === 'missing' || seen.state === 'empty') {
      if (copy.state !== 'missing') await this.patchCopy(copy, { state: 'missing' });

      return;
    }

    if (seen.state === 'restoring') return;

    if (seen.count < copy.count || seen.held || copy.state === 'outdated') {
      await (seen.held
        ? this.patchCopy(copy, { state: 'outdated', held: true, seenAt: new Date() })
        : this.lock(pass, copy, row));

      return;
    }

    await this.patchCopy(copy, {
      state: 'ready',
      count: seen.count,
      used: seen.used,
      held: false,
      ...restoreOf(copy, seen),
      seenAt: new Date(),
    });
  }

  /**
   * Locks the copy a volume moved away from. `idle`: nothing uses it any more. Its counter is final then: whatever is
   * higher later was written by a restore.
   */
  private async retire(server: SwarmServer, copy: Copy, row: Row): Promise<'open' | 'in_use' | 'idle'> {
    const locked = !(await this.hosts.hold(server, row));
    const inspection = locked ? await this.hosts.inspect(server, row.id) : null;
    const idle = inspection?.users === 0;

    if (idle || copy.state === 'retired') {
      await this.patchCopy(copy, {
        state: 'retired',
        held: idle,
        ...(inspection ? { count: Math.max(copy.count, inspection.count) } : {}),
        seenAt: new Date(),
      });
    }

    return idle ? 'idle' : locked ? 'in_use' : 'open';
  }

  private async lock(pass: SwarmPass, copy: Copy, row: Row): Promise<void> {
    const server = pass.servers.get(copy.itemId);
    const locked = !!server && !(await this.hosts.hold(server, row));

    await this.patchCopy(copy, { state: 'outdated', held: locked, seenAt: new Date() });
  }

  // ---- what the customer decided ----

  private async work(pass: SwarmPass, view: SwarmVolumesView, row: Row): Promise<number | null> {
    const { decision } = row;

    if (decision?.action === 'take_over') return await this.takeOver(pass, view, row, decision);

    if (decision?.action === 'move') return await this.move(pass, view, row, decision);

    if (!row.placedAt || decision?.action === 'delete') return null;

    // The server reported the volume as locked in this pass: only the next one sets the pin.
    let next: number | null = null;

    if (decision?.action === 'accept') next = (await this.accept(pass, view, row, decision.itemIds)) ? 0 : null;
    else if (decision?.action === 'start_empty') await this.startEmpty(pass, view, row, decision.itemIds ?? []);

    if (row.perServer && !row.decision && row.users.length > 0) await this.placeOnNewServers(pass, view, row);

    return next;
  }

  /** `itemIds`: the servers the customer was shown; what happened on others since is another question. */
  private async accept(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    itemIds: readonly string[],
  ): Promise<boolean> {
    let open = false;
    let accepted = false;

    for (const copy of view.copies.filter(
      ({ volumeId, itemId, state }) => volumeId === row.id && state === 'outdated' && itemIds.includes(itemId),
    )) {
      // Left the swarm: what happens with its data is decided anew.
      if (!pass.nodes.some((node) => node.itemId === copy.itemId)) continue;

      const server = reachable(pass, view, copy.itemId);
      const result = server ? await this.hosts.accept(server, row, highest(view, row, copy.itemId)) : null;

      if (typeof result !== 'number') {
        open = true;
        continue;
      }

      await this.patchCopy(copy, { state: 'ready', count: result, held: false, seenAt: new Date() });
      await this.happened(pass, row, 'volume.accepted', copy.itemId);
      accepted = true;
    }

    if (!open) await this.patch(row, { decision: null });

    return accepted;
  }

  /** The data is gone for good, or belongs to nothing any more. */
  private async startEmpty(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    itemIds: readonly string[],
  ): Promise<void> {
    let open = false;

    for (const copy of view.copies.filter(
      ({ volumeId, itemId, state }) => volumeId === row.id && state === 'missing' && itemIds.includes(itemId),
    )) {
      if (!pass.nodes.some((node) => node.itemId === copy.itemId)) continue;

      const server = reachable(pass, view, copy.itemId);
      // Higher than ever before: if the old data turns up again, it is recognised as older.
      const count = highest(view, row, copy.itemId) + 1;
      const result = server ? await this.hosts.create(server, row, { startEmpty: true, count }) : null;

      if (typeof result !== 'number') {
        open = true;
        continue;
      }

      await this.patchCopy(copy, {
        state: 'ready',
        count: Math.max(count, result),
        used: false,
        held: false,
        restoredAt: null,
        backupAt: null,
        seenAt: new Date(),
      });
      await this.happened(pass, row, 'volume.started_empty', copy.itemId);
    }

    for (const itemId of new Set(row.candidates.map((entry) => entry.itemId))) {
      if (!itemIds.includes(itemId)) continue;

      const target = joinedServers(pass).find(({ node }) => node.itemId === itemId);

      if (!target || (await this.place(pass, view, row, target.node))) open = true;
    }

    if (open) return;

    await this.patch(row, {
      decision: null,
      candidates: row.candidates.filter(({ itemId }) => !itemIds.includes(itemId)),
    });
  }

  /** Servers that joined after a global service was started. */
  private async placeOnNewServers(pass: SwarmPass, view: SwarmVolumesView, row: Row): Promise<void> {
    const found: SwarmVolumeCandidate[] = [];
    const rules = rulesOf(row.users);

    for (const { node, server } of joinedServers(pass)) {
      const copy = copyOf(view, row, node.itemId);

      if ((copy && copy.state !== 'creating') || node.availability !== 'active' || brokenConstraint(rules, node)) {
        continue;
      }

      const data =
        row.kind === 'volume'
          ? await this.hosts.search(
              server,
              [row],
              view.rows.map(({ id }) => id),
            )
          : [];

      if (data === null) continue;

      if (data.length > 0) found.push(...data.map((entry) => candidate(node, server, entry)));
      else await this.place(pass, view, row, node);
    }

    if (found.length > 0 || row.candidates.length > 0) await this.patch(row, { candidates: found });
  }

  /** Creates the directory on a server. The row of the directory exists first, so an interrupted attempt is repeated. */
  async place(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    node: ContainerSwarmNodeEntity,
    options: { startEmpty?: boolean; fresh?: boolean } = {},
  ): Promise<HostFailure | null> {
    const server = pass.servers.get(node.itemId);

    if (!server) return { reason: null, unreachable: true, error: 'The server could not be reached' };

    let copy = copyOf(view, row, node.itemId);

    if (!copy) {
      copy = await this.volumes.createCopy({ volumeId: row.id, itemId: node.itemId });
      view.copies.push(copy);
    }

    const known = highest(view, row, node.itemId);
    const count = await this.hosts.create(server, row, { ...options, ...(known > 0 ? { count: known + 1 } : {}) });

    if (typeof count !== 'number') return count;

    await this.patchCopy(copy, { state: 'ready', count: Math.max(known, count), held: false, seenAt: new Date() });

    // Confirmed by the server a moment ago.
    if (!(view.status.get(node.itemId) instanceof Map)) view.status.set(node.itemId, new Map());

    (view.status.get(node.itemId) as Map<string, SwarmVolumeStatus>).set(row.id, {
      state: 'ready',
      count: copy.count,
      used: copy.used,
      held: false,
      restored: null,
    });
    await this.happened(pass, row, 'volume.created', node.itemId);

    return null;
  }

  /**
   * The customer went on without servers that could not be searched. Those that are back before the first start are
   * searched after all: data on them is another question.
   */
  async foundSince(pass: SwarmPass, view: SwarmVolumesView, row: Row): Promise<boolean> {
    const { decision } = row;

    if (row.placedAt || (decision?.action !== 'start_empty' && decision?.action !== 'take_over')) return false;

    const found: SwarmVolumeCandidate[] = [];
    const searched = new Set<string>();

    for (const { node, server } of joinedServers(pass)) {
      if (!decision.unchecked?.includes(node.itemId)) continue;

      const data = await this.hosts.search(
        server,
        [row],
        view.rows.map(({ id }) => id),
      );

      if (!data) continue;

      searched.add(node.itemId);
      found.push(...data.map((entry) => candidate(node, server, entry)));
    }

    if (searched.size === 0) return false;

    const candidates = [...row.candidates.filter(({ itemId }) => !searched.has(itemId)), ...found];

    if (found.length > 0) {
      await this.patch(row, { state: 'question', reason: 'found_data', candidates, decision: null });
      await this.happened(pass, row, 'volume.question', found[0]?.itemId ?? null, 'found_data');

      return true;
    }

    const unchecked = decision.unchecked?.filter((itemId) => !searched.has(itemId));

    await this.patch(row, { candidates, decision: { ...decision, unchecked } });

    return false;
  }

  private async takeOver(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    decision: Extract<Row['decision'], { action: 'take_over' }>,
  ): Promise<number | null> {
    const targets = row.perServer ? foundData(row.candidates) : [decision];
    let waiting = false;

    for (const { itemId, source } of targets) {
      const target = joinedServers(pass).find(({ node }) => node.itemId === itemId);

      if (!target) {
        waiting = true;
        continue;
      }

      if (copyOf(view, row, itemId)?.state === 'ready') continue;

      const state = await this.hosts.copyState(target.server, row, source);
      let failure: HostFailure | null = null;

      // Global services: every server is searched before the service starts there.
      if (!row.perServer && (state === 'none' || state === 'done') && (await this.foundSince(pass, view, row))) {
        return null;
      }

      if (state === 'done') {
        failure = await this.place(pass, view, row, target.node);
      } else {
        waiting = true;

        if (state === 'failed') {
          failure = { reason: 'copy_failed', unreachable: false, error: 'The data could not be copied' };
        } else if (state === 'none') {
          failure = await this.hosts.startCopy(target.server, row, source);
        }
      }

      if (failure && !failure.unreachable) {
        await this.patch(row, { state: 'failed', reason: failure.reason, decision: null });
        await this.happened(pass, row, 'volume.taken_over', itemId, failure.error);

        return null;
      }

      if (failure) waiting = true;
    }

    if (waiting) {
      if (row.state !== 'copying') await this.patch(row, { state: 'copying', reason: null });

      return FOLLOW_UP_MS;
    }

    await this.patch(row, {
      decision: null,
      candidates: [],
      state: 'ready',
      reason: null,
      placedAt: row.placedAt ?? new Date(),
    });
    await this.happened(pass, row, 'volume.taken_over', decision.itemId);

    return null;
  }

  /**
   * To another server: the pin goes first (which stops the containers), then the old directory is locked for good, then
   * the new one is opened. Interrupted anywhere, the service stays down.
   */
  private async move(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    decision: Extract<Row['decision'], { action: 'move' }>,
  ): Promise<number | null> {
    const target = joinedServers(pass).find(({ node }) => node.itemId === decision.itemId);
    const wait = async (reason: SwarmVolumeReason | null) => {
      if (row.state !== 'moving' || row.reason !== reason) await this.patch(row, { state: 'moving', reason });

      return FOLLOW_UP_MS;
    };

    if (!target) return await wait('server_down').then(() => null);

    for (const node of pass.nodes.filter(({ itemId }) => itemId !== decision.itemId)) {
      if (!(await this.label(pass, view, node, [], [row.id]))) return await wait(null);
    }

    const others = view.copies.filter(({ volumeId, itemId }) => volumeId === row.id && itemId !== decision.itemId);

    for (const copy of others.filter(({ state }) => state === 'creating')) await this.patchCopy(copy, ABANDONED_COPY);

    for (const copy of others.filter(({ state, held }) => state !== 'deleting' && (state !== 'retired' || !held))) {
      const server = pass.servers.get(copy.itemId);
      const result = server ? await this.retire(server, copy, row) : 'open';

      if (result === 'idle') continue;

      if (result === 'in_use') return await wait('still_in_use');

      if (decision.serverOff) {
        // Locked as soon as it is back.
        await this.patchCopy(copy, { state: 'retired', held: false });
      } else {
        // It does not answer any more, and nobody said that it is off: its container may still run.
        return await wait('still_in_use').then(() => null);
      }
    }

    const count = highest(view, row);
    const restored = decision.data === 'restored';
    let copy = copyOf(view, row, decision.itemId);

    // Known before anything is on the server.
    if (!copy) {
      copy = await this.volumes.createCopy({ volumeId: row.id, itemId: decision.itemId });
      view.copies.push(copy);
    }

    // The directory of a managed volume was restored there; paths of the customer only get their link.
    const created =
      restored && row.kind === 'volume'
        ? count
        : await this.hosts.create(target.server, row, { startEmpty: true, fresh: !restored, count: count + 1 });
    const accepted =
      restored && typeof created === 'number' ? await this.hosts.accept(target.server, row, count) : created;

    if (typeof accepted !== 'number') return await wait(accepted.reason).then(() => null);

    await this.patchCopy(copy, {
      state: 'ready',
      count: Math.max(count, accepted),
      used: restored,
      held: false,
      restoredAt: restored ? dateOf(decision.restoredAt) : null,
      backupAt: restored ? dateOf(decision.backupAt) : null,
      seenAt: new Date(),
    });
    await this.patch(row, {
      decision: null,
      itemId: decision.itemId,
      serverName: serverLabel(target.server),
      state: 'ready',
      reason: null,
      placedAt: row.placedAt ?? new Date(),
    });
    await this.happened(pass, row, 'volume.moved', decision.itemId);

    // Asked again in the next pass, which also sets the pin.
    return 0;
  }

  // ---- pins ----

  /** Labels of all servers: wrong ones go first, new ones only for directories that were confirmed in this pass. */
  async pin(pass: SwarmPass, view: SwarmVolumesView): Promise<boolean> {
    const blocked = new Set<string>();
    let complete = true;

    for (const node of pass.nodes.filter(({ dockerNodeId }) => dockerNodeId)) {
      const wrong = [...(view.labels.get(node.itemId) ?? [])].filter((id) => !mayStay(view, node, id));

      if (wrong.length > 0 && !(await this.label(pass, view, node, [], wrong))) {
        complete = false;

        for (const id of wrong) blocked.add(id);
      }
    }

    for (const node of pass.nodes.filter(isJoined)) {
      const present = view.labels.get(node.itemId) ?? new Set();
      const add = view.rows
        .filter((row) => !present.has(row.id) && !blocked.has(row.id) && mayStart(view, node, row))
        .map(({ id }) => id);

      if (add.length > 0 && !(await this.label(pass, view, node, add, []))) complete = false;
    }

    return complete;
  }

  private async label(
    pass: SwarmPass,
    view: SwarmVolumesView,
    node: ContainerSwarmNodeEntity,
    add: string[],
    remove: string[],
  ): Promise<boolean> {
    const present = view.labels.get(node.itemId) ?? new Set<string>();
    const gone = remove.filter((id) => present.has(id));

    if (!node.dockerNodeId || (add.length === 0 && gone.length === 0)) return true;

    const script = swarmVolumeLabelsScript(node.dockerNodeId, add, gone);

    if ((await runOnServer(this.servers, pass.manager.server, script)).code !== 0) return false;

    for (const id of gone) present.delete(id);

    for (const id of add) present.add(id);

    view.labels.set(node.itemId, present);

    return true;
  }

  // ---- state ----

  /** One state and one notice per volume, however often Swarm tries. */
  private async report(pass: SwarmPass, view: SwarmVolumesView): Promise<void> {
    const raised = new Map<string, { node: ContainerSwarmNodeEntity; code: string; rows: Row[]; fresh: boolean }>();

    for (const row of view.rows.filter(
      ({ placedAt, state, decision }) =>
        placedAt &&
        decision?.action !== 'delete' &&
        // Without a decision nobody goes on with it.
        !(decision && (state === 'copying' || state === 'moving')),
    )) {
      const before = row.state;
      const { state, reason, itemId } = this.situation(pass, view, row);

      if (state !== before || reason !== row.reason) {
        await this.patch(row, { state, reason });

        if (state !== before) await this.changed(pass, row, before);
      }

      const code = NOTICES[state as keyof typeof NOTICES];

      if (!code || row.users.length === 0 || reason === 'server_drained' || reason === 'restoring') continue;

      // The server may have left: then a manager stands for the swarm.
      const node = pass.nodes.find((entry) => entry.itemId === itemId) ?? pass.manager.node;
      const key = `${node.itemId}:${code}`;
      const entry = raised.get(key) ?? { node, code, rows: [], fresh: false };

      entry.rows.push(row);
      entry.fresh ||= state !== before;
      raised.set(key, entry);
    }

    for (const { node, code, rows, fresh } of raised.values()) if (fresh) this.notify(pass, node, code, rows);

    for (const node of pass.nodes) {
      for (const code of Object.values(NOTICES)) {
        if (!raised.has(`${node.itemId}:${code}`))
          this.events.resolve({ subscriptionId: node.subscriptionId, itemId: node.itemId }, code);
      }
    }
  }

  private situation(pass: SwarmPass, view: SwarmVolumesView, row: Row): Situation & { itemId: string | null } {
    if (row.candidates.length > 0 && !row.decision) {
      return { state: 'question', reason: 'found_data', itemId: row.itemId };
    }

    const copies = view.copies.filter(
      ({ volumeId, itemId, state }) =>
        volumeId === row.id &&
        !['retired', 'creating', 'deleting'].includes(state) &&
        (row.perServer || itemId === row.itemId),
    );
    const situations = copies
      .filter(({ itemId }) => !row.perServer || pass.nodes.some((node) => node.itemId === itemId))
      .map((copy) => ({ ...this.copySituation(pass, view, row, copy), itemId: copy.itemId }));
    const worst = BY_WEIGHT.flatMap((state) => situations.find((entry) => entry.state === state) ?? [])[0];

    return worst ?? { state: 'waiting', reason: 'server_left', itemId: row.itemId };
  }

  private copySituation(pass: SwarmPass, view: SwarmVolumesView, row: Row, copy: Copy): Situation {
    const node = pass.nodes.find(({ itemId }) => itemId === copy.itemId);
    const status = view.status.get(copy.itemId);
    const seen = status instanceof Map ? status.get(copy.volumeId) : undefined;

    if (copy.state === 'missing') {
      return { state: 'missing', reason: seen?.state === 'empty' ? 'folder_empty' : 'folder_missing' };
    }

    if (copy.state === 'outdated') return { state: 'outdated', reason: 'older_data' };

    if (!node?.dockerNodeId || node.state === 'leaving') return { state: 'waiting', reason: 'server_left' };

    if (node.state !== 'ready') return { state: 'waiting', reason: 'server_down' };

    if (node.availability === 'drain') return { state: 'waiting', reason: 'server_drained' };

    if (row.kind === 'plugin') return { state: 'ready', reason: null };

    if (status === 'no_guard') return { state: 'failed', reason: 'guard_missing' };

    if (seen?.state === 'restoring') return { state: 'waiting', reason: 'restoring' };

    if (seen?.state === 'name_taken') return { state: 'failed', reason: 'name_taken' };

    // In the swarm, but Decabill cannot look: nothing new is known.
    if (!seen && row.state !== 'waiting' && row.state !== 'planned') return { state: row.state, reason: row.reason };

    return { state: 'ready', reason: null };
  }

  private async changed(pass: SwarmPass, row: Row, before: SwarmVolumeState): Promise<void> {
    if (row.state === 'ready' && ['planned', 'copying', 'moving'].includes(before)) return;

    const problem = row.state === 'ready' || row.reason === 'server_drained' ? null : (row.reason ?? row.state);

    await this.happened(pass, row, `volume.${row.state}`, row.itemId, problem);
  }

  private notify(pass: SwarmPass, node: ContainerSwarmNodeEntity, code: string, rows: Row[]): void {
    const { swarm } = pass;
    const server = rows.find(({ itemId }) => itemId === node.itemId)?.serverName ?? rows[0]?.serverName;
    const name = server ?? serverLabel(pass.servers.get(node.itemId));
    const services = [...new Set(rows.flatMap(({ users }) => users.map((user) => `${user.stack}_${user.service}`)))];
    const list = services.slice(0, 5).join(', ') + (services.length > 5 ? ', ...' : '');
    const one = services.length === 1;
    const params = {
      swarmId: swarm.id,
      swarm: swarm.name,
      server: name,
      services: list,
      volumes: rows
        .map(({ key }) => key.slice(0, 100))
        .slice(0, 5)
        .join(', '),
    };
    const texts: Record<string, { en: string; de: string }> = {
      [SWARM_NOTICE_VOLUME_WAITING]: {
        en: `${list} ${one ? 'waits' : 'wait'} for the server ${name}: ${one ? 'its' : 'their'} data is there.`,
        de: `${list} ${one ? 'wartet' : 'warten'} auf den Server ${name}: dort liegen die Daten.`,
      },
      [SWARM_NOTICE_VOLUME_MISSING]: {
        en: `${list} ${one ? 'is' : 'are'} stopped: the data on the server ${name} is missing.`,
        de: `${list} ${one ? 'ist' : 'sind'} gestoppt: die Daten auf dem Server ${name} fehlen.`,
      },
      [SWARM_NOTICE_VOLUME_OUTDATED]: {
        en: `${list} ${one ? 'is' : 'are'} stopped: the data on the server ${name} is older than before.`,
        de: `${list} ${one ? 'ist' : 'sind'} gestoppt: die Daten auf dem Server ${name} sind älter als zuvor.`,
      },
    };

    this.events.notify(
      { subscriptionId: node.subscriptionId, itemId: node.itemId },
      code,
      code === SWARM_NOTICE_VOLUME_WAITING ? 'warning' : 'danger',
      params,
      texts[code] as { en: string; de: string },
    );
  }

  // ---- helpers ----

  private async happened(
    pass: SwarmPass,
    row: Row,
    kind: string,
    itemId: string | null,
    error: string | null = null,
  ): Promise<void> {
    const server = itemId ? pass.servers.get(itemId) : null;

    await this.events.happened(
      pass.swarm,
      kind,
      {
        volume: row.key,
        ...(row.stackName ? { stack: row.stackName } : {}),
        node: server ? serverLabel(server) : (row.serverName ?? ''),
      },
      error,
    );
  }

  /** Saves a change when it is one; the entity follows. */
  /**
   * What a search found, while the customer may have answered the question before it. An answer that does not know all of
   * it is not kept: it would start without data nobody was shown. False: the answer counts, and nothing was changed.
   */
  async askCustomer(row: Row, patch: SwarmVolumePatch & Pick<Row, 'candidates'>): Promise<boolean> {
    if (await this.volumes.patchUndecided(row.id, patch)) {
      Object.assign(row, patch);

      return true;
    }

    const now = (await this.volumes.findBySwarmId(row.swarmId)).find(({ id }) => id === row.id);
    const { decision } = now ?? {};

    if (!now || (decision?.action !== 'start_empty' && decision?.action !== 'take_over')) return false;

    const unchecked = uncheckedServers(patch.candidates);
    const known = foundData(now.candidates);
    const covered =
      unchecked.every(({ itemId }) => decision.unchecked?.includes(itemId)) &&
      foundData(patch.candidates).every(({ itemId, source }) =>
        known.some((entry) => entry.itemId === itemId && entry.source === source),
      );

    if (covered) return false;

    await this.patch(row, { ...patch, decision: null });

    return true;
  }

  async patch(row: Row, patch: SwarmVolumePatch): Promise<void> {
    await this.volumes.patch(row.id, patch);
    Object.assign(row, patch);
  }

  private async patchCopy(copy: Copy, patch: SwarmVolumeCopyPatch): Promise<void> {
    const differs = Object.entries(patch).some(
      ([key, value]) => key !== 'seenAt' && copy[key as keyof SwarmVolumeCopyPatch] !== value,
    );

    // A new date alone is not worth a write with every pass.
    if (!differs && copy.seenAt && Date.now() - copy.seenAt.getTime() < 60 * 60_000) return;

    await this.volumes.patchCopy(copy.id, patch);
    Object.assign(copy, patch);
  }
}

export function candidate(
  node: ContainerSwarmNodeEntity,
  server: Parameters<typeof serverLabel>[0],
  { source, bytes }: { source: string; bytes: number },
): SwarmVolumeCandidate {
  return { itemId: node.itemId, serverName: serverLabel(server), source, bytes };
}

function currentLabels(pass: SwarmPass): Map<string, Set<string>> {
  const facts = new Map(pass.observation.nodes.map((node) => [node.dockerNodeId, node.facts.labels]));

  return new Map(
    pass.nodes.map((node) => [
      node.itemId,
      new Set(
        Object.keys(facts.get(node.dockerNodeId ?? '') ?? {})
          .filter((label) => label.startsWith(SWARM_VOLUME_NODE_LABEL_PREFIX))
          .map((label) => label.slice(volumeNodeLabel('').length)),
      ),
    ]),
  );
}

function copyOf(view: SwarmVolumesView, row: Pick<Row, 'id'>, itemId: string): Copy | undefined {
  return view.copies.find((copy) => copy.volumeId === row.id && copy.itemId === itemId);
}

/** Highest counter ever seen of a volume. Global services have separate data, so there only that of the server. */
function highest(view: SwarmVolumesView, row: Pick<Row, 'id' | 'perServer'>, itemId?: string): number {
  return Math.max(
    0,
    ...view.copies
      .filter((copy) => copy.volumeId === row.id && (!row.perServer || copy.itemId === itemId))
      .map(({ count }) => count),
  );
}

function dateOf(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

/** Notes when a backup was restored into a directory: what the restore wrote down, or what its counter says. */
function restoreOf(copy: Copy, seen: SwarmVolumeStatus): SwarmVolumeCopyPatch {
  if (seen.restored) {
    const { at, backupAt } = seen.restored;

    // Written again only when it is another one: every new object would be a change.
    return copy.restoredAt?.getTime() === at * 1000
      ? {}
      : { restoredAt: new Date(at * 1000), backupAt: backupAt === null ? null : new Date(backupAt * 1000) };
  }

  // A restore continues the counter at its own time; starts alone never get there.
  const restored = !!copy.seenAt && seen.count > copy.count && seen.count * 1000 >= copy.seenAt.getTime();

  return restored ? { restoredAt: new Date(Math.min(seen.count * 1000, Date.now())), backupAt: null } : {};
}

function reachable(pass: SwarmPass, view: SwarmVolumesView, itemId: string) {
  return view.status.get(itemId) instanceof Map ? (pass.servers.get(itemId) ?? null) : null;
}

/** A label that is there may stay while nothing speaks against it (the server may just not answer). */
function mayStay(view: SwarmVolumesView, node: ContainerSwarmNodeEntity, id: string): boolean {
  const row = view.rows.find((entry) => entry.id === id);
  const state = row && copyOf(view, row, node.itemId)?.state;
  const status = view.status.get(node.itemId);
  // Docker would start the service on that other volume again and again.
  const taken = status instanceof Map && status.get(id)?.state === 'name_taken';

  return (
    !!row &&
    !taken &&
    row.decision?.action !== 'move' &&
    (row.perServer || row.itemId === node.itemId) &&
    (state === 'ready' || state === 'missing')
  );
}

function mayStart(view: SwarmVolumesView, node: ContainerSwarmNodeEntity, row: Row): boolean {
  const status = view.status.get(node.itemId);
  const seen = status instanceof Map ? status.get(row.id) : undefined;

  return (
    !!row.placedAt &&
    mayStay(view, node, row.id) &&
    copyOf(view, row, node.itemId)?.state === 'ready' &&
    (row.kind === 'plugin' || (!!seen && !seen.held))
  );
}
