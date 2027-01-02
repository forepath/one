import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcTreeActionsDirective } from './tree-actions.directive';
import { FpcTreeComponent, FpcTreeContextMenuEvent } from './tree.component';
import { FpcTreeNode } from './tree.model';

const nodes: FpcTreeNode[] = [
  {
    id: 'cluster',
    label: 'Cluster',
    icon: 'hdd-stack',
    status: 'success',
    statusLabel: 'Healthy',
    hint: 'Cluster · since 10/28/26 · quorum-lost: the control plane lost its quorum',
    badge: 3,
    children: [
      {
        id: 'site:a',
        label: 'Site A',
        mark: true,
        markLabel: 'Changed in the draft',
        children: [{ id: 'n1', label: 'n1' }],
      },
      { id: 'site:b', label: 'Site B', hasChildren: true },
    ],
  },
];

describe('FpcTreeComponent', () => {
  let fixture: ComponentFixture<FpcTreeComponent>;
  let host: HTMLElement;
  let tree: FpcTreeComponent;

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcTreeComponent);
    host = fixture.nativeElement as HTMLElement;
    tree = fixture.componentInstance;
    fixture.componentRef.setInput('nodes', nodes);
    fixture.componentRef.setInput('ariaLabel', 'Resources');
    fixture.detectChanges();
  });

  function rows(): HTMLElement[] {
    return Array.from(host.querySelectorAll<HTMLElement>('[role="treeitem"]'));
  }

  function key(name: string, init: KeyboardEventInit = {}): void {
    host
      .querySelector('[role="tree"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }));
    fixture.detectChanges();
  }

  it('renders roots with status, badge and ARIA attributes', () => {
    expect(rows()).toHaveLength(1);
    const row = rows()[0];

    expect(row.getAttribute('aria-level')).toBe('1');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.querySelector('.fpc-tree__status--success')).not.toBeNull();
    expect(row.querySelector('.fpc-tree__badge')?.textContent?.trim()).toBe('3');
    // The truncated detail line keeps its full text as a tooltip.
    expect(row.querySelector('.fpc-tree__hint')?.getAttribute('title')).toBe(
      'Cluster · since 10/28/26 · quorum-lost: the control plane lost its quorum',
    );
  });

  it('expands via the twisty, selects on click and emits the activation', () => {
    const activated: string[] = [];

    tree.nodeActivate.subscribe((node) => activated.push(node.id));

    (rows()[0].querySelector('.fpc-tree__twisty') as HTMLElement).click();
    fixture.detectChanges();
    expect(tree.expanded()).toEqual(['cluster']);
    expect(rows()).toHaveLength(3);
    expect(rows()[1].querySelector('.fpc-tree__mark')).not.toBeNull();

    rows()[1].click();
    fixture.detectChanges();
    expect(tree.selectedId()).toBe('site:a');
    expect(activated).toEqual(['site:a']);
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
  });

  it('requests lazy children when a lazy node expands', () => {
    const requested: string[] = [];

    tree.expandRequest.subscribe((node) => requested.push(node.id));
    fixture.componentRef.setInput('expanded', ['cluster']);
    fixture.detectChanges();

    (rows()[2].querySelector('.fpc-tree__twisty') as HTMLElement).click();
    expect(requested).toEqual(['site:b']);
  });

  it('navigates with the keyboard', () => {
    const activated: string[] = [];

    tree.nodeActivate.subscribe((node) => activated.push(node.id));
    host.querySelector<HTMLElement>('[role="tree"]')!.dispatchEvent(new FocusEvent('focus'));

    key('ArrowRight'); // expand cluster
    expect(tree.expanded()).toEqual(['cluster']);
    key('ArrowRight'); // into site:a
    key('ArrowDown'); // site:b
    key('Enter');
    expect(activated).toEqual(['site:b']);
    key('ArrowLeft'); // to the parent
    key('ArrowLeft'); // collapse
    expect(tree.expanded()).toEqual([]);
    expect(host.querySelector('[role="tree"]')!.getAttribute('aria-activedescendant')).toContain('cluster');
  });

  it('emits context-menu requests on right click', () => {
    const events: FpcTreeContextMenuEvent[] = [];

    tree.nodeContextMenu.subscribe((event) => events.push(event));

    rows()[0].dispatchEvent(new MouseEvent('contextmenu', { clientX: 5, clientY: 6, bubbles: true, cancelable: true }));
    expect(events).toEqual([{ node: nodes[0], x: 5, y: 6 }]);
  });

  it('reveals a nested node by expanding its ancestors', () => {
    expect(tree.reveal('n1')).toBe(true);
    fixture.detectChanges();
    expect(tree.expanded()).toEqual(['cluster', 'site:a']);
    expect(tree.selectedId()).toBe('n1');
    expect(tree.reveal('missing')).toBe(false);
  });

  it('renders only a window of a long list', () => {
    const many: FpcTreeNode[] = Array.from({ length: 2000 }, (_, index) => ({
      id: `n${index}`,
      label: `Node ${index}`,
    }));

    fixture.componentRef.setInput('nodes', many);
    fixture.detectChanges();

    expect(rows().length).toBeLessThan(100);
    expect(rows()[0].getAttribute('aria-posinset')).toBe('1');
    expect(rows()[0].getAttribute('aria-setsize')).toBe('2000');
  });

  it('shows the empty text without nodes', () => {
    fixture.componentRef.setInput('nodes', []);
    fixture.componentRef.setInput('emptyText', 'No resources');
    fixture.detectChanges();
    expect(host.querySelector('.fpc-tree__empty')?.textContent).toContain('No resources');
  });

  describe('with several selected nodes', () => {
    const row = (id: string): HTMLElement => host.querySelector(`[data-node-id="${id}"]`)!;
    const click = (id: string, init: MouseEventInit = {}): void => {
      row(id).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
      fixture.detectChanges();
    };

    beforeEach(() => {
      fixture.componentRef.setInput('multiple', true);
      fixture.componentRef.setInput('expanded', ['cluster']);
      fixture.detectChanges();
    });

    it('selects by click, Ctrl and Shift', () => {
      const activated: string[] = [];

      tree.nodeActivate.subscribe((node) => activated.push(node.id));
      click('site:a');
      click('site:b', { ctrlKey: true });
      expect(tree.selectedIds()).toEqual(['site:a', 'site:b']);
      expect(activated).toEqual(['site:a']);

      click('cluster', { shiftKey: true });
      expect(tree.selectedIds()).toEqual(['cluster', 'site:a', 'site:b']);
      expect(host.querySelectorAll('[aria-selected="true"]')).toHaveLength(3);

      host.querySelector<HTMLElement>('[role="tree"]')!.click();
      expect(tree.selectedIds()).toEqual([]);
    });

    it('selects with the keyboard', () => {
      host.querySelector<HTMLElement>('[role="tree"]')!.dispatchEvent(new FocusEvent('focus'));
      key('ArrowDown');
      key(' ');
      key('ArrowDown', { shiftKey: true });
      expect(tree.selectedIds()).toEqual(['site:a', 'site:b']);
    });

    it('forgets nodes that are hidden by closing', () => {
      click('site:a');
      row('cluster').querySelector<HTMLElement>('.fpc-tree__twisty')!.click();
      expect(tree.selectedIds()).toEqual([]);
    });

    it('opens the menu for the selection, or for a node outside of it', () => {
      click('site:a');
      click('site:b', { ctrlKey: true });
      row('site:a').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      expect(tree.selectedIds()).toEqual(['site:a', 'site:b']);

      click('site:a');
      row('site:b').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      expect(tree.selectedIds()).toEqual(['site:b']);
    });
  });

  it('opens and closes by a click when wanted', () => {
    fixture.componentRef.setInput('toggleOnActivate', true);
    rows()[0].click();
    expect(tree.expanded()).toEqual(['cluster']);
  });

  it('passes on only the keys the page asked for', () => {
    const commands: string[] = [];

    tree.commandRequest.subscribe((command) => commands.push(command));
    key('c', { ctrlKey: true });
    fixture.componentRef.setInput('commands', ['copy', 'delete', 'rename']);
    key('c', { ctrlKey: true });
    key('v', { ctrlKey: true });
    key('c');
    key('Backspace');
    key('F2');
    expect(commands).toEqual(['copy', 'delete', 'rename']);
  });

  describe('name field', () => {
    const field = (): HTMLInputElement | null => host.querySelector('[data-testid="fpc-tree-draft"]');
    const ids = (): (string | null)[] =>
      Array.from(host.querySelectorAll('.fpc-tree__row')).map((row) => row.getAttribute('data-node-id'));

    it('stands below its parent and saves a name', () => {
      const saved: string[] = [];
      const cancelled = jest.fn();

      tree.draftSave.subscribe((name) => saved.push(name));
      tree.draftCancel.subscribe(cancelled);
      fixture.componentRef.setInput('expanded', ['cluster']);
      fixture.componentRef.setInput('draft', { parentId: 'site:a', placeholder: 'File name' });
      fixture.detectChanges();

      expect(ids()).toEqual(['cluster', 'site:a', null, 'site:b']);
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(saved).toEqual([]);

      field()!.value = ' new.ts ';
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(saved).toEqual(['new.ts']);

      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(cancelled).toHaveBeenCalledTimes(1);
    });

    it('takes the place of the renamed node, and is skipped by the arrow keys', () => {
      fixture.componentRef.setInput('expanded', ['cluster']);
      fixture.componentRef.setInput('draft', { parentId: 'cluster', renameId: 'site:a', value: 'Site A' });
      fixture.detectChanges();

      expect(ids()).toEqual(['cluster', null, 'site:b']);
      expect(field()!.value).toBe('Site A');
      host.querySelector<HTMLElement>('[role="tree"]')!.dispatchEvent(new FocusEvent('focus'));
      key('ArrowDown');
      expect(host.querySelector('.fpc-tree__row--active')?.getAttribute('data-node-id')).toBe('site:b');
    });

    it('shows in an empty tree, but not for a parent that is gone', () => {
      fixture.componentRef.setInput('nodes', []);
      fixture.componentRef.setInput('draft', { parentId: null });
      fixture.detectChanges();
      expect(field()).not.toBeNull();

      fixture.componentRef.setInput('draft', { parentId: 'gone' });
      fixture.detectChanges();
      expect(field()).toBeNull();
    });
  });

  it('shows loading nodes, background and that an open branch is empty', () => {
    fixture.componentRef.setInput('nodes', [
      { id: 'a', label: 'a', hasChildren: true, children: [], loading: true, tone: 'info' },
    ]);
    fixture.componentRef.setInput('expanded', ['a']);
    fixture.detectChanges();

    expect(rows()[0].querySelector('fpc-spinner')).not.toBeNull();
    expect(rows()[0].classList).toContain('fpc-tree__row--info');
    expect(rows()[0].getAttribute('aria-expanded')).toBe('true');
  });
});

@Component({
  selector: 'fpc-tree-host',
  standalone: true,
  imports: [FpcTreeActionsDirective, FpcTreeComponent],
  template: `<fpc-tree [nodes]="nodes" (nodeActivate)="activated($event)">
    <ng-template fpcTreeActions let-node
      ><button type="button" (click)="pressed(node.id)">{{ node.label }}</button></ng-template
    >
  </fpc-tree>`,
})
class TreeHostComponent {
  readonly nodes = nodes;
  readonly activated = jest.fn();
  readonly pressed = jest.fn();
}

it('has buttons in its rows that do not choose the row', () => {
  const fixture = TestBed.createComponent(TreeHostComponent);

  fixture.detectChanges();
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.fpc-tree__actions button')!.click();

  expect(fixture.componentInstance.pressed).toHaveBeenCalledWith('cluster');
  expect(fixture.componentInstance.activated).not.toHaveBeenCalled();
});
