import {
  endWhenMissing,
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { DunningService } from '../services/dunning.service';

/** Prints a dunning notice. */
@Injectable()
export class DunningNoticeSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly dunning: DunningService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const { notice, content } = await endWhenMissing(this.dunning.noticePdf(readSpoolId(job, 'noticeId')));

    return { output: { content, fileName: toSpoolFileName(`${notice.number}.pdf`), contentType: 'application/pdf' } };
  }
}
