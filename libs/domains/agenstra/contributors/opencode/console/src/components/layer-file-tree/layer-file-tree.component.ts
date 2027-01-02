import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { fileIconNameForName, getClipboardModeForPath } from '@forepath/agenstra/frontend/util-file-tree';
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

import { layerFileMenuItems } from '../../labels/layer-file-menu.labels';
import type { LayerFileNode, OpencodeLayerFileEntryKind } from '../../types/layer-files.types';

import { LayerFileChangesStore } from './layer-file-changes.store';
import { LayerFileNodesStore } from './layer-file-nodes.store';

const CLIPBOARD_TONE = { copy: 'success', cut: 'warning' } as const;

/** Files of a level as a tree, with the same keys and menus as the file tree of an environment. */
@Component({
  selector: 'opencode-layer-file-tree',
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
  providers: [LayerFileNodesStore, LayerFileChangesStore],
  templateUrl: './layer-file-tree.component.html',
  styleUrl: './layer-file-tree.component.scss',
})
export class LayerFileTreeComponent implements OnInit {
  protected readonly tree = inject(LayerFileNodesStore);
  protected readonly changes = inject(LayerFileChangesStore);

  readonly scope = input.required<'global' | 'workspace'>();
  readonly clientId = input<string | null>(null);
  /** Directory at the top of the tree, `.` for all files. */
  readonly treeRoot = input<string>('.');
  /** File in the editor. */
  readonly openPath = input<string | null>(null);
  /** Directories that are open at the start. */
  readonly initialExpandPaths = input<string[]>([]);

  readonly fileSelect = output<string>();
  readonly selectionChange = output<string[]>();
  readonly treeError = output<string | null>();
  /** The open file was deleted. */
  readonly openPathRemoved = output<string>();

  /** Entry whose menu is open, and where. */
  readonly contextMenu = signal<FpcTreeContextMenuEvent | null>(null);
  readonly deleteModalOpen = signal(false);
  readonly pendingDeletePaths = signal<string[]>([]);

  protected readonly commands: readonly FpcTreeCommand[] = ['copy', 'cut', 'paste', 'delete'];
  protected readonly nodes = computed(() => this.tree.nodes().map((node) => this.toTreeNode(node)));
  protected readonly draft = computed<FpcTreeDraft | null>(() => {
    const draft = this.changes.draft();

    return draft
      ? {
          parentId: draft.parentPath === this.treeRoot() ? null : draft.parentPath,
          icon: draft.type === 'directory' ? 'folder' : 'file-earmark',
          placeholder: draft.type === 'directory' ? 'Directory name' : 'File name',
        }
      : null;
  });
  protected readonly menuItems = computed<FpcMenuItem[]>(() =>
    layerFileMenuItems({
      isDirectory: this.contextMenu()?.node.hasChildren ?? false,
      canPaste: this.changes.clipboard() !== null,
    }),
  );

  constructor() {
    this.tree.connect({
      target: () => ({ scope: this.scope(), clientId: this.clientId() }),
      root: this.treeRoot,
      openPath: this.openPath,
      reportError: (message) => this.treeError.emit(message),
    });
    effect(() => this.selectionChange.emit([...this.changes.selectedPaths()]));
  }

  ngOnInit(): void {
    void this.loadAtStart();
  }

  startCreate(type: OpencodeLayerFileEntryKind, directory: string): void {
    this.changes.startDraft(type, directory);
  }

  isCreatingAtTop(type: OpencodeLayerFileEntryKind): boolean {
    const draft = this.changes.draft();

    return draft?.parentPath === this.treeRoot() && draft.type === type;
  }

  requestDelete(path?: string): void {
    const paths = this.changes.pathsToDelete(path);

    if (paths.length === 0) return;

    this.pendingDeletePaths.set(paths);
    this.deleteModalOpen.set(true);
  }

  async confirmDelete(): Promise<void> {
    const paths = this.pendingDeletePaths();
    const open = this.openPath();

    this.deleteModalOpen.set(false);
    this.pendingDeletePaths.set([]);

    if (paths.length > 0 && (await this.changes.deletePaths(paths)) && open) this.openPathRemoved.emit(open);
  }

  protected async createNamed(name: string): Promise<void> {
    const file = await this.changes.saveDraft(name);

    if (file) this.fileSelect.emit(file.path);
  }

  protected activate(node: FpcTreeNode): void {
    if (!node.hasChildren) this.fileSelect.emit(node.id);
  }

  protected runCommand(command: FpcTreeCommand): void {
    if (command === 'copy' || command === 'cut') this.changes.takeSelection(command);
    else if (command === 'paste') void this.changes.paste();
    else if (command === 'delete') this.requestDelete();
  }

  protected chooseMenuItem(item: FpcMenuItem): void {
    const node = this.contextMenu()?.node;

    if (!node) return;

    const directory = node.hasChildren ? node.id : this.tree.parentOf(node.id);

    if (item.id === 'new-file') this.startCreate('file', directory);
    else if (item.id === 'new-directory') this.startCreate('directory', directory);
    else if (item.id === 'refresh') void this.tree.refresh(node.id);
    else if (item.id === 'delete') this.requestDelete(node.id);
    else this.runCommand(item.id as FpcTreeCommand);
  }

  private async loadAtStart(): Promise<void> {
    await this.tree.loadRoot();

    for (const path of this.initialExpandPaths()) {
      const node = this.tree.findNode(path);

      if (node) await this.tree.expand(node);
    }
  }

  private toTreeNode(node: LayerFileNode): FpcTreeNode {
    const isDirectory = node.type === 'directory';
    const clipboardMode = getClipboardModeForPath(this.changes.clipboard(), node.path);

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
}
