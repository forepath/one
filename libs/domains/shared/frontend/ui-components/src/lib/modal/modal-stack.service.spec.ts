import { TestBed } from '@angular/core/testing';

import { FpcModalStackService } from './modal-stack.service';

describe('FpcModalStackService', () => {
  const form = {};
  const question = {};
  let stack: FpcModalStackService;

  beforeEach(() => {
    stack = TestBed.inject(FpcModalStackService);
  });

  it('keeps the page from scrolling until the last modal is gone', () => {
    stack.add(form, false);
    stack.add(question, false);
    stack.remove(question);
    expect(document.body.classList).toContain('modal-open');

    stack.remove(form);
    expect(document.body.classList).not.toContain('modal-open');
  });

  it('covers the others only when asked to, and returns the focus once', () => {
    const field = document.body.appendChild(document.createElement('input'));

    field.focus();
    stack.add(form, false);
    expect(stack.isCovered(form)).toBe(false);

    stack.add(question, true);
    expect([stack.isCovered(form), stack.isCovered(question)]).toEqual([true, false]);
    expect(stack.remove(question)).toBe(field);
    expect(stack.isCovered(form)).toBe(false);
    expect(stack.remove(question)).toBeNull();

    stack.remove(form);
    field.remove();
  });

  it('does not return a field that is gone', () => {
    const field = document.body.appendChild(document.createElement('input'));

    field.focus();
    stack.add(question, true);
    field.remove();

    expect(stack.remove(question)).toBeNull();
  });
});
