import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { clickTestId } from '../../testing/network-facades.testing';

import { NetworkPresetAttachModalComponent } from './network-preset-attach-modal.component';

describe('NetworkPresetAttachModalComponent', () => {
  let fixture: ComponentFixture<NetworkPresetAttachModalComponent>;
  let component: NetworkPresetAttachModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkPresetAttachModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('kind', 'firewall');
    fixture.componentRef.setInput('presets', [
      { id: 'preset-2', kind: 'firewall', name: 'Mail', description: 'Mail ports', provided: true },
      { id: 'preset-3', kind: 'firewall', name: 'Web', description: '', provided: true },
    ]);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  it('proposes the first preset with its description', () => {
    expect(component['presetId']()).toBe('preset-2');
    expect(component['selectedDescription']()).toBe('Mail ports');
    component['presetId'].set('preset-3');
    expect(component['selectedDescription']()).toBeNull();
    fixture.detectChanges();
    clickTestId(fixture, 'network-service-preset-save');
    expect(submitted).toHaveBeenCalledWith('preset-3');

    reopen();
    expect(component['presetId']()).toBe('preset-2');
  });

  it('shows why the preset cannot be applied', () => {
    fixture.componentRef.setInput('error', 'The service already has this preset.');
    fixture.detectChanges();
    expect(document.body.textContent).toContain('already has this preset');
  });
});
