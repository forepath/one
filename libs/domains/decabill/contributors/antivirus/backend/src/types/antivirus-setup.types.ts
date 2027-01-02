export type AntivirusSetupTask = 'install' | 'uninstall';

/** Result of {@link AntivirusSetupService.startUninstallWhenIdle}. */
export type AntivirusUninstallSchedule = 'started' | 'waiting' | 'already-waiting' | 'none';
