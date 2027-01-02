import { TestBed } from '@angular/core/testing';

import type { BackupTargetForm } from '../../types/backup-forms.types';
import { targetForm } from '../../utils/backup-target-form.utils';

import { BackupTargetLoginComponent } from './backup-target-login.component';

describe('BackupTargetLoginComponent', () => {
  function setup(values: Partial<BackupTargetForm>, stored: string[] = []) {
    const fixture = TestBed.createComponent(BackupTargetLoginComponent);

    fixture.componentRef.setInput('form', { ...targetForm(null), ...values });
    fixture.componentRef.setInput('stored', stored);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  }

  it.each<[string, Partial<BackupTargetForm>, string[]]>([
    ['S3', { type: 's3' }, ['btAccessKey', 'btSecretKey']],
    ['FTP', { type: 'ftp' }, ['btUsername', 'btPassword']],
    ['SFTP with a password', { type: 'sftp', login: 'password' }, ['btUsername', 'btLogin', 'btPassword']],
    ['SFTP with a key', { type: 'sftp', login: 'key' }, ['btUsername', 'btLogin', 'btKey', 'btPassphrase']],
  ])('asks for the login of %s', (_case, values, ids) => {
    const element = setup(values);

    expect([...element.querySelectorAll('input, select, textarea')].map(({ id }) => id)).toEqual(ids);
  });

  it('says that a secret is stored without showing it', () => {
    const password = (stored: string[]) =>
      setup({ type: 'ftp' }, stored).querySelector<HTMLInputElement>('#btPassword')!;

    expect([password(['password']).value, password(['password']).placeholder]).toEqual([
      '',
      'Stored, leave empty to keep it',
    ]);
    expect(password([]).placeholder).toBe('');
  });
});
