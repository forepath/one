import { TestBed } from '@angular/core/testing';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { EMPTY, of, throwError } from 'rxjs';

import { DownloadService } from './download.service';
import { NotifyService } from './notify.service';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveFile: jest.fn() }));

describe('DownloadService', () => {
  const notify = { error: jest.fn() };
  const fallback = 'The file could not be downloaded. Please try again.';
  let service: DownloadService;
  const answer = (text: string): Blob => Object.assign(new Blob([text]), { text: () => Promise.resolve(text) });

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: NotifyService, useValue: notify }] });
    service = TestBed.inject(DownloadService);
  });

  it('saves the file', async () => {
    const file = new Blob(['a']);

    expect(await service.save(of(file), 'a.pdf')).toBe(true);
    expect(saveFile).toHaveBeenCalledWith(file, 'a.pdf');
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('shows the reason of the server, which comes as a file', async () => {
    const error = { status: 409, error: answer('{"message":"Not signed yet"}') };

    expect(
      await service.save(
        throwError(() => error),
        'a.pdf',
      ),
    ).toBe(false);
    expect(notify.error).toHaveBeenCalledWith({ status: 409, error: { message: 'Not signed yet' } }, { fallback });
  });

  it('uses the general message for answers that are not for people', async () => {
    await service.save(
      throwError(() => ({ status: 502, error: answer('<html>') })),
      'a.pdf',
    );

    expect(notify.error).toHaveBeenCalledWith(null, { fallback });
  });

  it('stays quiet when the request was stopped', async () => {
    expect(await service.save(EMPTY, 'a.pdf')).toBe(false);
    expect(notify.error).not.toHaveBeenCalled();
  });
});
