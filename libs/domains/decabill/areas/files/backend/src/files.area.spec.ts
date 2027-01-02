jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { FILES_API } from '@decabill/files-api';

import { FILES_SETTINGS } from './constants/files.settings';
import files from './files.area';

describe('the area for files', () => {
  it('offers the register to other areas', () => {
    expect(files.key).toBe('files');
    expect(files.provides).toEqual([expect.objectContaining({ token: FILES_API })]);
  });

  it('reports new files and lists the open ones in a job', () => {
    expect(files.events?.map(({ type }) => type)).toEqual(['file.created']);
    expect(files.queueJobs?.map(({ name }) => name)).toEqual(['stored-files.backfill']);
  });

  it('keeps the keys off the settings page', () => {
    expect(FILES_SETTINGS.definitions.map(({ key }) => key)).toEqual(['STORED_FILES_BACKFILL_INTERVAL']);
  });
});
