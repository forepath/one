import {
  endWhenMissing,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { CollectionService } from '../services/collection.service';

/** Creates the file of a collection case, as PDF or as data. */
@Injectable()
export class CollectionCaseFileSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly collection: CollectionService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const kind = readSpoolText(job, 'fileKind', ['pdf', 'json']) ?? 'pdf';
    const { fileName, content } = await endWhenMissing(this.collection.caseFile(readSpoolId(job, 'caseId'), kind));

    return {
      output: {
        content,
        fileName: toSpoolFileName(fileName),
        contentType: kind === 'pdf' ? 'application/pdf' : 'application/json',
      },
    };
  }
}
