import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

/** Creates jobs that print dunning notices and the files of collection cases. */
@Injectable()
export class DunningPrintsService {
  constructor(@Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>) {}

  async printNotice(noticeId: string, adminUserId?: string): Promise<SpoolJob> {
    return await this.output.createJob({
      kind: SpoolJobKind.DUNNING_NOTICE,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: 'Dunning notice',
      payload: { noticeId },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printCaseFile(caseId: string, fileKind: 'pdf' | 'json', adminUserId?: string): Promise<SpoolJob> {
    return await this.output.createJob({
      kind: SpoolJobKind.COLLECTION_CASE_FILE,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Collection case file (${fileKind.toUpperCase()})`,
      payload: { caseId, fileKind },
      createdByUserId: adminUserId ?? null,
    });
  }
}
