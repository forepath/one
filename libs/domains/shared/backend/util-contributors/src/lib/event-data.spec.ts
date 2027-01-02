import { IsInt, IsOptional, IsString } from 'class-validator';

import { event } from './contributor-event';
import { checkEventData } from './event-data';

class ScanPayload {
  @IsString()
  scanId!: string;

  @IsOptional()
  @IsInt()
  files?: number | null;
}

const SCAN = event('acme_scan.completed', { payload: ScanPayload, scope: 'acme:read', webhook: true });

describe('data of an event', () => {
  it('keeps what the event declares', () => {
    expect(checkEventData(SCAN, { scanId: 's1', files: null })).toEqual({
      data: { scanId: 's1', files: null },
      problems: [],
    });
  });

  it('never lets other fields out', () => {
    expect(checkEventData(SCAN, { scanId: 's1', token: 'secret' }).data).toEqual({ scanId: 's1' });
  });

  it('names fields with a wrong value', () => {
    expect(checkEventData(SCAN, { scanId: 's1', files: 'many' }).problems).toEqual([
      expect.stringContaining('files: files must be an integer'),
    ]);
  });
});
