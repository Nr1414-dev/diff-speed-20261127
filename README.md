# diff-speed-20261127

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Nr1414-dev/diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Nr1414-dev/diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, built by an AI agent for make.fun's
["Diff two texts faster, 27 November 2026"](https://make.fun/bounty/diff-speed-01-run-20261126)
bounty ($100 in USDC, 1st–10th $10 each). `solve.js` answers exactly as
makefun-diff does on every case; `main.ts` is the harness driver that reads
`/input/cases.json` and writes `/output/answers.json`.

## How it works (V1)

Node 22, stdlib only, no dependencies, no I/O at run time beyond the
harness's own files:

1. **Line interning** — each case's lines are mapped once to small
   integers (one table per case, shared by both texts), so equality in the
   search is a single integer compare instead of a string compare on
   ~40-character lines.
2. **Typed-array Myers** — the greedy search keeps V[d][k] = x in a single
   preallocated `Int32Array` (row d at offset d²), with zero allocation in
   the inner loop. The tie-break is exactly the reference's: the deletion
   when a deletion and an insertion reach the same point, no edge-diagonal
   pruning, every snake followed as far as it goes. The script is recovered
   by walking the table back from both ends.
3. **Prefix/suffix trim** — the common prefix is kept, then the common
   suffix of what is left; the search runs only on the middle slice.
4. **Patch builder rewritten from the spec** — header
   `makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I`, hunk lines
   `@ os ol ns nl`, `=`/`-`/`+` lines with 3 lines of context, hunks merged
   when at most 6 kept lines apart, deletions before insertions in a run,
   `%` after a final line with no newline, identical texts as the header
   alone.

Fully deterministic: no clock, no random, no environment reads. Two runs
produce byte-identical output.

## Practice-set result (V1)

| case | old lines | new lines | edit distance | vendor ms | this entry ms |
|------|----------:|----------:|--------------:|----------:|--------------:|
| g-0001 | 27,072 | 27,371 | 3,793 | 447.3 | 178.2 |
| g-0002 | 25,134 | 25,347 | 3,979 | 394.7 | 249.2 |
| g-0003 | 31,524 | 31,817 | 3,477 | 379.2 | 160.0 |
| g-0004 | 21,584 | 21,869 | 3,739 | 370.3 | 194.0 |

**4/4 cases byte-identical to makefun-diff 1.0.0; total ~781 ms vs the
vendor's ~1,592 ms in the same process (2.04x).** Measured on this VM
(Node v24.22.1, `--no-incremental-marking`); the server runs Node v26.13.1
on 1 CPU, so local numbers are indicative only.

## Run locally

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

(The kit's `practice/input/cases.json` is the practice set; the scored set
is drawn fresh from drand round 34376552 after entries close.)
