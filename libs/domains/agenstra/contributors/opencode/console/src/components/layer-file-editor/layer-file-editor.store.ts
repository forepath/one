import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import type { LayerFilesTarget, OpencodeLayerFileDto } from '../../types/layer-files.types';
import { findParentDirectory, isSameOrBelow, looksLikeFile } from '../../utils/layer-file-paths.utils';

const AUTOSAVE_DELAY_MS = 1500;

/** The open file of a level: its text, its changes and how they are saved. */
@Injectable()
export class LayerFileEditorStore {
  private readonly files = inject(LayerFilesFacade);
  private readonly changed = new Subject<void>();
  private target: LayerFilesTarget = { scope: 'global', clientId: null };

  /** Directory at the top of the tree. */
  readonly treeRoot = signal('.');
  readonly selectedPath = signal<string | null>(null);
  readonly content = signal('');
  readonly dirty = signal(false);
  readonly autosaveEnabled = signal(false);
  /** Until the wanted entry is found or created. */
  readonly starting = signal(true);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  private readonly shouldSaveItself = computed(() => this.autosaveEnabled() && this.dirty());

  constructor() {
    this.changed
      .pipe(debounceTime(AUTOSAVE_DELAY_MS), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.saveItself());

    let wasEnabled = false;

    // Who switches it on expects that the changes until then are saved, too.
    effect(() => {
      const isEnabled = this.autosaveEnabled();

      if (isEnabled && !wasEnabled && this.dirty()) setTimeout(() => this.saveItself());

      wasEnabled = isEnabled;
    });
  }

  /** Opens a path of the configuration. What does not exist yet is created. */
  start(target: LayerFilesTarget, wantedPath: string): void {
    const path = wantedPath.trim();

    this.target = target;
    this.starting.set(true);
    this.error.set(null);

    if (!path || path === '.' || path === './') {
      this.showDirectory('.');

      return;
    }

    this.files.ensureFile(target, path).subscribe((entry) => {
      if (entry?.entryKind === 'file') {
        this.showFile(entry);
      } else if (!entry && looksLikeFile(path)) {
        this.showDirectory(findParentDirectory(path) ?? '.');
        this.open(path);
      } else {
        this.showDirectory(entry?.path ?? path);
      }
    });
  }

  open(path: string): void {
    this.loading.set(true);
    this.selectedPath.set(path);
    this.error.set(null);
    this.files.findFile(this.target, path).subscribe((file) => {
      this.setText(file?.content ?? '');
      this.loading.set(false);
    });
  }

  /** Closes the open file if this entry was removed. */
  closeRemoved(path: string): void {
    if (!isSameOrBelow(this.selectedPath() ?? '', path)) return;

    this.selectedPath.set(null);
    this.setText('');
  }

  changeText(value: string): void {
    this.content.set(value);
    this.dirty.set(true);

    if (this.autosaveEnabled()) this.changed.next();
  }

  save(): void {
    const path = this.selectedPath();

    if (!path || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    this.files.saveFile(this.target, path, this.content()).subscribe({
      next: () => {
        this.dirty.set(false);
        this.saving.set(false);
      },
      error: (error: { message?: string }) => {
        this.error.set(error.message ?? $localize`:@@opencode-layerFileSaveFailed:Failed to save file`);
        this.saving.set(false);
      },
    });
  }

  private saveItself(): void {
    if (this.shouldSaveItself()) this.save();
  }

  private showDirectory(path: string): void {
    this.treeRoot.set(path);
    this.selectedPath.set(null);
    this.starting.set(false);
  }

  /** The tree starts at the directory of the file, so that the files next to it are there. */
  private showFile({ path, content }: OpencodeLayerFileDto): void {
    this.treeRoot.set(findParentDirectory(path) ?? '.');
    this.selectedPath.set(path);
    this.setText(content);
    this.starting.set(false);
  }

  private setText(content: string): void {
    this.content.set(content);
    this.dirty.set(false);
  }
}
