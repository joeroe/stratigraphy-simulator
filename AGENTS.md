# AGENTS.md — Stratigraphy Simulator

Guidance for AI agents working in this repository. This file is the source of truth for the
design, the invariants, and the decisions log.

## What this is

A static browser game that trains students to build Harris matrices (stratigraphic diagrams)
from a section drawing. Built as the preparation activity in a universitetspædagogikum
månedsopgave, for the course *Arkæologisk feltarbejde i Mellemøsten*. Plain HTML + CSS +
JavaScript **ES modules**, **no build step, no backend**. The **only runtime dependency is d3**
(vendored at `lib/d3.min.js`); do not add others without a strong reason.

## Commands

- **Run locally:** `python3 -m http.server 8931` (ES modules need HTTP; `file://` won't work).
- **Test:** `node test/run.js` — must stay green (currently 500/500 seeds verified). Node v22+,
  no framework, no npm install.
- **Headless browser check** (structure/screenshot): `chromium --headless --disable-gpu
  --no-sandbox --screenshot=/tmp/shot.png --virtual-time-budget=6000 http://localhost:8931/`.

## Architecture (read before editing)

Modules and responsibilities (`src/`):

- `rng.js` — mulberry32 PRNG + 7-char base-32 seed codes (`L<level>-<code>`). Roundtrip must
  hold; there is a fixed test.
- `generator.js` — simulates a **site-formation process** on a strip model to produce contexts,
  the **contact graph**, and geometry. **v1 fallback model**: globally flat surface, full-width
  layers only (no partial-extent deposits), grid-aligned pit cuts refilled to the surface; cuts
  truncate layers only (never fills). `verifyScenario` checks internal consistency;
  `generateScenario` retries until verified. *Partial-extent deposits are deferred to v2.*
- `section.js` — SVG renderer for the section drawing. Labels: `(n)` for layers/fills, `[n]` for
  cuts — this convention must match the workspace cards.
- `diagram.js` — the interactive workspace (d3). See "Interaction model" below.
- `layout.js` — hand-rolled Sugiyama-style layout (longest-path layering + barycenter). No
  library; graphs are ≤14 nodes. **Later = higher = smaller y (row 0 = top).**
- `validate.js` — cycle check, transitive closure/reduction, and error classification
  (`correct` / `cycle` / `shortcut` / `ordering`). This encodes the pedagogical core.
- `game.js` — scenario lifecycle, difficulty ramp (`levelForSolved`), counters, localStorage,
  seed-code loading.

`index.html` bootstraps the game inline; there is no separate `main.js`.

## Core design: simulate the site formation process

Don't generate an abstract DAG and invent geometry for it afterwards — generate both together by
simulating a tiny site-formation process on a **strip model** (vertical x-intervals, each holding
a stack of contexts bottom-to-top). This guarantees the drawing and the matrix agree by
construction.

Two graphs are kept distinct throughout:

- **Contact graph (C):** every pair in direct physical contact (overlies / truncates / fills),
  recorded during generation. Used **only** for rendering — it defines what touches what.
- **Truth matrix (T):** the **transitive reduction** of C. This is the correct Harris matrix the
  student must produce, per standard convention: a cut lies above the *topmost* layer it
  truncates (the immediately preceding formation event); connecting it to every layer it touches
  is the classic beginner mistake.

Consequences:

- TR is unique for a DAG, so correctness is a plain edge-set equality check.
- Every truth edge is a visible adjacency, but **not** every visible adjacency is a truth edge:
  the lower contacts of a deep cut are adjacencies that must not become edges. That trap is the
  pedagogical point — the game itself generates the exact "redundant non-stratigraphic
  connection" error the follow-up lesson (uge 3) is built around.
- An edge `A → B` means "A is the directly preceding context relative to B" (A directly above /
  later than B).

Difficulty parameters: number of contexts, probability of cuts, cut depth (fan-out size), and
(eventually) partial-extent deposits and fills-per-cut.

## Validation (`validate.js`)

Let S = student graph, T = truth matrix (= TR of contact graph C):

1. **Cycle check on S** — if cyclic, error ("your diagram contains a loop").
2. **Compare transitive closures** TC(S) vs TC(T):
   - `TC(S) = TC(T)`, `S = T` → **correct**.
   - `TC(S) = TC(T)`, `S ⊋ T` → **shortcut** error: every extra edge is a *redundant
     non-stratigraphic connection* (a transitive shortcut). Feedback names it explicitly, e.g.
     "[108] and [103] are correctly ordered, but they are not in direct relation — the order is
     already implied through [105]." This is the headline feedback of the game.
   - `TC(S) ≠ TC(T)` → **ordering** errors, classified per pair: **reversed** ("[108] is above
     [103], not below"), **unrelated** ("these contexts have no stratigraphic relation"),
     **missing** (a reachable pair in T the student failed to capture).
3. *Reveal answer* shows T alongside the student's attempt.

All graph algorithms (cycle check, transitive closure via DFS, transitive reduction) are trivial
at ≤ ~11 nodes. Equality via sorted edge-set comparison.

## Invariants that must hold (enforced by tests)

1. **Ground truth = transitive reduction of the contact graph.** A cut lies above only the
   *topmost* layer it truncates. The contact graph is kept **only for rendering**; never validate
   against it directly.
2. **Drawing ⇔ matrix agreement by construction.** Every truth edge is a visible adjacency, but
   not every visible adjacency is a truth edge. If you change the generator, keep this agreement
   or the game breaks.
3. **Label convention consistency** between section drawing and workspace cards.
4. **Edge convention:** `[later, earlier]` ("later overlies earlier").

## Interaction model (current, verified)

Single gesture in `diagram.js`:

- **Drag a card onto another card** → creates edge `[dragged, target]` (dragged overlies target);
  the target shows a `.drop-target` highlight while hovering.
- **Drag to empty space** → just moves the card.
- **Click an edge** → deletes it.
- After any edge add/remove, the whole diagram **settles** into the layered layout (animated).
- **No constraints while editing** — wrong directions and phantom edges are allowed on purpose;
  students' mistakes are the data for the follow-up lesson.

### Gotcha: testing d3-drag headlessly

d3 v7 drag listens for `mousemove`/`mouseup` on **`window`**, not `document`. Synthetic tests
that dispatch to `document` will see the drag never start and falsely conclude it's broken. When
driving the drag headlessly, dispatch `mousedown` on the card and `mousemove`/`mouseup` on
`window` (use `MouseEvent` with `view: window, bubbles, cancelable`). Real browsers are fine.

## State, progress & persistence

- Counters `solved` / `streak` / `incorrect` persist in `localStorage` under key
  `stratigraphy-simulator-v1`. Plain counts, **no maxima** (the 10-scenario / 5-in-a-row target
  is the student's completion goal, not a UI cap).
- A scenario is **solved** only on a correct check. Failed check / *Reveal answer* / abandoning
  an unfinished scenario via *New scenario* each **reset the streak**. A banked (solved) scenario
  advances silently with the streak intact. Flags `attempted` / `solvedThis` drive this logic.
- **Difficulty ramps** with scenarios solved (`levelForSolved`): ~4–6 contexts with a shallow cut
  at first → 8–11 contexts with multi-layer fan-out cuts and (in v2) partial deposits and 2-fill
  cuts later.
- **Seed codes:** each scenario shows a short code (difficulty level + PRNG seed, e.g.
  `L3-7F2K9`); entering a code reproduces that exact scenario. Supports the follow-up lesson: a
  student can reproduce "the scenario I failed" in class. No login, no server-side tracking —
  visibility of student work runs on their own notes/screenshots, per the assignment design.

## Out of scope

- Login or any server-side tracking.
- Mobile-specific UX polish (Pointer Events give basic touch support).
- Drawing conventions, scales, or section-drawing practice (a separate course element).
- Sound, animation beyond the settle, scoring beyond the counters.

## Conventions

- English UI (course is taught in English); keep feedback messages plain and directive.
- Earth-tone, colour-blind-safe palette; large labels — a screenshot of a result/mistake must be
  legible in class.
- Minimal, dependency-free, no build tooling. Prefer editing a module over adding a library.
- Keep changes minimal and follow existing module boundaries.
- **When you change the interaction model, invariants, commands, architecture, or state rules,
  update this file.**

## Decisions log

- **Ground truth is the transitively reduced matrix**, not the full contact set (standard
  convention; a cut connects only to the topmost layer it truncates). Contact graph retained for
  rendering only.
- **Multi-file ES modules**, no build step, instead of a single HTML file.
- **Seed codes included**: cheap via seeded PRNG, supports the uge 3 follow-up.
- **No constraints during editing**: students must be able to commit the mistakes the validation
  classifies.
- **Hosting:** any static host (e.g. GitHub Pages), linked from Absalon.
- **Workspace UI library: d3** (vendored, single file). vis-network was tried and abandoned: its
  toolbar-based manipulation API fought the three things we wanted (movable cards, drag-from-card
  with no button, auto-relayout on change). d3 gives clean drag behaviours and leaves
  layout/rendering under our control. Sugiyama layout is hand-rolled in `layout.js` (graphs are
  ≤14 nodes, so no library needed); dagre was dropped along with vis-network. 2026-11-27.
- **Generator: v1 fallback model** (full-width layers + cuts only, no partial-extent deposits) to
  get a working game sooner; partial deposits reintroduced in v2. Noted 2026-11-27 after ~5
  failed iterations on the deposition model.

## Current status / next steps

Playable v1; all tests green. Remaining polish: real-browser hands-on feel of the drag, visual
polish for screenshot legibility. Deferred to v2: partial-extent deposits in the generator.
