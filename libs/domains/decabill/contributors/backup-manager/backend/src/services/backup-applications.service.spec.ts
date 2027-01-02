import { BackupApplicationsService } from './backup-applications.service';

describe('BackupApplicationsService', () => {
  it('asks the Application Store', async () => {
    const wiki = { installationId: 'a', name: 'Wiki', project: 'decabill-wiki' };
    const listProjects = jest.fn().mockResolvedValue([wiki]);

    await expect(new BackupApplicationsService({ listProjects }).findApplications('item-1')).resolves.toEqual([wiki]);
    expect(listProjects).toHaveBeenCalledWith('item-1');
  });

  it('knows no applications without the Application Store', async () => {
    await expect(new BackupApplicationsService().findApplications('item-1')).resolves.toBeNull();
  });
});
