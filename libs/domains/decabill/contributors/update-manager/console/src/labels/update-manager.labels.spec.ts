import {
  historyChangesLabel,
  rebootConfirmation,
  runOptionLabel,
  runStateLabel,
  runTitle,
} from './update-manager.labels';

describe('update-manager labels', () => {
  it('name tasks with the chosen updates', () => {
    expect(runTitle({ action: 'upgrade', option: 'security' })).toBe('Upgrade (security updates)');
    expect(runTitle({ action: 'automatic-updates', option: 'all' })).toBe('Automatic updates');
    expect(runOptionLabel({ option: 'packages' })).toBe('selected packages');
    expect(runOptionLabel({ option: 'off' })).toBe('Off');
    expect(runOptionLabel({ option: 'other' })).toBe('other');
    expect(runOptionLabel({ option: null })).toBeNull();
  });

  it('name the states of a task with their colour', () => {
    expect((['running', 'completed', 'failed'] as const).map((status) => runStateLabel({ status }))).toEqual([
      { label: 'Running', tone: 'info', icon: 'arrow-repeat' },
      { label: 'Completed', tone: 'success', icon: 'check-circle-fill' },
      { label: 'Failed', tone: 'danger', icon: 'x-circle-fill' },
    ]);
  });

  it('summarize what a transaction has changed', () => {
    const entry = { id: 'x', startedAt: null, command: null, installed: 1, upgraded: 0, removed: 2, actions: 'Erase' };

    expect(historyChangesLabel(entry)).toBe('1 installed, 2 removed');
    expect(historyChangesLabel({ ...entry, installed: 0, removed: 0 })).toBe('Erase');
  });

  it('warn about a reboot', () => {
    const run = jest.fn();

    rebootConfirmation(run).run();
    expect(run).toHaveBeenCalled();
    expect(rebootConfirmation(run)).toMatchObject({ title: 'Reboot server', danger: true });
  });
});
