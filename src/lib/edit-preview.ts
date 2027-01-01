import { ChangeSet, Text } from "@codemirror/state";

export type EditPlan = { changes: { from: number; to: number; insert: string }[] };
type Span = { from: number; to: number };
type Side = { first: number; last: number; spans: Span[] };
export type DiffBlock = { side: "before" | "after"; line: number; text: string; marks: Span[] };

function side(doc: Text, from: number, to: number): Side {
  return { first: doc.lineAt(from).number, last: doc.lineAt(to).number, spans: [{ from, to }] };
}

function extend(group: Side, change: Side) {
  group.last = change.last;
  group.spans.push(...change.spans);
}

function block(doc: Text, { first, last, spans }: Side, side: DiffBlock["side"]): DiffBlock {
  const start = doc.line(first).from, end = doc.line(last).to;
  const marks = spans.map(({ from, to }) => ({
    from: Math.max(from, start) - start, to: Math.min(to, end) - start,
  })).filter(mark => mark.from < mark.to);
  return { side, line: first, text: doc.sliceString(start, end), marks };
}

/** Project the exact CodeMirror transaction onto the affected lines, without
 * evaluating the draft or trying to match repeated patterns by their text. */
export function editDiff(source: string, plan: EditPlan): DiffBlock[][] {
  const before = Text.of(source.split("\n"));
  const changes = ChangeSet.of(plan.changes, before.length);
  const after = changes.apply(before);
  if (before.eq(after)) return [];
  const groups: { old: Side; next: Side }[] = [];
  changes.iterChangedRanges((a, b, c, d) => {
    const old = side(before, a, b), next = side(after, c, d);
    const group = groups.at(-1);
    if (group && old.first <= group.old.last && next.first <= group.next.last) {
      extend(group.old, old);
      extend(group.next, next);
    } else groups.push({ old, next });
  });
  const result: DiffBlock[][] = [];
  for (const { old, next } of groups) {
    // At a line boundary an insert/delete often touches an unchanged neighbor.
    if (old.spans[0].from >= before.line(old.first).to && next.spans[0].from >= after.line(next.first).to) {
      old.first++;
      next.first++;
    }
    if (old.first <= old.last && next.first <= next.last &&
        old.spans.at(-1)!.to <= before.line(old.last).from && next.spans.at(-1)!.to <= after.line(next.last).from) {
      old.last--;
      next.last--;
    }
    const hunk: DiffBlock[] = [];
    if (old.first <= old.last) hunk.push(block(before, old, "before"));
    if (next.first <= next.last) hunk.push(block(after, next, "after"));
    if (hunk.length) result.push(hunk);
  }
  return result;
}
