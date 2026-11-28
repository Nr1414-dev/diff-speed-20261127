// diff-speed-01: a fast drop-in for makefun-diff 1.0.0.
//
// The same answer as makefun-diff, computed without its allocation storm:
// the case's lines are interned to small integers once, Myers's greedy
// search runs on a single preallocated Int32Array holding every V[d][k]
// (so the search is walked back at the end instead of keeping a linked
// list of paths per diagonal), and the patch is rebuilt from the recovered
// runs by the same rule the reference states in its header. No clocks, no
// randomness, no I/O, nothing read from outside this module: two runs of
// one input give one answer, byte for byte.
//
// The search's rule, as the reference states it: the common prefix is kept,
// then the common suffix of what is left; between them, for d = 0, 1, 2, ...
// and each diagonal k = x - y from -d to d in steps of 2, the furthest point
// a path of d edits reaches on k is one old line past the furthest (d-1)
// point on k - 1 (a deletion) or one new line past the furthest (d-1) point
// on k + 1 (an insertion), whichever lies further into the old text, and
// the deletion when both reach the same point; a move past the end of either
// text is no candidate, no edge diagonal is pruned, and from that point the
// path follows every run of lines equal in both as far as it goes. The
// first path to reach both ends is the script.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(parts[i] + '\n');
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/**
 * Both texts' lines as small integers, from one table per case, so a line
 * has the same id in either text and equality in the snake loop is a single
 * integer compare. Returns the two id arrays.
 */
function intern(aLines, bLines) {
  const table = new Map();
  const idsOf = (lines) => {
    const out = new Int32Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i];
      let id = table.get(s);
      if (id === undefined) {
        id = table.size;
        table.set(s, id);
      }
      out[i] = id;
    }
    return out;
  };
  return { aIds: idsOf(aLines), bIds: idsOf(bLines) };
}

/**
 * Myers's greedy search over the middle region a[a0 .. a0+n), b[b0 .. b0+m).
 * Returns { V, D }: V is one flat Int32Array holding V[d][k] = x (old lines
 * consumed) at index d*d + (k + d), rows 0..D, and D is the first depth whose
 * path reaches both ends. A row's entry is -1 when no path reached it.
 */
function myers(a, b, a0, n, b0, m) {
  let vCap = 5120;
  let V = new Int32Array((vCap + 1) * (vCap + 1));
  // d = 0: the snake from the first lines of the region.
  let x = 0;
  let y = 0;
  while (x < n && y < m && a[a0 + x] === b[b0 + y]) {
    x++;
    y++;
  }
  V[0] = x;
  if (x >= n && y >= m) return { V, D: 0 };
  for (let d = 1; d <= n + m; d++) {
    // Guard: grow the table before row d is written, so no write ever
    // lands past the array's end. Row d needs indices up to (d+1)^2 - 1.
    if (d > vCap) {
      const nextCap = vCap * 2;
      const next = new Int32Array((nextCap + 1) * (nextCap + 1));
      next.set(V);
      V = next;
      vCap = nextCap;
    }
    const rowBase = d * d;
    const prevBase = (d - 1) * (d - 1);
    for (let k = -d; k <= d; k += 2) {
      // Deletion's candidate: one old line past the (d-1) point on k-1.
      // It exists only when k-1 is a diagonal of the previous row.
      let vDel = -1;
      let delOk = false;
      if (k >= -d + 2) {
        vDel = V[prevBase + (k - 1) + (d - 1)];
        delOk = vDel >= 0 && vDel < n;
      }
      // Insertion's candidate: one new line past the (d-1) point on k+1.
      let vIns = -1;
      let insOk = false;
      if (k <= d - 2) {
        vIns = V[prevBase + (k + 1) + (d - 1)];
        insOk = vIns >= 0 && vIns - k <= m;
      }
      if (!delOk && !insOk) {
        V[rowBase + k + d] = -1;
        continue;
      }
      // The reference's tie-break: the deletion when both reach one point.
      let xx;
      if (delOk && (!insOk || vDel + 1 >= vIns)) xx = vDel + 1;
      else xx = vIns;
      // The snake: every run of lines equal in both, as far as it goes.
      let yy = xx - k;
      while (xx < n && yy < m && a[a0 + xx] === b[b0 + yy]) {
        xx++;
        yy++;
      }
      V[rowBase + k + d] = xx;
      if (xx >= n && yy >= m) return { V, D: d };
    }
  }
  // Guard: the search always reaches both ends by d = n + m.
  throw new Error('diff-speed: the search ended without reaching both ends');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  // Guard: the input is { old, new }, two strings, as the reference requires.
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('diff-speed: the input is { old, new }, two strings');
  }
  const aLines = tokenize(input.old);
  const bLines = tokenize(input.new);
  const n = aLines.length;
  const m = bLines.length;
  const { aIds, bIds } = intern(aLines, bLines);
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;
  const midN = n - prefix - suffix;
  const midM = m - prefix - suffix;
  // Guard: identical texts are the header alone, with no search at all —
  // and no V table allocated for a search that has nothing to do.
  if (midN === 0 && midM === 0) {
    return `makefun-diff/1 old=${n} new=${m} hunks=0 deleted=0 inserted=0\n`;
  }
  const { V, D } = myers(aIds, bIds, prefix, midN, prefix, midM);
  const midOps = scriptOps(V, D, midN, midM);
  // The runs: the kept prefix, the middle's script, the kept suffix.
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...runsOf(midOps));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });
  return buildPatch(aLines, bLines, runs);
}

/**
 * The edit script of the middle region, one op per line (KEEP, DELETE,
 * INSERT), in order. The backtrack walks the search from both ends to the
 * first lines, re-applying the forward rule at each step — the deletion
 * when it reaches at least as far, else the insertion — and writes each
 * step's snake and edit into a buffer filled from the end back.
 */
function scriptOps(V, D, n, m) {
  const cap = n + m + D + 1;
  const ops = new Uint8Array(cap);
  let w = cap;
  let x = n;
  let y = m;
  let k = n - m;
  for (let d = D; d >= 1; d--) {
    const prevBase = (d - 1) * (d - 1);
    let vDel = -1;
    let delOk = false;
    if (k >= -d + 2) {
      vDel = V[prevBase + (k - 1) + (d - 1)];
      delOk = vDel >= 0 && vDel < n;
    }
    let vIns = -1;
    let insOk = false;
    if (k <= d - 2) {
      vIns = V[prevBase + (k + 1) + (d - 1)];
      insOk = vIns >= 0 && (vIns - k) <= m;
    }
    let prevK;
    let isDel;
    if (delOk && (!insOk || vDel + 1 >= vIns)) {
      prevK = k - 1;
      isDel = true;
    } else if (insOk) {
      prevK = k + 1;
      isDel = false;
    } else {
      // Guard: a point on the true path always has a predecessor; reaching
      // here means the forward table and the backtrack disagree.
      throw new Error('diff-speed: the backtrack found no path back');
    }
    const prevX = V[prevBase + prevK + (d - 1)];
    const prevY = prevX - prevK;
    const midX = isDel ? prevX + 1 : prevX;
    // The snake back to the edit: one kept line per diagonal step.
    while (x > midX) {
      ops[--w] = KEEP;
      x--;
      y--;
    }
    ops[--w] = isDel ? DELETE : INSERT;
    x = prevX;
    y = prevY;
    k = prevK;
  }
  // The d = 0 snake, from the first lines to where the backtrack stopped.
  while (x > 0) {
    ops[--w] = KEEP;
    x--;
    y--;
  }
  // Guards: a negative write index is silently dropped by a typed array,
  // so check the buffer explicitly; and the script holds at most one op per
  // old line plus one per edit, so a longer buffer means the backtrack
  // wrote past its bounds.
  if (w < 0) throw new Error('diff-speed: the backtrack ran past its buffer');
  const out = ops.subarray(w);
  if (out.length > n + D) throw new Error('diff-speed: the backtrack wrote too many ops');
  return out;
}

/** The ops folded into runs of one kind, in order. */
function runsOf(ops) {
  const runs = [];
  for (let i = 0; i < ops.length; i++) {
    const kind = ops[i];
    let j = i + 1;
    while (j < ops.length && ops[j] === kind) j++;
    runs.push({ kind, count: j - i });
    i = j - 1;
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  const mark = op === KEEP ? '=' : op === DELETE ? '-' : '+';
  return line.endsWith('\n') ? `${mark}${line}` : `${mark}${line}\n%\n`;
}

/**
 * The patch of the two texts' lines from the script's runs, by the rule
 * the reference states: a header line, then a hunk per group of change runs
 * at most 6 kept lines apart, each hunk showing up to 3 kept lines before
 * and after every change run, deletions before insertions within a run.
 */
function buildPatch(aLines, bLines, runs) {
  const n = aLines.length;
  const m = bLines.length;
  const CONTEXT = 3;
  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }
  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, aLines[at]));
  }
  return out.join('');
}
