import { updateManagerNotices } from './update-manager.notices';

describe('updateManagerNotices', () => {
  const context = { isStaff: () => false, serviceLink: jest.fn((_, tab) => ({ commands: ['/service', tab] })) };
  const notices = updateManagerNotices(context);
  const message = (presenter: { message: unknown } | undefined, params: object): unknown =>
    typeof presenter?.message === 'function' ? presenter.message({ params } as never, {} as never) : presenter?.message;

  it('cover every event and code of the backend', () => {
    expect(Object.keys(notices.events ?? {})).toEqual(['system_update.completed', 'system_update.failed']);
    expect(Object.keys(notices.codes ?? {})).toEqual([
      'update_manager.security_updates_pending',
      'update_manager.reboot_required',
      'update_manager.security_updates_pending.resolved',
      'update_manager.reboot_required.resolved',
    ]);
  });

  it('name the package manager of update tasks only when the task has one', () => {
    const completed = notices.events?.['system_update.completed'];
    const failed = notices.events?.['system_update.failed'];

    expect(message(completed, { action: 'install-tooling', manager: null })).toBe('The update task finished.');
    expect(message(completed, { manager: null, packageCount: 3 })).toBe('The update task finished for 3 packages.');
    expect(message(completed, { manager: 'apt' })).toBe('The update task (apt) finished.');
    expect(message(completed, { manager: 'apt', packageCount: 3 })).toBe(
      'The update task (apt) finished for 3 packages.',
    );
    expect(message(failed, { manager: null })).toBe('The update task failed.');
    expect(message(failed, { manager: 'snap' })).toBe('The update task (snap) failed.');
  });

  it('describe the state of the packages and open the tab of the service', () => {
    const pending = notices.codes?.['update_manager.security_updates_pending'];

    expect(message(pending, { count: 3 })).toBe('3 security updates are pending.');
    expect(message(notices.codes?.['update_manager.reboot_required.resolved'], {})).toBe(
      'The server no longer needs a reboot.',
    );
    expect(pending?.link?.({ params: {} } as never)).toEqual({ commands: ['/service', 'update-manager'] });
  });
});
