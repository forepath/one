import { TestBed } from '@angular/core/testing';

import { createEditor, showSection } from '../../testing/editor.testing';
import { SecretsStore } from '../configuration-editor/secrets.store';

import { SecretKeysComponent } from './secret-keys.component';

const INPUTS = {
  entryKey: 'mine',
  names: ['TOKEN'],
  idPrefix: 'secret_',
  label: 'Secrets',
  emptyText: 'None',
  nameLabel: 'Name',
  placeholder: 'NAME',
};

describe('SecretKeysComponent', () => {
  it('takes values, new names and removes names', async () => {
    createEditor({ secretKeys: ['TOKEN'] });
    const page = await showSection(SecretKeysComponent, INPUTS);
    const events: string[] = [];

    page.fixture.componentInstance.added.subscribe(() => events.push(page.fixture.componentInstance.draft()));
    page.fixture.componentInstance.removed.subscribe((name) => events.push(`-${name}`));
    await page.enter('#secret_mine_TOKEN', 'value');
    expect(TestBed.inject(SecretsStore).secretDrafts()).toEqual({ TOKEN: 'value' });
    expect(page.element.querySelector('.agent-config-editor__secret-dirty')).not.toBeNull();

    await page.enter('[placeholder="NAME"]', 'NEW');
    await page.press('Add');
    page.element.querySelector<HTMLElement>('.bi-trash, .bi-x-lg, .bi-x')?.closest('button')?.click();

    expect(events).toEqual(['NEW', '-TOKEN']);
  });

  it('only takes values where names are fixed', async () => {
    createEditor();
    const page = await showSection(SecretKeysComponent, { ...INPUTS, changeable: false });

    expect(page.element.querySelector('[placeholder="NAME"]')).toBeNull();
    expect(page.field('#secret_mine_TOKEN').disabled).toBe(false);

    page.fixture.componentRef.setInput('valuesLocked', true);
    await page.settle();
    expect(page.field('#secret_mine_TOKEN').disabled).toBe(true);
  });
});
