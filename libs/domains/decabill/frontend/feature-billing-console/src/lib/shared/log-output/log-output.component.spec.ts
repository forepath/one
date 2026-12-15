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
});
