import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcToastComponent } from './toast.component';

describe('FpcToastComponent', () => {
  let fixture: ComponentFixture<FpcToastComponent>;
  let host: HTMLElement;
  let closed: jest.Mock;
  let action: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    fixture = TestBed.createComponent(FpcToastComponent);
    host = fixture.nativeElement as HTMLElement;
    closed = jest.fn();
    action = jest.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.componentInstance.action.subscribe(action);
  });

  afterEach(() => jest.useRealTimers());

  function render(inputs: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }

    fixture.detectChanges();
  }

  it('renders title, message, meta and the danger role', () => {
    render({ variant: 'danger', title: 'Payment failed', message: 'Declined', meta: '2×' });

    const toast = host.querySelector('.toast') as HTMLElement;

    expect(toast.getAttribute('role')).toBe('alert');
    expect(toast.classList).toContain('fpc-toast__toast--danger');
    expect(toast.classList).not.toContain('text-bg-danger');
    expect(host.querySelector('.fpc-toast__icon')?.classList).toContain('bi-exclamation-octagon');
    expect(host.querySelector('.fpc-toast__title')?.textContent).toContain('Payment failed');
    expect(host.querySelector('.fpc-toast__meta')?.textContent).toContain('2×');
    expect(host.querySelector('.fpc-toast__message')?.textContent).toContain('Declined');
  });

  it('closes after the delay', () => {
    render({ message: 'Saved', delay: 1000 });
    jest.advanceTimersByTime(999);
    expect(closed).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(closed).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    expect(host.querySelector('.toast')).toBeNull();
  });

  it('pauses the countdown on hover and resumes with the remaining time', () => {
    render({ message: 'Saved', delay: 1000 });
    jest.advanceTimersByTime(600);
    host.dispatchEvent(new MouseEvent('mouseenter'));
    jest.advanceTimersByTime(5000);
    expect(closed).not.toHaveBeenCalled();
    host.dispatchEvent(new MouseEvent('mouseleave'));
    jest.advanceTimersByTime(399);
    expect(closed).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('keeps counting on hover when pausing is off', () => {
    render({ message: 'Saved', delay: 500, pauseOnHover: false });
    host.dispatchEvent(new MouseEvent('mouseenter'));
    jest.advanceTimersByTime(500);
    expect(closed).toHaveBeenCalled();
  });

  it('stays open without a delay and emits the action', () => {
    render({ message: 'Threat found', actionLabel: 'Open' });
    jest.advanceTimersByTime(60_000);
    expect(closed).not.toHaveBeenCalled();
    (host.querySelector('[data-testid="fpc-toast-action"]') as HTMLButtonElement).click();
    expect(action).toHaveBeenCalledTimes(1);
    (host.querySelector('.btn-close') as HTMLButtonElement).click();
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
