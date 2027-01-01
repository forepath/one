import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  OpencodeLayerFilesService,
  type OpencodeLayerFileDto,
  type OpencodeLayerFileEntryKind,
  type OpencodeLayerFileListDto,
  type OpencodeLayerFileListEntryDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import {
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcContextMenuComponent,
  FpcSpinnerComponent,
  FpcTreeActionsDirective,
  FpcTreeComponent,
  type FpcMenuItem,
  type FpcTreeCommand,
  type FpcTreeContextMenuEvent,
  type FpcTreeDraft,
  type FpcTreeNode,
} from '@forepath/shared/frontend/ui-components';
import { Observable, lastValueFrom, of } from 'rxjs';
import { catchError, map, take } from 'rxjs/operators';

import { fileIconNameForName } from '../../file-editor/file-icon.util';
import {
  buildClipboardEntries,
  getClipboardModeForPath,
  resolveCutDestinationPath,
  resolvePasteDestinationPath,
  resolvePasteTargetDirectory,
  type FileTreeClipboardState,
} from '../../file-editor/file-tree/file-tree-clipboard.util';
import {
  getParentPath,
  getPathBasename,
  getTopmostSelectedPaths,
  joinFileTreePath,
} from '../../file-editor/file-tree/file-tree-selection.util';

export interface LayerTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: LayerTreeNode[];
  expanded?: boolean;
  loading?: boolean;
}

const CLIPBOARD_TONE = { copy: 'success', cut: 'warning' } as const;

function collectExpandedPaths(nodes: readonly LayerTreeNode[]): string[] {
  return nodes.flatMap((node) => (node.expanded ? [node.path, ...collectExpandedPaths(node.children ?? [])] : []));
}

/**
 * Expandable layer-VFS tree (no NgRx). Mirrors file-tree selection / clipboard UX
 * against {@link OpencodeLayerFilesService}.
 */
@Component({
  selector: 'framework-layer-file-tree',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcContextMenuComponent,
    FpcSpinnerComponent,
    FpcTreeActionsDirective,
    FpcTreeComponent,
  ],
  templateUrl: './layer-file-tree.component.html',
  styleUrl: './layer-file-tree.component.scss',
})
export class LayerFileTreeComponent implements OnInit {
  private readonly layerFiles = inject(OpencodeLayerFilesService);

  readonly scope = input.required<'global' | 'workspace'>();
  readonly clientId = input<string | null>(null);
  /** Virtual listing root (`.` for whole layer VFS). */
  readonly treeRoot = input<string>('.');
  /** File currently open in the editor (open wash). */
  readonly openPath = input<string | null>(null);
  /** Expand these directories after the initial root load. */
  readonly initialExpandPaths = input<string[]>([]);

  readonly fileSelect = output<string>();
  readonly selectionChange = output<string[]>();
  readonly treeError = output<string | null>();
  /** Fired when a selected open file is deleted or cut away. */
  readonly openPathRemoved = output<string>();

  readonly loading = signal(true);
  readonly treeNodes = signal<LayerTreeNode[]>([]);
  readonly selectedPaths = signal<readonly string[]>([]);
  readonly clipboard = signal<FileTreeClipboardState | null>(null);
  readonly creatingItem = signal<{ parentPath: string; type: 'file' | 'directory' } | null>(null);
  /** Entry whose menu is open, and where. */
  readonly contextMenu = signal<FpcTreeContextMenuEvent | null>(null);
  readonly deleteModalOpen = signal(false);
  readonly pendingDeletePaths = signal<string[]>([]);
  readonly busy = signal(false);

  protected readonly commands: readonly FpcTreeCommand[] = ['copy', 'cut', 'paste', 'delete'];
  protected readonly nodes = computed(() => this.treeNodes().map((node) => this.toTreeNode(node)));
  protected readonly expandedPaths = computed(() => collectExpandedPaths(this.treeNodes()));
  protected readonly draft = computed<FpcTreeDraft | null>(() => {
    const creating = this.creatingItem();

    return creating
      ? {
          parentId: creating.parentPath === this.treeRoot() ? null : creating.parentPath,
          icon: creating.type === 'directory' ? 'folder' : 'file-earmark',
          placeholder: creating.type === 'directory' ? 'Directory name' : 'File name',
        }
      : null;
  });
  protected readonly menuItems = computed<FpcMenuItem[]>(() => {
    const node = this.contextMenu()?.node;

    return [
      {
        id: 'new-file',
        icon: 'file-earmark-plus',
        label: $localize`:@@featureFileTree-contextNewFile:New File`,
      },
      {
        id: 'new-directory',
        icon: 'folder-plus',
        label: $localize`:@@featureFileTree-contextNewDirectory:New Directory`,
      },
      ...(node?.hasChildren
        ? [
            {
              id: 'refresh',
              icon: 'arrow-clockwise',
              label: $localize`:@@featureFileTree-contextRefresh:Refresh`,
              dividerBefore: true,
            },
          ]
        : []),
      {
        id: 'copy',
        icon: 'clipboard',
        label: $localize`:@@featureFileTree-contextCopy:Copy`,
        dividerBefore: true,
      },
      { id: 'cut', icon: 'scissors', label: $localize`:@@featureFileTree-contextCut:Cut` },
      ...(this.clipboard()
        ? [{ id: 'paste', icon: 'clipboard-check', label: $localize`:@@featureFileTree-contextPaste:Paste` }]
        : []),
      {
        id: 'delete',
        icon: 'trash',
        label: $localize`:@@featureFileTree-contextDelete:Delete`,
        danger: true,
        dividerBefore: true,
      },
    ];
  });

  constructor() {
    effect(() => {
      this.selectionChange.emit([...this.selectedPaths()]);
    });
  }

  ngOnInit(): void {
    void this.bootstrap();
  }

  protected onNodeActivate(node: FpcTreeNode): void {
    if (!node.hasChildren) this.fileSelect.emit(node.id);
  }

  protected onExpandedChange(paths: readonly string[]): void {
    const before = new Set(this.expandedPaths());
    const after = new Set(paths);

    for (const path of before) {
      const node = after.has(path) ? null : this.findNode(path);

      if (node) this.collapseDirectory(node);
    }

    for (const path of after) {
      const node = before.has(path) ? null : this.findNode(path);

      if (node) void this.expandDirectory(node);
    }
  }

  protected onCommand(command: FpcTreeCommand): void {
    if (command === 'copy') this.copySelection();
    else if (command === 'cut') this.cutSelection();
    else if (command === 'paste') void this.pasteSelection();
    else if (command === 'delete') this.requestDelete();
  }

  protected onMenuItem(item: FpcMenuItem): void {
    const node = this.contextMenu()?.node;

    if (!node) return;

    const directory = node.hasChildren ? node.id : this.parentOf(node.id);

    if (item.id === 'new-file') this.startCreate('file', directory);
    else if (item.id === 'new-directory') this.startCreate('directory', directory);
    else if (item.id === 'refresh') void this.refreshFolder(node.id);
    else if (item.id === 'delete') this.requestDelete(node.id);
    else this.onCommand(item.id as FpcTreeCommand);
  }

  startCreate(type: 'file' | 'directory', parentPath: string): void {
    const parent = parentPath || this.treeRoot();

    if (parent !== this.treeRoot()) {
      const node = this.findNode(parent);

      if (node && !node.expanded) {
        void this.expandDirectory(node);
      }
    }

    this.creatingItem.set({ parentPath: parent, type });
  }

  cancelCreate(): void {
    this.creatingItem.set(null);
  }

  confirmCreate(name: string): void {
    const creating = this.creatingItem();

    if (!creating || !name || name.includes('/') || name.includes('\\') || name === '..') {
      return;
    }

    const path = this.joinPath(creating.parentPath, name);

    this.busy.set(true);
    this.treeError.emit(null);
    this.createEntry(path, creating.type)
      .pipe(take(1))
      .subscribe({
        next: async (dto) => {
          this.cancelCreate();
          await this.refreshFolder(creating.parentPath);

          if (dto.entryKind === 'file') {
            this.selectedPaths.set([dto.path]);
            this.fileSelect.emit(dto.path);
          }

          this.busy.set(false);
        },
        error: (err: { message?: string }) => {
          this.treeError.emit(err.message ?? $localize`:@@featureAgentConfig-layerFileSaveFailed:Failed to save file`);
          this.busy.set(false);
        },
      });
  }

  requestDelete(path?: string): void {
    const paths = path
      ? getTopmostSelectedPaths(this.selectedPaths().includes(path) ? this.selectedPaths() : [path])
      : getTopmostSelectedPaths(this.selectedPaths());

    if (paths.length === 0) {
      return;
    }

    this.pendingDeletePaths.set(paths);
    this.deleteModalOpen.set(true);
  }

  confirmDelete(): void {
    const paths = [...this.pendingDeletePaths()];

    this.deleteModalOpen.set(false);
    this.pendingDeletePaths.set([]);

    if (paths.length === 0) {
      return;
    }

    this.busy.set(true);
    this.treeError.emit(null);

    void (async () => {
      try {
        for (const path of paths) {
          await lastValueFrom(this.deleteEntry(path).pipe(catchError(() => of(null))));
        }

        const open = this.openPath();

        if (open && paths.some((p) => open === p || open.startsWith(`${p}/`))) {
          this.openPathRemoved.emit(open);
        }

        this.selectedPaths.set([]);
        await this.refreshAffectedParents(paths);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        this.treeError.emit(message);
      } finally {
        this.busy.set(false);
      }
    })();
  }

  copySelection(): void {
    const entries = buildClipboardEntries(new Set(this.selectedPaths()), (path) => this.findNode(path)?.type ?? null);

    if (entries.length === 0) {
      return;
    }

    this.clipboard.set({ mode: 'copy', entries });
  }

  cutSelection(): void {
    const entries = buildClipboardEntries(new Set(this.selectedPaths()), (path) => this.findNode(path)?.type ?? null);

    if (entries.length === 0) {
      return;
    }

    this.clipboard.set({ mode: 'cut', entries });
  }

  async pasteSelection(): Promise<void> {
    const clip = this.clipboard();

    if (!clip || this.busy()) {
      return;
    }

    const focus = this.selectedPaths().at(-1) ?? this.openPath() ?? this.treeRoot();
    const target = resolvePasteTargetDirectory(focus, (path) => this.findNode(path)?.type ?? null);

    if (target !== this.treeRoot()) {
      const node = this.findNode(target);

      if (node && !node.expanded) {
        await this.expandDirectory(node);
      }
    }

    const siblings = await this.listChildren(target);
    const existingNames = siblings.map((entry) => entry.name);

    this.busy.set(true);
    this.treeError.emit(null);

    try {
      for (const entry of clip.entries) {
        if (clip.mode === 'cut' && (target === entry.path || target.startsWith(`${entry.path}/`))) {
          continue;
        }

        const destination =
          clip.mode === 'cut'
            ? resolveCutDestinationPath(entry, target, existingNames)
            : resolvePasteDestinationPath(entry, target, existingNames);

        existingNames.push(getPathBasename(destination));
        await this.copyPathRecursive(entry.path, entry.type, destination);

        if (clip.mode === 'cut') {
          await lastValueFrom(this.deleteEntry(entry.path).pipe(catchError(() => of(null))));
        }
      }

      if (clip.mode === 'cut') {
        this.clipboard.set(null);
      }

      await this.refreshFolder(target);
      await this.refreshAffectedParents(clip.entries.map((entry) => entry.path));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      this.treeError.emit(message);
    } finally {
      this.busy.set(false);
    }
  }

  refreshRoot(): void {
    void this.loadRoot();
  }

  async refreshFolder(path: string): Promise<void> {
    if (path === this.treeRoot() || path === '.') {
      await this.loadRoot();

      return;
    }

    const node = this.findNode(path);

    if (!node || node.type !== 'directory') {
      await this.loadRoot();

      return;
    }

    node.loading = true;
    this.treeNodes.update((nodes) => [...nodes]);

    try {
      const children = await this.listChildren(path);

      node.children = children.map((entry) => this.toNode(entry));
      node.expanded = true;
      node.loading = false;
      this.treeNodes.update((nodes) => [...nodes]);
    } catch (error: unknown) {
      node.loading = false;
      this.treeNodes.update((nodes) => [...nodes]);
      const message = error instanceof Error ? error.message : String(error);

      this.treeError.emit(message);
    }
  }

  private async bootstrap(): Promise<void> {
    await this.loadRoot();

    for (const path of this.initialExpandPaths()) {
      const node = this.findNode(path);

      if (node?.type === 'directory') {
        await this.expandDirectory(node);
      }
    }
  }

  private async loadRoot(): Promise<void> {
    this.loading.set(true);
    this.treeError.emit(null);

    try {
      const children = await this.listChildren(this.treeRoot());

      this.treeNodes.set(children.map((entry) => this.toNode(entry)));
    } catch (error: unknown) {
      this.treeNodes.set([]);
      const message = error instanceof Error ? error.message : String(error);

      this.treeError.emit(message);
    } finally {
      this.loading.set(false);
    }
  }

  private collapseDirectory(node: LayerTreeNode): void {
    node.expanded = false;
    node.children = undefined;
    this.treeNodes.update((nodes) => [...nodes]);
  }

  private async expandDirectory(node: LayerTreeNode): Promise<void> {
    if (node.type !== 'directory') {
      return;
    }

    node.loading = true;
    node.expanded = true;
    this.treeNodes.update((nodes) => [...nodes]);

    try {
      const children = await this.listChildren(node.path);

      node.children = children.map((entry) => this.toNode(entry));
    } catch (error: unknown) {
      node.expanded = false;
      const message = error instanceof Error ? error.message : String(error);

      this.treeError.emit(message);
    } finally {
      node.loading = false;
      this.treeNodes.update((nodes) => [...nodes]);
    }
  }

  private async copyPathRecursive(
    sourcePath: string,
    type: 'file' | 'directory',
    destinationPath: string,
  ): Promise<void> {
    if (type === 'directory') {
      await lastValueFrom(this.createEntry(destinationPath, 'directory'));
      const children = await this.listChildren(sourcePath);

      for (const child of children) {
        const childDest = this.joinPath(destinationPath, child.name);

        await this.copyPathRecursive(child.path, child.entryKind, childDest);
      }

      return;
    }

    const dto = await lastValueFrom(
      this.getFile(sourcePath).pipe(catchError((): Observable<OpencodeLayerFileDto | null> => of(null))),
    );

    try {
      await lastValueFrom(this.createEntry(destinationPath, 'file', dto?.content ?? ''));
    } catch {
      await lastValueFrom(this.putFile(destinationPath, dto?.content ?? ''));
    }
  }

  private toTreeNode(node: LayerTreeNode): FpcTreeNode {
    const isDirectory = node.type === 'directory';
    const clipboardMode = getClipboardModeForPath(this.clipboard(), node.path);

    return {
      id: node.path,
      label: node.name,
      icon: isDirectory ? (node.expanded ? 'folder2-open' : 'folder') : fileIconNameForName(node.name),
      hasChildren: isDirectory,
      children: node.children?.map((child) => this.toTreeNode(child)),
      loading: node.loading,
      tone: clipboardMode ? CLIPBOARD_TONE[clipboardMode] : this.openPath() === node.path ? 'info' : null,
    };
  }

  private parentOf(path: string): string {
    const parent = getParentPath(path);

    return parent === '.' ? this.treeRoot() : parent;
  }

  private async refreshAffectedParents(paths: string[]): Promise<void> {
    const parents = new Set<string>();

    for (const path of paths) {
      parents.add(this.parentOf(path));
    }

    for (const parent of parents) {
      await this.refreshFolder(parent);
    }
  }

  private toNode(entry: OpencodeLayerFileListEntryDto): LayerTreeNode {
    return {
      name: entry.name,
      path: entry.path,
      type: entry.entryKind,
      expanded: false,
    };
  }

  private findNode(path: string, nodes: LayerTreeNode[] = this.treeNodes()): LayerTreeNode | null {
    for (const node of nodes) {
      if (node.path === path) {
        return node;
      }

      if (node.children?.length) {
        const found = this.findNode(path, node.children);

        if (found) {
          return found;
        }
      }
    }

    return null;
  }

  private joinPath(parent: string, name: string): string {
    if (!parent || parent === '.' || parent === './') {
      return name;
    }

    if (parent === '/') {
      return `/${name}`;
    }

    return joinFileTreePath(parent, name);
  }

  private listChildren(path: string): Promise<OpencodeLayerFileListEntryDto[]> {
    return lastValueFrom(
      this.listDir(path).pipe(
        map((listed) => listed.entries),
        catchError(() => of([] as OpencodeLayerFileListEntryDto[])),
        take(1),
      ),
    );
  }

  private listDir(path: string): Observable<OpencodeLayerFileListDto> {
    if (this.scope() === 'global') {
      return this.layerFiles.listGlobal(path);
    }

    const clientId = this.clientId();

    return clientId ? this.layerFiles.listWorkspace(clientId, path) : of({ path, entries: [] });
  }

  private getFile(path: string): Observable<OpencodeLayerFileDto | null> {
    if (this.scope() === 'global') {
      return this.layerFiles.getGlobal(path);
    }

    const clientId = this.clientId();

    return clientId ? this.layerFiles.getWorkspace(clientId, path) : of(null);
  }

  private putFile(path: string, content: string): Observable<OpencodeLayerFileDto> {
    if (this.scope() === 'global') {
      return this.layerFiles.putGlobal(path, content);
    }

    const clientId = this.clientId();

    if (!clientId) {
      return of({} as OpencodeLayerFileDto);
    }

    return this.layerFiles.putWorkspace(clientId, path, content);
  }

  private createEntry(
    path: string,
    entryKind: OpencodeLayerFileEntryKind,
    content = '',
  ): Observable<OpencodeLayerFileDto> {
    if (this.scope() === 'global') {
      return this.layerFiles.createGlobal(path, entryKind, content);
    }

    const clientId = this.clientId();

    if (!clientId) {
      return of({} as OpencodeLayerFileDto);
    }

    return this.layerFiles.createWorkspace(clientId, path, entryKind, content);
  }

  private deleteEntry(path: string): Observable<{ ok: true }> {
    if (this.scope() === 'global') {
      return this.layerFiles.deleteGlobal(path);
    }

    const clientId = this.clientId();

    if (!clientId) {
      return of({ ok: true as const });
    }

    return this.layerFiles.deleteWorkspace(clientId, path);
  }
}
