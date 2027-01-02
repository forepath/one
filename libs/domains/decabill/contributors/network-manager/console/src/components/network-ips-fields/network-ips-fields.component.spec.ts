import { TestBed } from '@angular/core/testing';

import { ipsForm } from '../../utils/network-ips-form.utils';

import { NetworkIpsFieldsComponent } from './network-ips-fields.component';

describe('NetworkIpsFieldsComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [NetworkIpsFieldsComponent] });

    const fixture = TestBed.createComponent(NetworkIpsFieldsComponent);

    fixture.componentRef.setInput('form', ipsForm(null));
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('offers every protection once', () => {
    const { component } = render();
    const [ssh] = component.form().protections;

    expect(component['choices'](ssh)).toContain('sshd');
    expect(component['choices'](ssh)).not.toContain('recidive');
    expect(component['nextProtection']().key).toBe('postfix');
  });

  it('gives another protection its own usual values', () => {
    const { component } = render();
    const [ssh] = component.form().protections;

    component['changeKey'](ssh, 'nginx-scan');
    expect(ssh).toEqual({ key: 'nginx-scan', maxRetries: 10, findMinutes: 10, banMinutes: 60 });
  });

  it('marks protections without their software', () => {
    const { component } = render({ unavailable: ['dovecot'] });

    expect(component['optionLabel']('dovecot')).toBe('Mailbox logins (Dovecot), not installed');
    expect(component['optionLabel']('sshd')).toBe('SSH logins');
  });

  it('shows the allowlist only while a preset sets the rest', () => {
    const { el } = render({ allowlistOnly: true });

    expect(el.querySelector('[data-testid="network-ips-protections"]')).toBeNull();
    expect(el.querySelector('[data-testid="network-ips-allowlist"]')).not.toBeNull();
  });
});
