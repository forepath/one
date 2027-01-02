import { backupErrorMessage, backupReasonText } from './backup-errors.labels';

describe('backup errors', () => {
  it('translates reasons and API errors', () => {
    expect(backupReasonText(null)).toBe('');
    expect(backupReasonText('no_space')).toBe('There is not enough free space.');
    expect(backupReasonText('swarm_task_running')).toContain('Scale their services to 0');
    expect(backupReasonText('swarm_member')).toContain('Remove it from the swarm');
    expect(backupReasonText('volume_incomplete')).toContain('Restore the entire volume');
    expect(backupReasonText('database_closed')).toContain('stays closed');
    expect(backupErrorMessage({ error: { code: 'target_in_use' } })).toContain('Backup plans use this target');
    expect(backupErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(backupErrorMessage(null)).toBe('The request failed. Please try again.');
  });
});
