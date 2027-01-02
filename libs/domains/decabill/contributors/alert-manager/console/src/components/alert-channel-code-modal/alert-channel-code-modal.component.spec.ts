import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import {
  type AlertMocks,
  CHANNEL,
  createAlertService,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';

import { AlertChannelCodeModalComponent } from './alert-channel-code-modal.component';

describe('AlertChannelCodeModalComponent', () => {
  let service: AlertMocks;
  let notify: { success: jest.Mock; error: jest.Mock };
  let confirmed: jest.Mock;

  function setup() {
    service = createAlertService();
    notify = { success: jest.fn(), error: jest.fn() };
    confirmed = jest.fn();
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service, { notify }) });

    const fixture = TestBed.createComponent(AlertChannelCodeModalComponent);

    fixture.componentInstance.confirmed.subscribe(confirmed);
    fixture.componentRef.setInput('channel', { ...CHANNEL, kind: 'email', confirmed: false });
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('confirms the address and stays open after a wrong code', () => {
    const modal = setup();

    service['confirmChannel'].mockReturnValueOnce(throwError(() => ({ error: { code: 'code_invalid' } })));
    modal.code = ' 123456 ';
    modal.confirmCode();
    expect(modal.error()).toBe('The code is not correct.');
    expect(modal.open()).toBe(true);
    modal.confirmCode();
    expect(service['confirmChannel']).toHaveBeenLastCalledWith('channel-1', '123456', false);
    expect(modal.open()).toBe(false);
    expect(confirmed).toHaveBeenCalledTimes(1);
  });

  it('sends a new code', () => {
    const modal = setup();

    modal.requestCode();
    expect(service['requestCode']).toHaveBeenCalledWith('channel-1', false);
    expect(notify.success).toHaveBeenCalled();
  });
});
