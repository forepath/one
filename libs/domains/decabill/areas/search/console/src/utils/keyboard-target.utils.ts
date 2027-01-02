export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Dialogs keep their unsaved input; code editors use Ctrl + K themselves. */
export function isOccupied(target: EventTarget | null): boolean {
  return (
    document.querySelector('.modal.show') !== null || (target instanceof Element && !!target.closest('.monaco-editor'))
  );
}
