import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { ComposeDraft } from '@decabill/container-manager-api';

import { NEW_COMPOSE_TEMPLATE } from '../../constants/container-manager.constants';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';

/** Files of the compose project that is being written. Lives with the tab, which can prefill it. */
@Injectable()
export class ComposeEditorStore {
  private readonly facade = inject(ContainerManagerFacade);
  private readonly tab = inject(ContainerManagerTabStore);
  private readonly template = signal<string | null>(null);
  private readonly remarks = signal<readonly string[]>([]);
  private loadedFor: string | null = null;

  readonly name = signal('');
  readonly yaml = signal('');
  readonly env = signal('');
  /** The values of an existing `.env` stay hidden until somebody wants to see them. */
  readonly envRevealed = signal(false);
  readonly pull = signal(false);
  readonly renewVolumes = signal(false);
  /** Template of another add-on that the files come from. */
  readonly origin = this.template.asReadonly();
  readonly notes = this.remarks.asReadonly();

  constructor() {
    // The files of an existing project arrive later, and only once: what is typed meanwhile stays.
    effect(() => {
      const editor = this.tab.composeEditor();
      const files = editor?.files;

      untracked(() => {
        if (files && this.loadedFor !== files.name) {
          this.loadedFor = files.name;
          this.name.set(files.name);
          this.yaml.set(files.composeYaml);
          this.env.set(files.env);
        }

        if (!editor) this.loadedFor = null;
      });
    });
  }

  /** Opens the editor for a new project, prefilled when another add-on prepared its files. */
  create(draft: ComposeDraft | null = null): void {
    this.template.set(draft?.origin ?? null);
    this.remarks.set(draft?.notes ?? []);
    this.envRevealed.set(!draft);
    this.name.set(draft?.name ?? '');
    this.yaml.set(draft?.composeYaml ?? NEW_COMPOSE_TEMPLATE);
    this.env.set(draft?.env ?? '');
    this.pull.set(true);
    this.renewVolumes.set(false);
    this.tab.openComposeEditor(null);
  }

  edit(name: string): void {
    this.envRevealed.set(false);
    this.yaml.set('');
    this.env.set('');
    this.pull.set(false);
    this.renewVolumes.set(false);
    this.tab.openComposeEditor(name);
  }

  close(): void {
    this.facade.closeComposeEditor();
  }

  save(): void {
    const editor = this.tab.composeEditor();

    if (!editor) return;

    const origin = this.origin();

    this.facade.saveCompose(editor.name ?? this.name().trim(), editor.name === null, {
      composeYaml: this.yaml(),
      env: this.env(),
      pull: this.pull(),
      renewVolumes: this.renewVolumes(),
      ...(editor.name === null && origin ? { origin } : {}),
    });
  }
}
