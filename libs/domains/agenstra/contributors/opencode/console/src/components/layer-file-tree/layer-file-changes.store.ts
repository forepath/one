import { Injectable, inject, signal } from '@angular/core';
import {
  buildClipboardEntries,
  type FileTreeClipboardEntry,
  type FileTreeClipboardMode,
  type FileTreeClipboardState,
  getPathBasename,
  getTopmostSelectedPaths,
  resolveCutDestinationPath,
  resolvePasteDestinationPath,
  resolvePasteTargetDirectory,
} from '@forepath/agenstra/frontend/util-file-tree';
import { lastValueFrom } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import type { LayerFileDraft, OpencodeLayerFileDto, OpencodeLayerFileEntryKind } from '../../types/layer-files.types';
import { isSameOrBelow, joinLayerFilePath } from '../../utils/layer-file-paths.utils';

import { LayerFileNodesStore } from './layer-file-nodes.store';

const isForbiddenName = (name: string): boolean => !name || name.includes('/') || name.includes('\\') || name === '..';

/** Creates, copies, moves and deletes files of the tree. */
@Injectable()
export class LayerFileChangesStore {
  private readonly files = inject(LayerFilesFacade);
  private readonly tree = inject(LayerFileNodesStore);

  readonly selectedPaths = signal<readonly string[]>([]);
  readonly clipboard = signal<FileTreeClipboardState | null>(null);
  readonly draft = signal<LayerFileDraft | null>(null);
  readonly busy = signal(false);

  startDraft(type: OpencodeLayerFileEntryKind, directory: string): void {
    const parentPath = directory || this.tree.root;

    void this.tree.openDirectory(parentPath);
    this.draft.set({ parentPath, type });
  }

  cancelDraft(): void {
    this.draft.set(null);
  }

  /** Creates the entry and answers it if it is a file. Where that fails the name stays. */
  async saveDraft(name: string): Promise<OpencodeLayerFileDto | null> {
    const draft = this.draft();

    if (!draft || isForbiddenName(name)) return null;

    return this.change(
      async () => {
        const path = joinLayerFilePath(draft.parentPath, name);
        const created = await this.createEntry(path, draft.type);

        this.cancelDraft();
        await this.tree.refresh(draft.parentPath);

        if (created.entryKind !== 'file') return null;

        this.selectedPaths.set([created.path]);

        return created;
      },
      $localize`:@@opencode-layerFileSaveFailed:Failed to save file`,
    );
  }

  /** The entries to delete: the whole selection if the entry belongs to it, otherwise only the entry. */
  pathsToDelete(path?: string): string[] {
    const selected = this.selectedPaths();

    return getTopmostSelectedPaths(path && !selected.includes(path) ? [path] : selected);
  }

  /** Answers whether the open file is gone. */
  async deletePaths(paths: readonly string[]): Promise<boolean> {
    const isOpenFileGone = await this.change(async () => {
      for (const path of paths) await this.files.deleteFile(this.tree.target, path);

      const open = this.tree.openPath;

      this.selectedPaths.set([]);
      await this.tree.refreshParents(paths);

      return !!open && paths.some((path) => isSameOrBelow(open, path));
    });

    return isOpenFileGone ?? false;
  }

  takeSelection(mode: FileTreeClipboardMode): void {
    const entries = buildClipboardEntries(
      new Set(this.selectedPaths()),
      (path) => this.tree.findNode(path)?.type ?? null,
    );

    if (entries.length > 0) this.clipboard.set({ mode, entries });
  }

  async paste(): Promise<void> {
    const clipboard = this.clipboard();

    if (!clipboard || this.busy()) return;

    const focus = this.selectedPaths().at(-1) ?? this.tree.openPath ?? this.tree.root;
    const directory = resolvePasteTargetDirectory(focus, (path) => this.tree.findNode(path)?.type ?? null);

    await this.tree.openDirectory(directory);

    const names = (await this.tree.listEntries(directory)).map(({ name }) => name);

    await this.change(async () => {
      for (const entry of clipboard.entries) await this.pasteEntry(entry, clipboard.mode, directory, names);

      if (clipboard.mode === 'cut') this.clipboard.set(null);

      await this.tree.refresh(directory);
      await this.tree.refreshParents(clipboard.entries.map(({ path }) => path));
    });
  }

  private async pasteEntry(
    entry: FileTreeClipboardEntry,
    mode: FileTreeClipboardMode,
    directory: string,
    names: string[],
  ): Promise<void> {
    // A directory cannot move into itself.
    if (mode === 'cut' && isSameOrBelow(directory, entry.path)) return;

    const resolvePath = mode === 'cut' ? resolveCutDestinationPath : resolvePasteDestinationPath;
    const destination = resolvePath(entry, directory, names);

    names.push(getPathBasename(destination));
    await this.copyEntry(entry.path, entry.type, destination);

    if (mode === 'cut') await this.files.deleteFile(this.tree.target, entry.path);
  }

  private async copyEntry(source: string, type: OpencodeLayerFileEntryKind, destination: string): Promise<void> {
    if (type === 'directory') {
      await this.createEntry(destination, 'directory');

      for (const { name, path, entryKind } of await this.tree.listEntries(source)) {
        await this.copyEntry(path, entryKind, joinLayerFilePath(destination, name));
      }

      return;
    }

    const content = (await lastValueFrom(this.files.findFile(this.tree.target, source)))?.content ?? '';

    try {
      await this.createEntry(destination, 'file', content);
    } catch {
      await lastValueFrom(this.files.saveFile(this.tree.target, destination, content));
    }
  }

  private createEntry(
    path: string,
    entryKind: OpencodeLayerFileEntryKind,
    content = '',
  ): Promise<OpencodeLayerFileDto> {
    return lastValueFrom(this.files.createFile(this.tree.target, path, entryKind, content));
  }

  /** Runs a change and shows why it failed. `null` after a failure. */
  private async change<T>(run: () => Promise<T>, fallback?: string): Promise<T | null> {
    this.busy.set(true);
    this.tree.report(null);

    try {
      return await run();
    } catch (error) {
      this.tree.report((error as { message?: string } | null)?.message ?? fallback ?? error);

      return null;
    } finally {
      this.busy.set(false);
    }
  }
}
