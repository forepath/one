import { backupWarningText } from './backup-warnings.labels';

describe('backupWarningText', () => {
  it('translates notes with the name of what they are about', () => {
    expect(backupWarningText('volume_missing:data')).toBe('Volume not found: data');
    expect(backupWarningText('swarm_task_not_stopped:shop_db')).toContain('Swarm service shop_db:');
    expect(backupWarningText('swarm_task_running:shop_db')).toContain('shop_db');
    expect(backupWarningText('swarm_service_not_running:shop_db')).toContain('none of its tasks runs on this server');
    expect(backupWarningText('swarm_import_failed:shop_db')).toContain('copy of the earlier data');
    expect(backupWarningText('swarm_import_host_network:shop_db')).toContain('uses the network of the server');
    expect(backupWarningText('swarm_import_health_check:shop_db')).toContain(
      'scale the service to 0 and restore its volume',
    );
    expect(backupWarningText('swarm_password_changed:shop_db')).toContain('no longer works');
    expect(backupWarningText('restore_login_left:shop_db')).toContain('decabill_restore');
    expect(backupWarningText('swarm_database_closed:shop_db')).toContain('shop_db stays closed');
  });
});
