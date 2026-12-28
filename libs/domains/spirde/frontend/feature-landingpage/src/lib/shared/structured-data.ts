import { DestroyRef, DOCUMENT, inject } from '@angular/core';

/**
 * Adds a JSON-LD block to the head while the component lives (also in the prerendered HTML). With an `id` the block of
 * the server render is replaced on the client, not duplicated. Call it in an injection context.
 */
export function useStructuredData(id: string, data: Record<string, unknown>): void {
  const document = inject(DOCUMENT);
  const elementId = `structured-data-${id}`;

  document.getElementById(elementId)?.remove();

  const script = document.createElement('script');

  script.id = elementId;
  script.type = 'application/ld+json';
  // `<` must not end the script element.
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
  document.head.appendChild(script);
  inject(DestroyRef).onDestroy(() => script.remove());
}
