import { TestBed } from '@angular/core/testing';

import { LogOutputComponent } from './log-output.component';

describe('LogOutputComponent', () => {
  function render(text: string, tone: 'default' | 'error' = 'default') {
    TestBed.configureTestingModule({ imports: [LogOutputComponent] });
    const fixture = TestBed.createComponent(LogOutputComponent);

    fixture.componentRef.setInput('text', text);
    fixture.componentRef.setInput('tone', tone);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  }

  it('renders one line per output line with highlighted tokens', () => {
    const element = render('INFO ready\nERROR failed on 10.0.0.1\n');

    expect(element.querySelectorAll('.log-output__line').length).toBe(2);
    expect(element.querySelector('.log-output__token--info')?.textContent).toBe('INFO');
    expect(element.querySelector('.log-output__token--error')?.textContent).toBe('ERROR');
    expect(element.querySelector('.log-output__token--ip')?.textContent).toBe('10.0.0.1');
  });

  it('never interprets output as HTML', () => {
    const element = render('<img src=x onerror=alert(1)> done');

    expect(element.querySelector('img')).toBeNull();
    expect(element.textContent).toContain('<img src=x onerror=alert(1)> done');
  });

  it('marks error streams', () => {
    expect(render('boom', 'error').querySelector('.log-output--error')).not.toBeNull();
  });

  it('shows given lines as they are, and says when they are live', () => {
    const fixture = TestBed.createComponent(LogOutputComponent);
    const log = () => (fixture.nativeElement as HTMLElement).querySelector('pre') as HTMLElement;

    fixture.componentRef.setInput('text', ['one', '']);
    fixture.detectChanges();
    expect(log().querySelectorAll('.log-output__line').length).toBe(2);
    expect(log().getAttribute('role')).toBeNull();
    fixture.componentRef.setInput('live', true);
    fixture.componentRef.setInput('look', 'panel');
    fixture.detectChanges();
    expect([log().getAttribute('role'), log().getAttribute('aria-live')]).toEqual(['log', 'polite']);
    expect(log().classList).toContain('log-output--panel');
  });

  it('stays at the end of live lines until somebody scrolls up', () => {
    const fixture = TestBed.createComponent(LogOutputComponent);
    const show = (...text: string[]) => {
      fixture.componentRef.setInput('text', text);
      TestBed.tick();
      fixture.detectChanges();
    };

    fixture.componentRef.setInput('live', true);
    show('one');

    const log = (fixture.nativeElement as HTMLElement).querySelector('pre') as HTMLElement;
    const scrollTo = (top: number) => {
      log.scrollTop = top;
      log.dispatchEvent(new Event('scroll'));
    };

    Object.defineProperty(log, 'scrollHeight', { value: 500 });
    Object.defineProperty(log, 'clientHeight', { value: 100 });
    show('one', 'two');
    expect(log.scrollTop).toBe(500);
    scrollTo(10);
    show('one', 'two', 'three');
    expect(log.scrollTop).toBe(10);
    scrollTo(390);
    show('four');
    expect(log.scrollTop).toBe(500);
  });
});
