import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { DunningPrintsService } from './dunning-prints.service';

describe('DunningPrintsService', () => {
  const prints = new DunningPrintsService(createTestOutput() as never);

  it('leaves it to the job to look for the notice and the case', async () => {
    await expect(prints.printNotice('n1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.dunning_notice', 'Dunning notice', { noticeId: 'n1' }),
    );
    await expect(prints.printCaseFile('c1', 'json', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.collection_case_file', 'Collection case file (JSON)', { caseId: 'c1', fileKind: 'json' }),
    );
  });
});
