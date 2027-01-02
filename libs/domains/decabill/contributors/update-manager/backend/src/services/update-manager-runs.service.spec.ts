import { ConflictException } from '@nestjs/common';

import {
  ITEM,
  makeRun,
  OWNER,
  PROBE_OUTPUT,
  RUN,
  SUB,
  UpdateManagerTestServices,
} from '../testing/update-manager-services.testing';

describe('UpdateManagerRunsService', () => {
  it('fails the row when the run cannot be started', async () => {
    const { service, nodeExecution, runsRepository } = new UpdateManagerTestServices();

    nodeExecution.exec.mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'boom\nmore', transport: 'ssh' });

    await expect(service.installTooling(SUB, ITEM, { userId: OWNER })).rejects.toBeInstanceOf(ConflictException);
    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(
      RUN,
      expect.objectContaining({ status: 'failed', logTail: 'boom' }),
    );
  });

  it('finishes a run once from its host status and publishes the result', async () => {
    const { runs, nodeExecution, runsRepository, publisher, item } = new UpdateManagerTestServices();
    const tail = Buffer.from('done\n').toString('base64');

    nodeExecution.exec
      .mockResolvedValueOnce({ code: 0, stdout: `@@run ${RUN} exited 0\n${tail}\n`, stderr: '', transport: 'ssh' })
      .mockResolvedValueOnce({ code: 0, stdout: PROBE_OUTPUT, stderr: '', transport: 'ssh' });

    await runs.syncRunsForItem(item as never, [makeRun()]);

    expect(runsRepository.finishIfRunning).toHaveBeenCalledWith(RUN, {
      status: 'completed',
      exitCode: 0,
      logTail: 'done\n',
    });
    expect(publisher.publish).toHaveBeenCalledWith(
      'system_update.completed',
      expect.objectContaining({ runId: RUN, action: 'upgrade', manager: 'apt', exitCode: 0 }),
      OWNER,
    );

    runsRepository.finishIfRunning.mockResolvedValue(false);
    publisher.publish.mockClear();
    nodeExecution.exec.mockResolvedValueOnce({
      code: 0,
      stdout: `@@run ${RUN} lost -\n\n`,
      stderr: '',
      transport: 'ssh',
    });

    await runs.syncRunsForItem(item as never, [makeRun()]);

    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('keeps running runs and returns the live log tail', async () => {
    const { service, nodeExecution, runsRepository } = new UpdateManagerTestServices();

    runsRepository.findForItem.mockResolvedValue(makeRun());
    nodeExecution.exec.mockResolvedValueOnce({
      code: 0,
      stdout: `@@run ${RUN} running -\n${Buffer.from('step 1').toString('base64')}\n`,
      stderr: '',
      transport: 'ssh',
    });

    const detail = await service.getRun(SUB, ITEM, RUN, { userId: OWNER });

    expect(detail).toEqual(expect.objectContaining({ status: 'running', logTail: 'step 1' }));
    expect(runsRepository.finishIfRunning).not.toHaveBeenCalled();
  });

  it('maps a lost race for the running slot to the same conflict', async () => {
    const { service, runsRepository, nodeExecution } = new UpdateManagerTestServices();

    runsRepository.create.mockResolvedValueOnce(null);

    await expect(service.refresh(SUB, ITEM, undefined, { userId: OWNER })).rejects.toThrow(
      'Another update task is running on this service',
    );
    expect(nodeExecution.exec).not.toHaveBeenCalled();
  });
});
