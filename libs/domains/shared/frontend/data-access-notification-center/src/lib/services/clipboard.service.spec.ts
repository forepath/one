import { TestBed } from '@angular/core/testing';
import { copyText } from '@forepath/shared/frontend/util-download';

import { ClipboardService } from './clipboard.service';
import { NotifyService } from './notify.service';

jest.mock('@forepath/shared/frontend/util-download', () => ({ copyText: jest.fn() }));

describe('ClipboardService', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let service: ClipboardService;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: NotifyService, useValue: notify }] });
    service = TestBed.inject(ClipboardService);
  });

  it('says that the text was copied', async () => {
    jest.mocked(copyText).mockResolvedValue(true);

    expect(await service.copy('example.com')).toBe(true);
    expect(copyText).toHaveBeenCalledWith('example.com');
    expect(notify.success).toHaveBeenCalledWith('Copied to the clipboard.');
  });

  it('says that it did not work', async () => {
    jest.mocked(copyText).mockResolvedValue(false);

    expect(await service.copy('example.com')).toBe(false);
    expect(notify.error).toHaveBeenCalledWith('Could not copy to the clipboard.');
  });

  it('does nothing without a text', async () => {
    expect(await service.copy('')).toBe(false);
    expect(await service.copy(null)).toBe(false);
    expect(copyText).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });
});
