import { isOccupied, isTyping } from './keyboard-target.utils';

describe('target of a shortcut', () => {
  afterEach(() => document.body.replaceChildren());

  it('is a field in which someone types', () => {
    expect(isTyping(document.createElement('textarea'))).toBe(true);
    expect(isTyping(document.createElement('div'))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });

  it('is occupied by a dialog or a code editor', () => {
    document.body.innerHTML = '<div class="monaco-editor"><i></i></div><p></p>';
    expect(isOccupied(document.querySelector('i'))).toBe(true);
    expect(isOccupied(document.querySelector('p'))).toBe(false);

    document.body.innerHTML = '<div class="modal show"></div>';
    expect(isOccupied(null)).toBe(true);
  });
});
