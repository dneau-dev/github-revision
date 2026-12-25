/* PronoteRevise PWA (iPhone / iPad) */
const STORAGE_KEY = 'pronoterevise_pwa_state_v1';

let state = null;
let currentView = 'dashboard';
let hwFilter = 'all';
let fcFilter = 'all';
let fcRevealed = false;
let revFilter = 'all';
let revSearch = '';
let activeSheetId = null;
let revPreviewMode = false;
let lastGeminiOutput = '';
let lastGeminiMode = 'plan';
let activeQuiz = null;
let pomoMode = 'work';
let pomoRemaining = 25 * 60;
let pomoTimer = null;

function todayIso() { return new Date().toISOString().split('T')[0]; }
function addDaysIso(offset) { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().split('T')[0]; }
function daysUntil(isoDate) { return Math.round((new Date(isoDate) - new Date(todayIso())) / 86400000); }
function formatDateFr(iso) { return iso ? new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; }

function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderMarkdownSafe(raw) {
  const lines = escapeHtml(raw || '').split(/\r?\n/);
  let html = ''; let inUl = false; let inOl = false;
  const close = () => { if (inUl) { html += '</ul>'; inUl = false; } if (inOl) { html += '</ol>'; inOl = false; } };
  const inline = (t) => t.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
  for (const l of lines) {
    const t = l.trim();
    if (!t) { close(); continue; }
    if (/^###\s+/.test(t)) { close(); html += `<h3>${inline(t.replace(/^###\s+/, ''))}</h3>`; }
    else if (/^#{1,2}\s+/.test(t)) { close(); html += `<h2>${inline(t.replace(/^#{1,2}\s+/, ''))}</h2>`; }
    else if (/^[-*]\s+/.test(t)) { if (inOl) { html += '</ol>'; inOl = false; } if (!inUl) { html += '<ul>'; inUl = true; } html += `<li>${inline(t.replace(/^[-*]\s+/, ''))}</li>`; }
    else if (/^\d+\.\s+/.test(t)) { if (inUl) { html += '</ul>'; inUl = false; } if (!inOl) { html += '<ol>'; inOl = true; } html += `<li>${inline(t.replace(/^\d+\.\s+/, ''))}</li>`; }
    else { close(); html += `<p>${inline(t)}</p>`; }
  }
  close();
  return html || '<p class="muted">Aucun contenu.</p>';
}

function createDefaultData() {
  return {
    connection: { status: 'demo', studentName: 'Mode DÃ©mo', deviceUUID: '' },
    subjects: [
      { id: 'maths', name: 'MathÃ©matiques', color: '#6366f1', average: 11.4, coefficient: 16, grades: [] },
      { id: 'physique', name: 'Physique-Chimie', color: '#06b6d4', average: 13.8, coefficient: 16, grades: [] },
      { id: 'philo', name: 'Philosophie', color: '#ec4899', average: 10.8, coefficient: 8, grades: [] },
      { id: 'anglais', name: 'Anglais', color: '#10b981', average: 16.2, coefficient: 6, grades: [] }
    ],
    homework: [
      { id: 'hw-1', subjectId: 'maths', title: 'DS Fonctions logarithmes & suites', description: 'Exercices 42 Ã  48', dueDate: addDaysIso(2), type: 'test', done: false },
      { id: 'hw-2', subjectId: 'philo', title: 'Plan de dissertation : La conscience', description: 'Introduction + 3 parties', dueDate: addDaysIso(4), type: 'homework', done: false }
    ],
    revisionSheets: [
      { id: 'sh-1', subjectId: 'maths', title: 'Fonctions logarithmes', updatedAt: todayIso(), content: '## Essentiel\n- `ln(1) = 0` et `ln(e) = 1`\n- `(ln(u))\' = u\' / u`' }
    ],
    flashcards: [
      { id: 'fc-1', subjectId: 'maths', front: 'DÃ©rivÃ©e de ln(u(x)) ?', back: "u'(x) / u(x)", interval: 1, ease: 2.5, reps: 0, nextReview: todayIso() }
    ],
    gemini: { apiKey: '', model: 'gemini-2.5-flash' },
    pomodoro: { sessionsToday: 0, totalMinutesToday: 0 }
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.homework)) {
        parsed.homework.forEach((hw) => {
          if (hw.title) hw.title = decodeHtmlEntities(hw.title);
          if (hw.description) hw.description = decodeHtmlEntities(hw.description);
        });
      }
      return parsed;
    }
  } catch {}
  return createDefaultData();
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), 2500);
}

function getSubject(id) {
  return state.subjects.find((s) => s.id === id) || { id: id || 'autre', name: 'Autre', color: '#6366f1', average: 12, coefficient: 1, grades: [] };
}

function getDueFlashcards() {
  const today = todayIso();
  return state.flashcards.filter((c) => (fcFilter === 'all' || c.subjectId === fcFilter) && (!c.nextReview || c.nextReview <= today));
}

function switchView(viewId) {
  currentView = viewId;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${viewId}`)?.classList.add('active');
  document.querySelectorAll('.nav-item, .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === viewId));
  const titles = {
    dashboard: ['Tableau de bord', 'Tes rÃ©visions sur iPhone & iPad'],
    planning: ['Planning', 'Devoirs & contrÃ´les Pronote'],
    revisions: ['RÃ©visions & IA', 'Fiches, import PDF/image, QCM & Gemini'],
    flashcards: ['Flashcards', 'RÃ©pÃ©tition espacÃ©e SM-2'],
    grades: ['Notes', 'Moyennes & prioritÃ©s'],
    pomodoro: ['Focus', 'Minuteur Pomodoro'],
    pronote: ['Pronote', 'Synchronisation Wi-Fi & donnÃ©es']
  };
  const [title, sub] = titles[viewId] || ['PronoteRevise', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = sub;
  renderAll();
}

function renderBadges() {
  const isConn = state.connection?.status === 'connected';
  document.getElementById('badge-hw').textContent = state.homework.filter((h) => !h.done).length;
  document.getElementById('badge-sheets').textContent = state.revisionSheets.length;
  document.getElementById('badge-fc').textContent = getDueFlashcards().length;
  document.getElementById('pronote-dot').classList.toggle('connected', isConn);
  const chip = document.getElementById('mode-chip');
  chip.classList.toggle('connected', isConn);
  chip.textContent = isConn ? 'ConnectÃ©' : 'Mode DÃ©mo';
  document.getElementById('sidebar-user').textContent = state.connection?.studentName || 'Mode DÃ©mo';
}

function renderDashboard() {
  const todo = state.homework.filter((h) => !h.done);
  let sum = 0, coef = 0;
  for (const s of state.subjects) { sum += (s.average || 0) * (s.coefficient || 1); coef += (s.coefficient || 1); }
  const avg = coef ? sum / coef : 0;

  document.getElementById('dashboard-kpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">Moyenne</div><div class="kpi-value">${avg.toFixed(1)}/20</div></div>
    <div class="kpi-card"><div class="kpi-label">Devoirs</div><div class="kpi-value">${todo.length}</div></div>
    <div class="kpi-card"><div class="kpi-label">Flashcards</div><div class="kpi-value" style="color:#67e8f9">${getDueFlashcards().length}</div></div>
    <div class="kpi-card"><div class="kpi-label">Focus</div><div class="kpi-value" style="color:#86efac">${state.pomodoro.totalMinutesToday || 0}m</div></div>
  `;

  document.getElementById('dashboard-upcoming').innerHTML = todo.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4).map((hw) => {
    const s = getSubject(hw.subjectId);
    const d = daysUntil(hw.dueDate);
    return `<div class="row-item"><div class="color-bar" style="background:${s.color}"></div><div class="row-body"><div class="row-title">${escapeHtml(hw.title)}</div><div class="row-meta">${escapeHtml(s.name)} â€¢ ${d <= 0 ? "Aujourd'hui" : `Dans ${d} j`} (${formatDateFr(hw.dueDate)})</div></div><span class="tag ${hw.type === 'test' ? 'tag-test' : 'tag-hw'}">${hw.type === 'test' ? 'ContrÃ´le' : 'Devoir'}</span></div>`;
  }).join('') || '<p class="muted">Rien dâ€™urgent !</p>';

  document.getElementById('dashboard-priorities').innerHTML = [...state.subjects].sort((a, b) => a.average - b.average).slice(0, 4).map((s) => {
    const cls = s.average < 11.5 ? 'tag-high' : s.average < 14 ? 'tag-med' : 'tag-ok';
    const lbl = s.average < 11.5 ? 'PrioritÃ©' : s.average < 14 ? 'Consolider' : 'Solide';
    return `<div class="row-item"><div class="color-bar" style="background:${s.color}"></div><div class="row-body"><div class="row-title">${escapeHtml(s.name)}</div><div class="row-meta">${s.average.toFixed(1)}/20</div></div><span class="tag ${cls}">${lbl}</span></div>`;
  }).join('');
}

function renderPlanning() {
  let list = [...state.homework];
  if (hwFilter === 'test') list = list.filter((h) => h.type === 'test');
  if (hwFilter === 'todo') list = list.filter((h) => !h.done);
  list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const el = document.getElementById('homework-list');
  el.innerHTML = list.map((hw) => {
    const s = getSubject(hw.subjectId);
    return `<div class="row-item ${hw.done ? 'done' : ''}"><button class="checkbox ${hw.done ? 'checked' : ''}" data-hw-toggle="${hw.id}">${hw.done ? 'âœ“' : ''}</button><div class="color-bar" style="background:${s.color}"></div><div class="row-body"><div class="row-title">${escapeHtml(hw.title)}</div><div class="row-meta">${escapeHtml(s.name)} â€¢ ${formatDateFr(hw.dueDate)}</div></div><span class="tag ${hw.type === 'test' ? 'tag-test' : 'tag-hw'}">${hw.type === 'test' ? 'DS' : 'Dev'}</span></div>`;
  }).join('') || '<p class="muted">Aucun devoir.</p>';
  el.querySelectorAll('[data-hw-toggle]').forEach((b) => b.addEventListener('click', () => {
    const hw = state.homework.find((x) => x.id === b.dataset.hwToggle);
    if (hw) { hw.done = !hw.done; persist(); renderAll(); }
  }));
}

function populateSelects() {
  const opts = state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  ['rev-subject-filter', 'fc-subject-filter'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = id === 'rev-subject-filter' ? revFilter : fcFilter;
    el.innerHTML = `<option value="all">Toutes</option>${opts}`;
    el.value = prev;
  });
  ['rev-sheet-subject', 'fc-new-subject'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = opts;
    if (state.subjects.some((s) => s.id === prev)) el.value = prev;
  });
}

function loadSheet(sh) {
  activeSheetId = sh ? sh.id : null;
  document.getElementById('rev-sheet-title').value = sh ? sh.title : '';
  document.getElementById('rev-sheet-content').value = sh ? sh.content : '';
  if (sh) document.getElementById('rev-sheet-subject').value = sh.subjectId;
  document.getElementById('rev-editor-preview').innerHTML = renderMarkdownSafe(sh ? sh.content : '');
}

function renderRevisions() {
  populateSelects();
  const hasKey = Boolean(state.gemini?.apiKey?.trim());
  const pill = document.getElementById('gemini-status-pill');
  pill.textContent = hasKey ? 'PrÃªte' : 'Off';
  pill.classList.toggle('ready', hasKey);
  if (document.activeElement?.id !== 'gemini-api-key') document.getElementById('gemini-api-key').value = state.gemini.apiKey || '';
  document.getElementById('gemini-model').value = state.gemini.model || 'gemini-2.5-flash';

  const q = revSearch.trim().toLowerCase();
  const filtered = state.revisionSheets.filter((sh) => (revFilter === 'all' || sh.subjectId === revFilter) && (!q || `${sh.title} ${sh.content}`.toLowerCase().includes(q)));
  const listEl = document.getElementById('rev-sheet-list');
  listEl.innerHTML = filtered.map((sh) => {
    const s = getSubject(sh.subjectId);
    return `<div class="sheet-item ${sh.id === activeSheetId ? 'active' : ''}" data-sheet-id="${sh.id}"><span class="sheet-dot" style="background:${s.color}"></span><div><div class="sheet-item-title">${escapeHtml(sh.title)}</div><div class="sheet-item-meta">${escapeHtml(s.name)} â€¢ ${formatDateFr(sh.updatedAt)}</div></div></div>`;
  }).join('') || '<p class="muted">Aucune fiche.</p>';
  listEl.querySelectorAll('.sheet-item').forEach((el) => el.addEventListener('click', () => {
    const sh = state.revisionSheets.find((x) => x.id === el.dataset.sheetId);
    if (sh) { loadSheet(sh); renderRevisions(); }
  }));

  document.getElementById('rev-sheet-content').style.display = revPreviewMode ? 'none' : 'block';
  document.getElementById('rev-editor-preview').style.display = revPreviewMode ? 'block' : 'none';
  if (revPreviewMode) document.getElementById('rev-editor-preview').innerHTML = renderMarkdownSafe(document.getElementById('rev-sheet-content').value);
}

async function callGemini({ prompt, systemInstruction, inlineData }) {
  const apiKey = (document.getElementById('gemini-api-key').value || state.gemini.apiKey || '').trim();
  const model = (document.getElementById('gemini-model').value || state.gemini.model || 'gemini-2.5-flash').trim();
  if (!apiKey) throw new Error('Ajoute dâ€™abord ta clÃ© API Gemini ci-dessous.');
  state.gemini.apiKey = apiKey; state.gemini.model = model; persist();

  const parts = [];
  if (inlineData) parts.push({ inlineData });
  parts.push({ text: prompt });

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
      generationConfig: { temperature: 0.5, maxOutputTokens: 2500 }
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Erreur Gemini HTTP ${res.status}`);
  return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
}

async function runGemini(mode) {
  const out = document.getElementById('gemini-output');
  const subj = getSubject(document.getElementById('rev-sheet-subject').value);
  const topic = document.getElementById('gemini-topic').value.trim() || document.getElementById('rev-sheet-title').value.trim() || 'RÃ©vision';
  const extra = document.getElementById('rev-sheet-content').value.trim();
  out.innerHTML = '<p class="muted">â³ Gemini rÃ©flÃ©chitâ€¦</p>';

  try {
    if (mode === 'quiz') {
      const raw = await callGemini({
        prompt: `GÃ©nÃ¨re 5 questions QCM en franÃ§ais sur "${topic}" (${subj.name}). Contexte : ${extra}\nRÃ©ponds STRICTEMENT en JSON : [{"question":"...","choices":["A","B","C","D"],"answerIndex":0,"explanation":"..."}]`
      });
      const clean = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const qs = JSON.parse(clean.slice(clean.indexOf('['), clean.lastIndexOf(']') + 1));
      activeQuiz = { questions: qs, answers: {} };
      lastGeminiMode = 'quiz';
      lastGeminiOutput = qs.map((q, i) => `## Q${i + 1}. ${q.question}\n${q.choices.map((c, j) => `- ${j === q.answerIndex ? '**' + c + ' âœ…**' : c}`).join('\n')}`).join('\n\n');
      renderQuiz();
      return;
    }
    if (mode === 'flashcards') {
      const raw = await callGemini({
        prompt: `GÃ©nÃ¨re 6 flashcards en franÃ§ais sur "${topic}" (${subj.name}). Contexte : ${extra}\nRÃ©ponds STRICTEMENT en JSON : [{"front":"...","back":"..."}]`
      });
      const clean = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const cards = JSON.parse(clean.slice(clean.indexOf('['), clean.lastIndexOf(']') + 1));
      cards.forEach((c, i) => state.flashcards.unshift({ id: `fc-ai-${Date.now()}-${i}`, subjectId: subj.id, front: c.front, back: c.back, interval: 1, ease: 2.5, reps: 0, nextReview: todayIso() }));
      persist();
      out.innerHTML = `<p><strong>âœ… ${cards.length} flashcards ajoutÃ©es !</strong></p>` + renderMarkdownSafe(cards.map((c) => `- **${c.front}** â†’ ${c.back}`).join('\n'));
      renderBadges();
      return;
    }
    const prompt = mode === 'sheet'
      ? `CrÃ©e une fiche de rÃ©vision concise en Markdown simple (##, -, **gras**, \`formule\`) sur "${topic}" (${subj.name}). Notes : ${extra}`
      : `CrÃ©e un plan de rÃ©vision concret et motivant (durÃ©es, Pomodoro, exercices actifs) en Markdown simple sur "${topic}" (${subj.name}). Notes : ${extra}`;
    const text = await callGemini({ prompt });
    lastGeminiMode = mode;
    lastGeminiOutput = text;
    out.innerHTML = renderMarkdownSafe(text);
  } catch (err) {
    out.innerHTML = `<div class="status-banner error" style="margin:0">${escapeHtml(err.message)}</div>`;
  }
}

function renderQuiz() {
  if (!activeQuiz) return;
  const out = document.getElementById('gemini-output');
  let score = 0;
  activeQuiz.questions.forEach((q, i) => { if (activeQuiz.answers[i] === q.answerIndex) score++; });
  out.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:8px"><strong>Quiz QCM</strong><span>Score : ${score}/${activeQuiz.questions.length}</span></div>` +
    activeQuiz.questions.map((q, qi) => {
      const p = activeQuiz.answers[qi]; const done = p !== undefined;
      return `<div class="quiz-card"><div class="quiz-q">${qi + 1}. ${escapeHtml(q.question)}</div><div class="quiz-choices">${q.choices.map((c, ci) => {
        const cls = done ? (ci === q.answerIndex ? 'quiz-choice correct' : ci === p ? 'quiz-choice wrong' : 'quiz-choice') : 'quiz-choice';
        return `<button type="button" class="${cls}" data-q="${qi}" data-c="${ci}" ${done ? 'disabled' : ''}>${escapeHtml(c)}</button>`;
      }).join('')}</div>${done && q.explanation ? `<div class="quiz-exp">ðŸ’¡ ${escapeHtml(q.explanation)}</div>` : ''}</div>`;
    }).join('');
  out.querySelectorAll('.quiz-choice').forEach((b) => b.addEventListener('click', () => { activeQuiz.answers[Number(b.dataset.q)] = Number(b.dataset.c); renderQuiz(); }));
}

function renderFlashcards() {
  populateSelects();
  const due = getDueFlashcards();
  document.getElementById('fc-review-meta').textContent = `${due.length} carte(s) Ã  revoir`;
  const area = document.getElementById('fc-study-area');
  if (!due.length) { area.innerHTML = '<p class="muted" style="padding:24px">Toutes les flashcards sont Ã  jour ðŸŽ‰</p>'; return; }
  const c = due[0]; const s = getSubject(c.subjectId);
  area.innerHTML = `
    <div class="flashcard" id="fc-card">
      <div class="fc-subject-tag" style="color:${s.color}">${escapeHtml(s.name)} â€¢ ${fcRevealed ? 'RÃ‰PONSE' : 'QUESTION'}</div>
      <div class="fc-text">${escapeHtml(fcRevealed ? c.back : c.front)}</div>
      <div class="fc-hint">Touche pour retourner</div>
    </div>
    ${fcRevealed ? `<div class="fc-ratings"><button class="rate-btn" data-q="1">Revoir</button><button class="rate-btn" data-q="3">Dur</button><button class="rate-btn" data-q="4">Bien</button><button class="rate-btn" data-q="5">Facile</button></div>` : ''}
  `;
  document.getElementById('fc-card').addEventListener('click', () => { fcRevealed = !fcRevealed; renderFlashcards(); });
  area.querySelectorAll('.rate-btn').forEach((b) => b.addEventListener('click', () => {
    const q = Number(b.dataset.q);
    c.interval = q < 3 ? 1 : c.reps === 0 ? (q === 5 ? 4 : 1) : Math.max(2, Math.round(c.interval * c.ease));
    c.reps = q < 3 ? 0 : (c.reps || 0) + 1;
    c.nextReview = addDaysIso(c.interval);
    fcRevealed = false; persist(); renderAll();
  }));
}

function renderGrades() {
  document.getElementById('grades-bars').innerHTML = [...state.subjects].sort((a, b) => a.average - b.average).map((s) => `
    <div><div class="grade-bar-top"><strong>${escapeHtml(s.name)}</strong><span>${s.average.toFixed(1)}/20</span></div><div class="grade-track"><div class="grade-fill" style="width:${Math.min(100, (s.average / 20) * 100)}%;background:${s.color}"></div></div></div>
  `).join('');
}

function renderPomodoro() {
  const m = String(Math.floor(pomoRemaining / 60)).padStart(2, '0');
  const s = String(pomoRemaining % 60).padStart(2, '0');
  document.getElementById('pomo-display').textContent = `${m}:${s}`;
  document.getElementById('pomo-stats-line').textContent = `${state.pomodoro.sessionsToday || 0} session(s) â€¢ ${state.pomodoro.totalMinutesToday || 0} min aujourdâ€™hui`;
}

function renderAll() {
  renderBadges(); renderDashboard(); renderPlanning(); renderRevisions(); renderFlashcards(); renderGrades(); renderPomodoro();
}

function init() {
  state = loadState();
  // Service worker disabled inside Capacitor bundle

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.goto)));
  document.querySelectorAll('[data-hw-filter]').forEach((b) => b.addEventListener('click', () => {
    hwFilter = b.dataset.hwFilter;
    document.querySelectorAll('[data-hw-filter]').forEach((x) => x.classList.toggle('active', x === b));
    renderPlanning();
  }));

  if (state.revisionSheets.length) loadSheet(state.revisionSheets[0]);
  document.getElementById('rev-search').addEventListener('input', (e) => { revSearch = e.target.value; renderRevisions(); });
  document.getElementById('rev-subject-filter').addEventListener('change', (e) => { revFilter = e.target.value; renderRevisions(); });
  document.getElementById('rev-new-sheet-btn').addEventListener('click', () => { revPreviewMode = false; loadSheet(null); renderRevisions(); });
  document.getElementById('rev-toggle-preview-btn').addEventListener('click', () => { revPreviewMode = !revPreviewMode; renderRevisions(); });
  document.getElementById('rev-print-pdf-btn').addEventListener('click', () => { revPreviewMode = true; renderRevisions(); window.print(); });
  document.getElementById('rev-sheet-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('rev-sheet-title').value.trim();
    const subjectId = document.getElementById('rev-sheet-subject').value;
    const content = document.getElementById('rev-sheet-content').value;
    const ex = state.revisionSheets.find((x) => x.id === activeSheetId);
    if (ex) { ex.title = title; ex.subjectId = subjectId; ex.content = content; ex.updatedAt = todayIso(); }
    else { const c = { id: 'sh-' + Date.now(), subjectId, title, content, updatedAt: todayIso() }; state.revisionSheets.unshift(c); activeSheetId = c.id; }
    persist(); showToast('Fiche sauvegardÃ©e !'); renderAll();
  });
  document.getElementById('rev-delete-sheet-btn').addEventListener('click', () => {
    if (!activeSheetId) return;
    state.revisionSheets = state.revisionSheets.filter((x) => x.id !== activeSheetId);
    persist(); loadSheet(state.revisionSheets[0] || null); renderAll();
  });

  // File import (Text / PDF / Image -> Gemini)
  document.getElementById('rev-import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const baseTitle = file.name.replace(/\.[^.]+$/, '');
    if (file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name)) {
      const content = await file.text();
      const created = { id: 'sh-' + Date.now(), subjectId: document.getElementById('rev-sheet-subject').value, title: baseTitle, content, updatedAt: todayIso() };
      state.revisionSheets.unshift(created); persist(); loadSheet(created); showToast('Fichier importÃ© !'); renderAll();
      return;
    }
    try {
      showToast('Analyse par Geminiâ€¦');
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const base64 = String(dataUrl).split(',')[1];
      const content = await callGemini({
        prompt: 'Transforme ce cours en fiche de rÃ©vision structurÃ©e en Markdown simple (##, -, **gras**, `formule`) en franÃ§ais.',
        inlineData: { mimeType: file.type || 'image/jpeg', data: base64 }
      });
      const created = { id: 'sh-' + Date.now(), subjectId: document.getElementById('rev-sheet-subject').value, title: baseTitle, content, updatedAt: todayIso() };
      state.revisionSheets.unshift(created); persist(); loadSheet(created); revPreviewMode = true; showToast('Fiche crÃ©Ã©e depuis le cours !'); renderAll();
    } catch (err) {
      showToast(err.message);
    }
  });

  // Gemini controls
  document.getElementById('gemini-save-key-btn').addEventListener('click', () => {
    state.gemini.apiKey = document.getElementById('gemini-api-key').value.trim();
    state.gemini.model = document.getElementById('gemini-model').value;
    persist(); showToast('ClÃ© API Gemini enregistrÃ©e !'); renderRevisions();
  });
  document.getElementById('gemini-gen-plan-btn').addEventListener('click', () => runGemini('plan'));
  document.getElementById('gemini-gen-sheet-btn').addEventListener('click', () => runGemini('sheet'));
  document.getElementById('gemini-gen-quiz-btn').addEventListener('click', () => runGemini('quiz'));
  document.getElementById('gemini-gen-fc-btn').addEventListener('click', () => runGemini('flashcards'));
  document.getElementById('rev-plan-btn').addEventListener('click', () => runGemini('plan'));
  document.getElementById('rev-quiz-btn').addEventListener('click', () => runGemini('quiz'));
  document.getElementById('rev-fc-btn').addEventListener('click', () => runGemini('flashcards'));
  document.getElementById('gemini-save-as-sheet-btn').addEventListener('click', () => {
    if (!lastGeminiOutput) return;
    const c = { id: 'sh-' + Date.now(), subjectId: document.getElementById('rev-sheet-subject').value, title: (lastGeminiMode === 'plan' ? 'Plan â€” ' : 'Fiche â€” ') + (document.getElementById('gemini-topic').value.trim() || 'Gemini'), content: lastGeminiOutput, updatedAt: todayIso() };
    state.revisionSheets.unshift(c); persist(); loadSheet(c); revPreviewMode = true; showToast('EnregistrÃ© en fiche !'); renderAll();
  });

  // Flashcards
  document.getElementById('fc-subject-filter').addEventListener('change', (e) => { fcFilter = e.target.value; fcRevealed = false; renderFlashcards(); });
  document.getElementById('fc-add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.flashcards.unshift({ id: 'fc-' + Date.now(), subjectId: document.getElementById('fc-new-subject').value, front: document.getElementById('fc-new-front').value.trim(), back: document.getElementById('fc-new-back').value.trim(), interval: 1, ease: 2.5, reps: 0, nextReview: todayIso() });
    document.getElementById('fc-new-front').value = ''; document.getElementById('fc-new-back').value = '';
    persist(); showToast('Flashcard ajoutÃ©e !'); renderAll();
  });

  // Pomodoro
  document.querySelectorAll('.pomo-mode').forEach((b) => b.addEventListener('click', () => {
    clearInterval(pomoTimer); pomoTimer = null; pomoMode = b.dataset.pomo;
    pomoRemaining = pomoMode === 'short' ? 300 : pomoMode === 'long' ? 900 : 1500;
    document.querySelectorAll('.pomo-mode').forEach((x) => x.classList.toggle('active', x === b));
    document.getElementById('pomo-start-btn').textContent = 'DÃ©marrer';
    renderPomodoro();
  }));
  document.getElementById('pomo-start-btn').addEventListener('click', () => {
    const btn = document.getElementById('pomo-start-btn');
    if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; btn.textContent = 'Reprendre'; return; }
    btn.textContent = 'Pause';
    pomoTimer = setInterval(() => {
      pomoRemaining--;
      if (pomoRemaining <= 0) {
        clearInterval(pomoTimer); pomoTimer = null; btn.textContent = 'DÃ©marrer';
        if (pomoMode === 'work') { state.pomodoro.sessionsToday = (state.pomodoro.sessionsToday || 0) + 1; state.pomodoro.totalMinutesToday = (state.pomodoro.totalMinutesToday || 0) + 25; persist(); }
        showToast('Session terminÃ©e !');
        pomoRemaining = 1500;
      }
      renderPomodoro();
    }, 1000);
  });
  document.getElementById('pomo-reset-btn').addEventListener('click', () => {
    clearInterval(pomoTimer); pomoTimer = null; pomoRemaining = pomoMode === 'short' ? 300 : pomoMode === 'long' ? 900 : 1500;
    document.getElementById('pomo-start-btn').textContent = 'DÃ©marrer'; renderPomodoro();
  });

  // Modal quick add (homework / grade)
  const closeModal = () => document.getElementById('modal-backdrop').classList.remove('open');
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('add-hw-btn').addEventListener('click', () => {
    const opts = state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    document.getElementById('modal-title').textContent = 'Ajouter un devoir';
    document.getElementById('modal-body').innerHTML = `<form id="m-hw" class="form-stack"><select name="subjectId" class="input">${opts}</select><select name="type" class="input"><option value="test">ContrÃ´le</option><option value="homework">Devoir</option></select><input name="title" class="input" placeholder="Titre" required /><input name="dueDate" type="date" class="input" value="${addDaysIso(2)}" required /><button class="btn btn-primary" type="submit">Ajouter</button></form>`;
    document.getElementById('modal-backdrop').classList.add('open');
    document.getElementById('m-hw').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      state.homework.push({ id: 'hw-' + Date.now(), subjectId: fd.get('subjectId'), type: fd.get('type'), title: fd.get('title'), dueDate: fd.get('dueDate'), done: false });
      persist(); closeModal(); renderAll();
    });
  });
  document.getElementById('add-grade-btn').addEventListener('click', () => {
    const opts = state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    document.getElementById('modal-title').textContent = 'Ajouter une note';
    document.getElementById('modal-body').innerHTML = `<form id="m-gr" class="form-stack"><select name="subjectId" class="input">${opts}</select><input name="value" type="number" step="0.25" min="0" max="20" class="input" placeholder="Note /20" required /><button class="btn btn-primary" type="submit">Enregistrer</button></form>`;
    document.getElementById('modal-backdrop').classList.add('open');
    document.getElementById('m-gr').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const s = state.subjects.find((x) => x.id === fd.get('subjectId'));
      if (s) { s.average = Number(fd.get('value')); }
      persist(); closeModal(); renderAll();
    });
  });

  // Pronote Sync via local PC relay
  document.getElementById('qr-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const banner = document.getElementById('qr-status-banner');
    banner.textContent = 'Synchronisation en coursâ€¦'; banner.className = 'status-banner';
    try {
      const res = await fetch('/api/pronote/sync-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrJson: document.getElementById('qr-json-input').value.trim(),
          pin: document.getElementById('qr-pin-input').value.trim(),
          deviceUUID: state.connection?.deviceUUID || undefined
        })
      });
      const data = await res.json();
      if (!data.ok) { banner.textContent = data.error; banner.className = 'status-banner error'; return; }
      state.connection = { status: 'connected', studentName: data.studentName, deviceUUID: data.deviceUUID };
      if (data.subjects?.length) state.subjects = data.subjects;
      if (data.homework?.length) {
        state.homework = data.homework.map((h) => {
          if (!state.subjects.find((s) => s.id === h.subjectId)) state.subjects.push({ id: h.subjectId, name: h.subjectName || 'Autre', color: h.color || '#6366f1', average: 12, coefficient: 1, grades: [] });
          return h;
        });
      }
      persist();
      banner.textContent = `SynchronisÃ© (${data.studentName}) â€” ${data.homework.length} devoirs importÃ©s.`;
      banner.className = 'status-banner success';
      showToast('Pronote synchronisÃ© !');
      renderAll();
    } catch {
      banner.textContent = 'Relais PC introuvable. Lance Lancer-PronoteRevise-Mobile.bat sur ton PC (mÃªme Wi-Fi).';
      banner.className = 'status-banner error';
    }
  });

  document.getElementById('reset-demo-btn').addEventListener('click', () => {
    state = createDefaultData(); persist(); loadSheet(state.revisionSheets[0]); showToast('DonnÃ©es DÃ©mo rechargÃ©es !'); renderAll();
  });

  renderAll();
}

init();
