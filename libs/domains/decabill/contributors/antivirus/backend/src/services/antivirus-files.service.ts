import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { ANTIVIRUS_FILE_EXIT } from '../constants/antivirus-file-scripts.constants';
import { ANTIVIRUS_FILE_ACTION_ERRORS } from '../constants/antivirus-files.constants';
import {
  ANTIVIRUS_UUID_PATTERN,
  type AntivirusFindingAction,
  type AntivirusQuarantineAction,
} from '../constants/antivirus.constants';
import { type AntivirusActionResponseDto, type AntivirusQuarantineResponseDto } from '../dto/antivirus.dto';
import { AntivirusScansRepository } from '../repositories/antivirus-scans.repository';
import { type AntivirusAccessOptions } from '../types/antivirus-access.types';
import {
  buildAntivirusDeleteFileScript,
  buildAntivirusDeleteQuarantinedScript,
  buildAntivirusQuarantineListScript,
  buildAntivirusQuarantineScript,
  buildAntivirusRestoreScript,
} from '../utils/antivirus-file-scripts.utils';
import { parseAntivirusQuarantine } from '../utils/antivirus-parse.utils';
import { actionResponse, hasControlCharacters } from '../utils/antivirus-scans.utils';

import { AntivirusAccessService } from './antivirus-access.service';
import { AntivirusHostService } from './antivirus-host.service';
import { AntivirusResultsService } from './antivirus-results.service';

const LIST_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 120_000;
/** Quarantine and delete rescan the file first (clamscan loads the signatures when clamd does not run). */
const FILE_ACTION_TIMEOUT_MS = 5 * 60_000;

/** What people do with infected files: quarantine, restore and delete. */
@Injectable()
export class AntivirusFilesService {
  private readonly logger = new Logger(AntivirusFilesService.name);

  constructor(
    private readonly access: AntivirusAccessService,
    private readonly results: AntivirusResultsService,
    private readonly scans: AntivirusScansRepository,
    private readonly host: AntivirusHostService,
  ) {}

  async runFindingAction(
    subscriptionId: string,
    itemId: string,
    scanId: string,
    findingId: string,
    action: AntivirusFindingAction,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);
    const scan = await this.results.requireScan(ctx.item.id, scanId);
    const index = scan.findings.findIndex((candidate) => candidate.id === findingId);
    const finding = index >= 0 ? scan.findings[index] : undefined;

    if (!finding) {
      throw new NotFoundException('Finding not found');
    }

    if (finding.state !== 'detected') {
      throw new ConflictException('The finding was already handled');
    }

    // No identity: the path was not a canonical regular file after the scan (symlink in the path, forged record).
    if (!finding.identity || hasControlCharacters(finding.path)) {
      throw new ConflictException(ANTIVIRUS_FILE_ACTION_ERRORS[ANTIVIRUS_FILE_EXIT.unsafe]);
    }

    await this.host.assertReachable(ctx.item);

    const entryId = action === 'quarantine' ? randomUUID() : null;
    const script =
      action === 'quarantine'
        ? buildAntivirusQuarantineScript({
            entryId: entryId as string,
            path: finding.path,
            signature: finding.signature,
            identity: finding.identity,
          })
        : buildAntivirusDeleteFileScript({ path: finding.path, identity: finding.identity });
    const result = await this.host.run(ctx.item, script, { mode: 'durable', timeoutMs: FILE_ACTION_TIMEOUT_MS });

    if (result.code === ANTIVIRUS_FILE_EXIT.missing) {
      await this.scans.updateFinding(scan.id, index, {
        ...finding,
        state: 'missing',
        handledAt: new Date().toISOString(),
      });
      await this.results.resolveThreatsIfClear(ctx.item);
      throw new ConflictException('The file no longer exists on the server');
    }

    if (result.code !== 0) {
      this.logger.warn(`Antivirus ${action} refused on item ${ctx.item.id}: exit ${result.code}`);
      throw new ConflictException(
        ANTIVIRUS_FILE_ACTION_ERRORS[result.code ?? -1] ??
          (action === 'quarantine' ? 'The file could not be quarantined' : 'The file could not be deleted'),
      );
    }

    await this.scans.updateFinding(scan.id, index, {
      ...finding,
      state: action === 'quarantine' ? 'quarantined' : 'deleted',
      quarantineId: entryId,
      handledAt: new Date().toISOString(),
    });
    await this.access.recordAction(ctx, options, { action, resourceType: 'finding', resourceId: finding.id });
    await this.results.resolveThreatsIfClear(ctx.item);

    return actionResponse(action);
  }

  async listQuarantine(
    subscriptionId: string,
    itemId: string,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusQuarantineResponseDto> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const result = await this.host.run(ctx.item, buildAntivirusQuarantineListScript(), {
      timeoutMs: LIST_TIMEOUT_MS,
    });

    if (result.code !== 0) {
      throw new ConflictException('The quarantine could not be read');
    }

    return { entries: parseAntivirusQuarantine(result.stdout) };
  }

  async runQuarantineAction(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    action: AntivirusQuarantineAction,
    options: AntivirusAccessOptions,
  ): Promise<AntivirusActionResponseDto> {
    if (!ANTIVIRUS_UUID_PATTERN.test(entryId)) {
      throw new BadRequestException('Invalid quarantine entry id');
    }

    const ctx = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(ctx.item);

    const script =
      action === 'restore' ? buildAntivirusRestoreScript(entryId) : buildAntivirusDeleteQuarantinedScript(entryId);
    const result = await this.host.run(ctx.item, script, { mode: 'durable', timeoutMs: ACTION_TIMEOUT_MS });

    if (result.code === ANTIVIRUS_FILE_EXIT.missing) {
      throw new NotFoundException('Quarantine entry not found');
    }

    if (result.code !== 0 && ANTIVIRUS_FILE_ACTION_ERRORS[result.code ?? -1]) {
      throw new ConflictException(ANTIVIRUS_FILE_ACTION_ERRORS[result.code ?? -1]);
    }

    if (result.code !== 0) {
      throw new ConflictException(
        action === 'restore' ? 'The file could not be restored' : 'The file could not be deleted',
      );
    }

    await this.updateFindingsOfQuarantineEntry(ctx.item.id, entryId, action);
    await this.access.recordAction(ctx, options, { action, resourceType: 'quarantine', resourceId: entryId });
    await this.results.resolveThreatsIfClear(ctx.item);

    return actionResponse(action);
  }

  private async updateFindingsOfQuarantineEntry(
    itemId: string,
    entryId: string,
    action: AntivirusQuarantineAction,
  ): Promise<void> {
    for (const scan of await this.scans.listByItem(itemId, 200)) {
      const index = scan.findings.findIndex((candidate) => candidate.quarantineId === entryId);

      if (index < 0) continue;

      const finding = scan.findings[index];

      // A restored file is a new file on the server (new inode): it can only be handled after the next scan.
      await this.scans.updateFinding(scan.id, index, {
        ...finding,
        state: action === 'restore' ? 'detected' : 'deleted',
        quarantineId: action === 'restore' ? null : entryId,
        identity: action === 'restore' ? null : (finding.identity ?? null),
        handledAt: new Date().toISOString(),
      });

      return;
    }
  }
}
