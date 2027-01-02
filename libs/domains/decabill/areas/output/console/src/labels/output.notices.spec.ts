import { outputNotices } from './output.notices';

describe('outputNotices', () => {
  it('tells staff which job failed and where the jobs are', () => {
    const notice = outputNotices().events?.['spool_job.failed'];
    const event = { params: { kind: 'document.send', attempts: 3 } } as never;

    expect(typeof notice?.message === 'function' ? notice.message(event, {} as never) : '').toBe(
      'A spooler job (document.send) failed after 3 attempts.',
    );
    expect(notice?.link?.(event)).toEqual({ commands: ['/administration/spooler'] });
  });
});
