import { BadRequestException } from '@nestjs/common';

import {
  ANTIVIRUS_FINDING_ACTIONS,
  ANTIVIRUS_QUARANTINE_ACTIONS,
  type AntivirusFindingAction,
  type AntivirusQuarantineAction,
} from '../constants/antivirus.constants';

export function parseFindingAction(action: string): AntivirusFindingAction {
  if (!(ANTIVIRUS_FINDING_ACTIONS as readonly string[]).includes(action)) {
    throw new BadRequestException('action must be one of quarantine, delete');
  }

  return action as AntivirusFindingAction;
}

export function parseQuarantineAction(action: string): AntivirusQuarantineAction {
  if (!(ANTIVIRUS_QUARANTINE_ACTIONS as readonly string[]).includes(action)) {
    throw new BadRequestException('action must be one of restore, delete');
  }

  return action as AntivirusQuarantineAction;
}
