import type { FpcTreeRow } from './tree.model';

/** `only` = just this node, `toggle` = add or remove it, `range` = from the last chosen node to this one. */
export type FpcTreeSelectionGesture = 'only' | 'toggle' | 'range';

export interface FpcTreeSelection {
  ids: string[];
  /** Start of the next range. */
  anchorId: string | null;
}

/** Ids of the visible rows below the row at `index`. */
export function fpcTreeDescendantIds(rows: readonly FpcTreeRow[], index: number): string[] {
  const ids: string[] = [];

  for (let next = index + 1; next < rows.length && rows[next].level > rows[index].level; next++) {
    ids.push(rows[next].node.id);
  }

  return ids;
}

/** Selection of several nodes. A node brings the visible nodes below it, so that the selection shows what is affected. */
export function fpcSelectTreeRow(
  rows: readonly FpcTreeRow[],
  id: string,
  gesture: FpcTreeSelectionGesture,
  previous: FpcTreeSelection,
): FpcTreeSelection {
  const index = rows.findIndex((row) => row.node.id === id);

  if (index < 0) return previous;

  const branch = [id, ...fpcTreeDescendantIds(rows, index)];

  if (gesture === 'toggle') {
    const ids = previous.ids.includes(id)
      ? previous.ids.filter((selected) => !branch.includes(selected))
      : [...new Set([...previous.ids, ...branch])];

    return { ids, anchorId: id };
  }

  const anchor = rows.findIndex((row) => row.node.id === previous.anchorId);

  if (gesture === 'range' && anchor >= 0) {
    return {
      ids: rows.slice(Math.min(anchor, index), Math.max(anchor, index) + 1).map((row) => row.node.id),
      anchorId: previous.anchorId,
    };
  }

  return { ids: branch, anchorId: id };
}
