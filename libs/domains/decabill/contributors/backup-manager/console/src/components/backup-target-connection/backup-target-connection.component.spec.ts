import { TestBed } from '@angular/core/testing';

import { TARGET } from '../../testing/backup-manager.testing';
import type { BackupTargetType } from '../../types/backup-manager.types';
import { targetForm } from '../../utils/backup-target-form.utils';

import { BackupTargetConnectionComponent } from './backup-target-connection.component';

describe('BackupTargetConnectionComponent', () => {
  function setup(type: BackupTargetType) {
    const fixture = TestBed.createComponent(BackupTargetConnectionComponent);
    const form = { ...targetForm(null), type };

    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('target', { ...TARGET, hostKeyFingerprints: ['SHA256:abc'] });
    fixture.detectChanges();

    return { form, element: fixture.nativeElement as HTMLElement };
  }

  it.each<[BackupTargetType, string[]]>([
    ['s3', ['btEndpoint', 'btRegion', 'btBucket', 'btFolder', 'btPathStyle']],
    ['webdav', ['btUrl', 'btFolder']],
    ['ftp', ['btHost', 'btPort', 'btFolder']],
    ['ftps', ['btHost', 'btPort', 'btFolder', 'btImplicitTls']],
    ['sftp', ['btHost', 'btPort', 'btFolder', 'btHostKeys']],
  ])('asks for what %s needs', (type, ids) => {
    const { element } = setup(type);

    expect([...element.querySelectorAll('input, textarea')].map(({ id }) => id)).toEqual(ids);
  });

  it('shows the known keys of a server and writes into the form of the dialog', () => {
    const { form, element } = setup('sftp');
    const host = element.querySelector<HTMLInputElement>('#btHost')!;

    expect(element.textContent).toContain('SHA256:abc');
    host.value = 'nas.example.com';
    host.dispatchEvent(new Event('input'));
    expect(form.host).toBe('nas.example.com');
  });
});
