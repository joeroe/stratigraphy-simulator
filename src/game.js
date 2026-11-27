// Game loop: scenario lifecycle, counters, persistence.
//
// Minimal v1: New scenario / Check / Reveal answer, counters (solved, streak),
// seed-code display. localStorage persists counters. Difficulty ramps with solved.

import { makeRng, randomSeed, encodeCode, decodeCode } from './rng.js';
import { generateScenario } from './generator.js';
import { renderSection } from './section.js';
import { createWorkspace } from './diagram.js';
import { checkDiagram } from './validate.js';

const STORE_KEY = 'stratigraphy-simulator-v1';

export function createGame(root) {
  const state = {
    level: 1,
    solved: 0,
    streak: 0,
    incorrect: 0,
    attempted: false,   // student has checked at least once this scenario
    solvedThis: false,  // current scenario solved
    scenario: null,
    workspace: null,
    rng: null,
  };
  load();

  const els = {
    section: root.querySelector('#section'),
    workspace: root.querySelector('#workspace'),
    feedback: root.querySelector('#feedback'),
    solved: root.querySelector('#solved'),
    streak: root.querySelector('#streak'),
    incorrect: root.querySelector('#incorrect'),
    seedCode: root.querySelector('#seedcode'),
    check: root.querySelector('#check'),
    reveal: root.querySelector('#reveal'),
    next: root.querySelector('#next'),
    codeInput: root.querySelector('#codeinput'),
    codeGo: root.querySelector('#codego'),
  };

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      state.solved = s.solved || 0;
      state.streak = s.streak || 0;
      state.incorrect = s.incorrect || 0;
    } catch { /* ignore */ }
  }
  function save() {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      solved: state.solved, streak: state.streak, incorrect: state.incorrect,
    }));
  }
  function levelForSolved(n) {
    return Math.min(10, 1 + Math.floor(n / 2));
  }

  function newScenario(seed) {
    state.level = levelForSolved(state.solved);
    const s = seed !== undefined ? seed : randomSeed(Math.random);
    state.rng = makeRng(s);
    state.scenario = generateScenario(state.level, s, makeRng(s));
    state.attempted = false;
    state.solvedThis = false;
    renderSection(els.section, state.scenario);
    state.workspace = createWorkspace(els.workspace, state.scenario, makeRng(s), clearFeedback);
    els.seedCode.textContent = encodeCode(state.level, s);
    setFeedback('');
    updateCounters();
  }

  function setFeedback(html, cls) {
    els.feedback.className = 'feedback ' + (cls || '');
    els.feedback.innerHTML = html;
  }
  function clearFeedback() { /* typing/changing edges clears old feedback */ }

  function updateCounters() {
    els.solved.textContent = `Solved: ${state.solved}`;
    els.streak.textContent = `Streak: ${state.streak}`;
    els.incorrect.textContent = `Incorrect: ${state.incorrect}`;
  }

  els.check.addEventListener('click', () => {
    const labelOf = (id) => `(${id})`;
    const result = checkDiagram(state.scenario.truthEdges, state.workspace.getEdges(), labelOf);
    state.attempted = true;
    if (result.verdict === 'correct') {
      state.solved++; state.streak++; state.solvedThis = true;
      save(); updateCounters();
      setFeedback('<strong>Correct!</strong> ' + result.messages[0], 'ok');
    } else {
      state.streak = 0; state.incorrect++;
      save(); updateCounters();
      setFeedback('<strong>Not quite.</strong><ul>' + result.messages.map((m) => `<li>${m}</li>`).join('') + '</ul>', 'err');
    }
  });

  els.reveal.addEventListener('click', () => {
    state.attempted = true;
    state.streak = 0; save(); updateCounters();
    const t = state.scenario.truthEdges.map(([a, b]) => `<li>(${a}) overlies (${b})</li>`).join('');
    setFeedback('<strong>Correct matrix:</strong><ul>' + t + '</ul>', 'info');
  });

  els.next.addEventListener('click', () => {
    if (state.solvedThis) {
      // already banked: streak kept, nothing lost — move on silently
      newScenario();
    } else if (state.attempted || state.streak > 0) {
      // an unfinished attempt is being abandoned: it costs the streak
      if (!confirm('Start a new scenario? This attempt will be discarded and your streak resets to 0.')) return;
      state.streak = 0; save(); updateCounters();
      newScenario();
    } else {
      newScenario();
    }
  });

  els.codeGo.addEventListener('click', () => {
    const decoded = decodeCode(els.codeInput.value);
    if (!decoded) { setFeedback('Unrecognised code.', 'err'); return; }
    newScenario(decoded.seed);
  });

  newScenario();
}
