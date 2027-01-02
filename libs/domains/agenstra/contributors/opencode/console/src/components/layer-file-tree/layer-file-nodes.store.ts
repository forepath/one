import { Injectable, computed, inject, signal } from '@angular/core';
import { getParentPath } from '@forepath/agenstra/frontend/util-file-tree';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import type {
  LayerFileNode,
  LayerFilesTarget,
  LayerFileTreeHost,
  OpencodeLayerFileListEntryDto,
} from '../../types/layer-files.types';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const expandedPathsOf = (nodes: readonly LayerFileNode[]): string[] =>
  nodes.flatMap((node) => (node.expanded ? [node.path, ...expandedPathsOf(node.children ?? [])] : []));

/** Directories and files of the tree. Directories are loaded when they open. */
@Injectable()
export class LayerFileNodesStore {
  private readonly files = inject(LayerFilesFacade);
  private host: LayerFileTreeHost | null = null;

  readonly nodes = signal<LayerFileNode[]>([]);
  readonly loading = signal(true);
  readonly expandedPaths = computed(() => expandedPathsOf(this.nodes()));

  get root(): string {
    return this.host?.root() ?? '.';
  }

  get target(): LayerFilesTarget {
    return this.host?.target() ?? { scope: 'global', clientId: null };
  }

  get openPath(): string | null {
    return this.host?.openPath() ?? null;
  }

  connect(host: LayerFileTreeHost): void {
    this.host = host;
  }

  /** Shows a message above the tree, or removes it. */
  report(error: unknown): void {
    this.host?.reportError(error === null ? null : messageOf(error));
  }

  listEntries(path: string): Promise<OpencodeLayerFileListEntryDto[]> {
    return this.files.listEntries(this.target, path);
  }

  findNode(path: string, nodes: readonly LayerFileNode[] = this.nodes()): LayerFileNode | null {
    for (const node of nodes) {
      const found = node.path === path ? node : this.findNode(path, node.children ?? []);

      if (found) return found;
    }

    return null;
  }

  /** The directory of an entry, as the tree shows it. */
  parentOf(path: string): string {
    const parent = getParentPath(path);

    return parent === '.' ? this.root : parent;
  }

  async loadRoot(): Promise<void> {
    this.loading.set(true);
    this.report(null);

    try {
      this.nodes.set(await this.loadNodes(this.root));
    } catch (error) {
      this.nodes.set([]);
      this.report(error);
    } finally {
      this.loading.set(false);
    }
  }

  /** Opens and closes directories until exactly these are open. */
  showExpanded(paths: readonly string[]): void {
    const before = new Set(this.expandedPaths());
    const after = new Set(paths);

    for (const path of before) {
      const node = after.has(path) ? null : this.findNode(path);

      if (node) this.collapse(node);
    }

    for (const path of after) {
      const node = before.has(path) ? null : this.findNode(path);

      if (node) void this.expand(node);
    }
  }

  async expand(node: LayerFileNode): Promise<void> {
    if (node.type !== 'directory') return;

    Object.assign(node, { loading: true, expanded: true });
    this.showChanges();

    try {
      node.children = await this.loadNodes(node.path);
    } catch (error) {
      node.expanded = false;
      this.report(error);
    } finally {
      node.loading = false;
      this.showChanges();
    }
  }

  /** Opens a directory if it is in the tree and closed. */
  async openDirectory(path: string): Promise<void> {
    const node = path === this.root ? null : this.findNode(path);

    if (node && !node.expanded) await this.expand(node);
  }

  async refresh(path: string): Promise<void> {
    const node = path === this.root || path === '.' ? null : this.findNode(path);

    if (node?.type !== 'directory') return this.loadRoot();

    node.loading = true;
    this.showChanges();

    try {
      Object.assign(node, { children: await this.loadNodes(path), expanded: true });
    } catch (error) {
      this.report(error);
    } finally {
      node.loading = false;
      this.showChanges();
    }
  }

  /** Loads the directories of these entries again. */
  async refreshParents(paths: readonly string[]): Promise<void> {
    for (const parent of new Set(paths.map((path) => this.parentOf(path)))) await this.refresh(parent);
  }

  private collapse(node: LayerFileNode): void {
    Object.assign(node, { expanded: false, children: undefined });
    this.showChanges();
  }

  private async loadNodes(path: string): Promise<LayerFileNode[]> {
    return (await this.listEntries(path)).map(({ name, path: entryPath, entryKind }) => ({
      name,
      path: entryPath,
      type: entryKind,
      expanded: false,
    }));
  }

  private showChanges(): void {
    this.nodes.update((nodes) => [...nodes]);
  }
}
