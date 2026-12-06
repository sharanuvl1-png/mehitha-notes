/* Mehitha Notes — offline-first notes with GitHub sync.
   Data lives in localStorage on each device. Optional sync keeps one JSON file
   (notes.json) in the user's own private GitHub repo, merged note-by-note. */
(() => {
'use strict';

// ---------- Storage ----------
const KEY = 'mnotes.v1', CFG = 'mnotes.cfg', SYNC = 'mnotes.sync';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const now = () => Date.now();
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 8);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let db = load(KEY, null);
if (!db) {
  db = { notes: {}, folders: {} };
  const t = now();
  const welcome = { id: 'welcome', title: 'Welcome to Mehitha Notes 👋', folder: null, pinned: true, archived: false, trashed: false, color: 'orange', createdAt: t, updatedAt: t,
    body: `Your notes live on this device and work offline. Turn on **Sync** (bottom of the menu) to continue on your phone or computer.

## Try these
- [ ] Tap 🎙 and speak a note
- [ ] Make a checklist with the ☑ button
- [ ] Add a \`#tag\` anywhere in a note
- [ ] Pin important notes with 📌
- [ ] Press 👁 to switch between reading and editing

## Handy formatting
**bold**, *italic*, ~~strike~~, \`code\`, > quotes, and links like https://example.com

#welcome` };
  db.notes[welcome.id] = welcome;
  save(KEY, db);
}
let cfg = load(CFG, { theme: 'system', view: 'grid', sort: 'updated', lang: 'en-IN', mode: 'edit' });
let syncCfg = load(SYNC, null); // { repo:'owner/name', token, path, lastSync, device }

const persist = () => save(KEY, db);
const saveCfg = () => save(CFG, cfg);

// ---------- State ----------
let view = { kind: 'all', id: null }; // all | pinned | tasks | folder | tag | archive | trash | unfiled
let query = '';
let currentId = null;
let selectedCardIdx = -1;

const CAT_EMOJI = ['🙂','💼','💡','🛒','💰','🏠','❤️','🩺','✈️','📚','🎯','🎨','🍳','👨‍👩‍👧','🚗','🏋️','🎵','🌱','🧾','📈','🎁','⭐','🔧','🙏'];
const CAT_COLORS = ['blue','purple','yellow','green','orange','red','teal','pink','grey'];
let doneOpen = false;
const COLORS = ['', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'grey'];
const IST = { timeZone: 'Asia/Kolkata' };

// ---------- Helpers ----------
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const liveNotes = () => Object.values(db.notes).filter(n => !n.deleted);
const catOf = n => n?.folder && db.folders[n.folder] && !db.folders[n.folder].deleted ? db.folders[n.folder] : null;
const catIcon = f => f.emoji || '📁';
const PIC_ICONS = ["shopping_cart", "briefcase", "light_bulb", "money_bag", "house", "red_heart", "airplane", "books", "stethoscope", "pill", "graduation_cap", "teddy_bear", "birthday_cake", "fork_and_knife_with_plate", "cooking", "running_shoe", "bicycle", "automobile", "laptop", "mobile_phone", "camera", "musical_notes", "artist_palette", "seedling", "potted_plant", "paw_prints", "dog_face", "cat_face", "receipt", "chart_increasing", "credit_card", "bank", "coin", "wrapped_gift", "party_popper", "spiral_calendar", "alarm_clock", "memo", "clipboard", "pushpin", "rocket", "trophy", "star", "sparkles", "hindu_temple", "diya_lamp", "mango", "hot_beverage", "ambulance", "baby_bottle", "basket", "beach_with_umbrella", "bell", "bookmark_tabs", "brain", "bus", "butterfly", "clapper_board", "crown", "desktop_computer", "dollar_banknote", "envelope", "fire", "four_leaf_clover", "fuel_pump", "gem_stone", "globe_showing_asia-australia", "glowing_star", "green_salad", "handbag", "headphone", "hospital", "hourglass_done", "key", "lipstick", "locked", "motor_scooter", "office_building", "open_book", "package", "pencil", "pot_of_food", "puzzle_piece", "rainbow", "red_apple", "school", "shield", "shopping_bags", "soccer_ball", "speech_balloon", "spiral_notepad", "studio_microphone", "sun", "t-shirt", "teacup_without_handle", "television", "tent", "test_tube", "thought_balloon", "toolbox", "train", "video_game", "wrench"];
const picLabel = k => k.replace(/_/g, ' ');
// HTML for a category's picture: own photo > picture icon > emoji
function catPic(f, cls = 'cpic') {
  if (!f) return '';
  if (f.cover) return `<span class="${cls} is-photo" data-cover="${f.cover.id}"></span>`;
  if (f.icon && PIC_ICONS.includes(f.icon)) return `<img class="${cls}" src="icons/${f.icon}.webp" alt="" decoding="async">`;
  return `<span class="${cls} is-emoji">${catIcon(f)}</span>`;
}
const liveFolders = () => Object.values(db.folders).filter(f => !f.deleted).sort((a, b) => a.name.localeCompare(b.name));
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_-]{1,40})/gu;
function tagsOf(n) {
  const out = new Set(); let m; TAG_RE.lastIndex = 0;
  const text = (n.title + '\n' + n.body).replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  while ((m = TAG_RE.exec(text))) if (!/^\d+$/.test(m[2])) out.add(m[2].toLowerCase());
  return [...out];
}
function tasksOf(n) {
  const items = []; const lines = n.body.split('\n');
  lines.forEach((l, i) => { const m = l.match(/^\s*[-*+] \[( |x|X)\] (.*)$/); if (m) items.push({ line: i, done: m[1] !== ' ', text: m[2] }); });
  return items;
}
function displayTitle(n) {
  if (n.title.trim()) return n.title.trim();
  const first = n.body.split('\n').find(l => l.trim());
  return first ? first.replace(/^[#>*\-+\s]+|\[[ xX]\]\s*/g, '').slice(0, 80) : 'Untitled';
}
function plainSnippet(n) {
  let b = n.body;
  if (!n.title.trim()) { const lines = b.split('\n'); const i = lines.findIndex(l => l.trim()); if (i >= 0) lines.splice(i, 1); b = lines.join('\n'); }
  return b.replace(/```[\s\S]*?```/g, '[code]').replace(/^#{1,6}\s+/gm, '').replace(/^(\s*#[\p{L}\p{N}_-]+)+\s*$/gmu, '').replace(/\*\*|__|~~|`/g, '').replace(/^\s*[-*+] \[[ xX]\] .*$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 400);
}
function fmtWhen(t) {
  const d = new Date(t), diff = (now() - t) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
  const today = new Date().toLocaleDateString('en-IN', IST);
  if (d.toLocaleDateString('en-IN', IST) === today) return d.toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit' });
  const y = new Date(now() - 864e5).toLocaleDateString('en-IN', IST);
  if (d.toLocaleDateString('en-IN', IST) === y) return 'Yesterday';
  const sameYear = d.toLocaleDateString('en-IN', { ...IST, year: 'numeric' }) === new Date().toLocaleDateString('en-IN', { ...IST, year: 'numeric' });
  return d.toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
const fmtFull = t => new Date(t).toLocaleString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const todayTitle = () => new Date().toLocaleDateString('en-IN', { ...IST, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const isMobile = () => matchMedia('(max-width:820px)').matches;

// ---------- Markdown (small, safe) ----------
function inline(s) {
  s = esc(s);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)'"])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  s = s.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a || b}</strong>`);
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[\s(])#([\p{L}\p{N}_-]{1,40})/gu, (m, p, t) => /^\d+$/.test(t) ? m : `${p}<span class="tag" data-tag="${t.toLowerCase()}">#${t}</span>`);
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  return s;
}
function renderMd(src, opts = {}) {
  const lines = src.split('\n'); let html = '', i = 0, para = [];
  const flush = () => { if (para.length) { html += `<p>${para.map(inline).join('<br>')}</p>`; para = []; } };
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { flush(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; html += `<pre><code>${esc(buf.join('\n'))}</code></pre>`; continue; }
    let m;
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { flush(); html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { flush(); html += '<hr>'; i++; continue; }
    if (/^>\s?/.test(l)) { flush(); const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); html += `<blockquote>${buf.map(inline).join('<br>')}</blockquote>`; continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      flush(); const ordered = /^\s*\d+[.)]/.test(l); let main = '', done = '', nDone = 0;
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        const t = lines[i].match(/^\s*[-*+] \[( |x|X)\] (.*)$/);
        if (t) { const d = t[1] !== ' '; const li = `<li class="task${d ? ' done' : ''}"><input type="checkbox" data-line="${i}"${d ? ' checked' : ''}><span>${inline(t[2])}</span></li>`; if (d && opts.fold) { done += li; nDone++; } else main += li; }
        else main += `<li>${inline(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ''))}</li>`;
        i++;
      }
      if (main) html += ordered ? `<ol>${main}</ol>` : `<ul>${main}</ul>`;
      if (nDone) html += `<details class="done-group"${doneOpen ? ' open' : ''}><summary>✓ ${nDone} ticked item${nDone > 1 ? 's' : ''}</summary><ul>${done}</ul></details>`;
      continue;
    }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l); i++;
  }
  flush();
  return html || '<p class="empty-note">Empty note. Tap to write.</p>';
}

// ---------- Theme ----------
function applyTheme() {
  const dark = cfg.theme === 'dark' || (cfg.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.accent = cfg.accent || 'tangerine';
  document.documentElement.dataset.size = cfg.size || 'm';
  $$('meta[name="theme-color"]').forEach(m => m.content = dark ? '#16161a' : '#f7f5f0');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- Sidebar ----------
function counts() {
  const c = { all: 0, pinned: 0, tasks: 0, archive: 0, trash: 0, unfiled: 0, rem: 0, folders: {}, tags: {} };
  for (const n of liveNotes()) {
    if (n.trashed) { c.trash++; continue; }
    if (n.archived) { c.archive++; continue; }
    c.all++; if (n.pinned) c.pinned++; if (n.remindAt) c.rem++;
    if (tasksOf(n).some(t => !t.done)) c.tasks++;
    if (n.folder && db.folders[n.folder] && !db.folders[n.folder].deleted) c.folders[n.folder] = (c.folders[n.folder] || 0) + 1; else c.unfiled++;
    for (const t of tagsOf(n)) c.tags[t] = (c.tags[t] || 0) + 1;
  }
  return c;
}
function renderSidebar() {
  const c = counts();
  const items = [['all', '🗒', 'All notes', c.all], ['pinned', '📌', 'Pinned', c.pinned], ['tasks', '☑', 'To-dos', c.tasks], ['reminders', '⏰', 'Reminders', c.rem], ['unfiled', '📥', 'No category', c.unfiled], ['archive', '🗄', 'Archive', c.archive], ['trash', '🗑', 'Trash', c.trash]];
  $('#navMain').innerHTML = items.map(([k, ico, label, n]) =>
    `<button data-kind="${k}" class="${view.kind === k ? 'active' : ''}"><span class="n-ico">${ico}</span>${label}<span class="n-count">${n || ''}</span></button>`).join('');
  $('#navFolders').innerHTML = liveFolders().map(f =>
    `<button data-kind="folder" data-id="${f.id}" class="${view.kind === 'folder' && view.id === f.id ? 'active' : ''}"><span class="n-ico">${catPic(f, 'cpic sm')}</span>${esc(f.name)}<span class="n-count">${c.folders[f.id] || ''}</span></button>`).join('') ||
    '<div class="muted small" style="padding:2px 10px">No categories yet</div>';
  setTimeout(() => hydrateCovers($('#sidebar')), 0);
  const tags = Object.entries(c.tags).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  $('#navTags').innerHTML = tags.map(([t]) => `<button data-kind="tag" data-id="${esc(t)}" class="${view.kind === 'tag' && view.id === t ? 'active' : ''}">#${esc(t)}</button>`).join('') ||
    '<div class="muted small" style="padding:2px 4px">Type #word in a note</div>';
}
function setView(kind, id = null) {
  view = { kind, id }; selectedCardIdx = -1;
  $('#app').classList.remove('drawer');
  renderSidebar(); renderList();
}
$('#sidebar').addEventListener('click', e => {
  const b = e.target.closest('button[data-kind]'); if (!b) return;
  setView(b.dataset.kind, b.dataset.id || null);
});
$('#sidebar').addEventListener('contextmenu', e => {
  const b = e.target.closest('button[data-kind="folder"]'); if (!b) return;
  e.preventDefault(); folderMenu(b.dataset.id, e.clientX, e.clientY);
});
let pressTimer;
$('#navFolders').addEventListener('touchstart', e => {
  const b = e.target.closest('button[data-kind="folder"]'); if (!b) return;
  const t = e.touches[0]; pressTimer = setTimeout(() => folderMenu(b.dataset.id, t.clientX, t.clientY), 550);
}, { passive: true });
['touchend', 'touchmove'].forEach(ev => $('#navFolders').addEventListener(ev, () => clearTimeout(pressTimer), { passive: true }));

function folderMenu(id, x, y) {
  const f = db.folders[id];
  openMenu(x, y, [
    { label: '✏️ Edit category', fn: () => categoryModal(f) },
    { label: '🗑 Delete category (keeps notes)', cls: 'danger', fn: () => {
      for (const n of liveNotes()) if (n.folder === id) { n.folder = null; n.updatedAt = now(); }
      f.deleted = true; f.updatedAt = now(); if (view.id === id) view = { kind: 'all', id: null }; commit(); toast('Category deleted. Its notes are kept.'); } }
  ]);
}
$('#addFolder').onclick = () => categoryModal(null, f => setView('folder', f.id));
function categoryModal(orig, onDone) {
  const isNew = !orig; const f = orig ? { ...orig } : { name: '', emoji: CAT_EMOJI[Math.floor(Math.random() * 12)], icon: PIC_ICONS[Math.floor(Math.random() * 24)], color: CAT_COLORS[Math.floor(Math.random() * 6)] };
  openModal(isNew ? 'New category' : 'Edit category', `<div class="cat-preview" id="cPrev"></div>
    <div class="field"><label for="cName">Name</label><input id="cName" maxlength="30" value="${esc(f.name)}" placeholder="e.g. Travel, Kids, Health" autocomplete="off"></div>
    <label class="lbl">Picture</label>
    <div class="seg pic-tabs" id="cTabs"><button data-t="pics" class="on">🎨 Icons</button><button data-t="photo">📷 My photo</button><button data-t="emoji">🙂 Emoji</button></div>
    <div class="pic-pane" data-p="pics"><div class="pic-grid" id="cPics">${PIC_ICONS.map(k => `<button data-i="${k}" title="${picLabel(k)}" aria-label="${picLabel(k)}"><img src="icons/${k}.webp" alt="" loading="lazy"></button>`).join('')}</div></div>
    <div class="pic-pane hidden" data-p="photo"><div class="cover-pick"><span class="cover-prev" id="cCov">🖼</span><div class="cover-btns"><button class="btn-primary" id="cCamBtn">📸 Take a photo</button><button class="btn-secondary" id="cCovBtn">🖼 Choose from gallery</button><button class="link-btn ${f.cover ? '' : 'hidden'}" id="cCovDel">Remove photo</button></div><input type="file" accept="image/*" id="cCovIn" hidden><input type="file" accept="image/*" capture="environment" id="cCamIn" hidden></div></div>
    <div class="pic-pane hidden" data-p="emoji"><div class="emoji-grid" id="cEmo">${CAT_EMOJI.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div></div>
    <label class="lbl">Colour</label><div class="colors-row" id="cCol">${CAT_COLORS.map(c => `<button class="swatch c-${c}" data-c="${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="row end"><button class="btn-secondary" id="cCancel">Cancel</button><button class="btn-primary" id="cSave">${isNew ? 'Create' : 'Save'}</button></div>`, b => {
    const upd = () => {
      $('#cPrev', b).innerHTML = `<span class="cat-tile preview c-${f.color}">${f.cover ? `<span class="tile-img" data-cover="${f.cover.id}"></span>` : `<span class="tile-art">${catPic(f, 'cpic tile')}</span>`}<span class="tile-body"><b>${esc($('#cName', b).value.trim() || 'Category')}</b></span></span>`;
      $$('#cPics button', b).forEach(x => x.classList.toggle('on', !f.cover && x.dataset.i === f.icon));
      const cv = $('#cCov', b); cv.textContent = f.cover ? '' : '🖼'; cv.dataset.cover = f.cover ? f.cover.id : ''; cv.removeAttribute('data-ok'); cv.style.backgroundImage = '';
      $('#cCovDel', b).classList.toggle('hidden', !f.cover); hydrateCovers(b);
      $$('#cEmo button', b).forEach(x => x.classList.toggle('on', !f.cover && !f.icon && x.dataset.e === f.emoji));
      $$('#cCol button', b).forEach(x => x.classList.toggle('cur', x.dataset.c === f.color));
    };
    upd(); setTimeout(() => $('#cName', b)?.focus(), 50);
    $('#cName', b).oninput = upd;
    $('#cEmo', b).onclick = e => { const x = e.target.closest('button'); if (x) { f.emoji = x.dataset.e; f.icon = null; f.cover = null; upd(); } };
    $('#cPics', b).onclick = e => { const x = e.target.closest('button'); if (x) { f.icon = x.dataset.i; f.cover = null; upd(); } };
    $('#cTabs', b).onclick = e => { const t = e.target.closest('button')?.dataset.t; if (!t) return; $$('#cTabs button', b).forEach(x => x.classList.toggle('on', x.dataset.t === t)); $$('.pic-pane', b).forEach(p => p.classList.toggle('hidden', p.dataset.p !== t)); };
    $('#cCamBtn', b).onclick = () => $('#cCamIn', b).click();
    $('#cCamIn', b).onchange = e => $('#cCovIn', b).onchange(e);
    $('#cCol', b).onclick = e => { const x = e.target.closest('button'); if (x) { f.color = x.dataset.c; upd(); } };
    $('#cCovBtn', b).onclick = () => $('#cCovIn', b).click();
    $('#cCovDel', b).onclick = () => { f.cover = null; upd(); };
    $('#cCovIn', b).onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; const { blob } = await compressImage(file, 800, 0.8); const id = 'm' + uid(); await mPut(id, blob); f.cover = { id, type: 'image', mime: 'image/jpeg' }; tempMedia[id] = f.cover; upd(); };
    $('#cCancel', b).onclick = closeModal;
    const save = () => {
      const name = $('#cName', b).value.trim(); if (!name) { $('#cName', b).focus(); return; }
      f.name = name; f.updatedAt = now(); if (isNew) f.id = uid();
      db.folders[f.id] = { ...(db.folders[f.id] || {}), ...f }; closeModal(); commit(); fillFolderSel();
      onDone && onDone(db.folders[f.id]);
    };
    $('#cSave', b).onclick = save; $('#cName', b).onkeydown = e => { if (e.key === 'Enter') save(); };
  });
}
function seedCategories() {
  const SEED_ICONS = { 'cat-personal': 'red_heart', 'cat-work': 'briefcase', 'cat-ideas': 'light_bulb', 'cat-shopping': 'shopping_cart', 'cat-money': 'money_bag' };
  let mig = false; for (const [id, ic] of Object.entries(SEED_ICONS)) { const f = db.folders[id]; if (f && !f.deleted && !f.icon && !f.cover && f.updatedAt === 1) { f.icon = ic; mig = true; } } if (mig) persist();
  if (cfg.seeded) return; cfg.seeded = true; saveCfg();
  if (liveFolders().length) return;
  [['cat-personal', 'Personal', '🙂', 'blue'], ['cat-work', 'Work', '💼', 'purple'], ['cat-ideas', 'Ideas', '💡', 'yellow'], ['cat-shopping', 'Shopping', '🛒', 'green'], ['cat-money', 'Money', '💰', 'teal']]
    .forEach(([id, name, emoji, color]) => { if (!db.folders[id]) db.folders[id] = { id, name, emoji, color, icon: SEED_ICONS[id], updatedAt: 1 }; });
  persist();
}
function renderCatBar() {
  const bar = $('#catBar'); const show = !['trash', 'archive'].includes(view.kind) && !query;
  bar.classList.toggle('hidden', !show); if (!show) return;
  const c = counts();
  bar.innerHTML = `<button class="cat-chip ${view.kind === 'all' ? 'on' : ''}" data-cat="">✨ All</button>` +
    liveFolders().map(f => `<button class="cat-chip c-${f.color || 'grey'} ${view.kind === 'folder' && view.id === f.id ? 'on' : ''}" data-cat="${f.id}">${catPic(f, 'cpic cchip')} ${esc(f.name)}${c.folders[f.id] ? `<em>${c.folders[f.id]}</em>` : ''}</button>`).join('') +
    `<button class="cat-chip add" data-cat="__new" title="New category" aria-label="New category">＋</button>`;
}
$('#catBar').addEventListener('click', e => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  const v = b.dataset.cat;
  if (v === '__new') return categoryModal(null, f => setView('folder', f.id));
  if (!v || (view.kind === 'folder' && view.id === v)) setView('all'); else setView('folder', v);
});
$('#catBar').addEventListener('contextmenu', e => { const b = e.target.closest('[data-cat]'); if (!b || !db.folders[b.dataset.cat]) return; e.preventDefault(); folderMenu(b.dataset.cat, e.clientX, e.clientY); });
function catPicker(n, x, y) {
  openMenu(x, y, [
    ...liveFolders().map(f => ({ label: `${catPic(f, 'cpic sm')} ${esc(f.name)}${n.folder === f.id ? ' <b class="tick">✓</b>' : ''}`, fn: () => { n.folder = f.id; touch(n); commit(); fillFolderSel(); toast(`Moved to ${f.name}`); } })),
    { label: (catOf(n) ? '' : '✓ ') + '📥 No category', fn: () => { n.folder = null; touch(n); commit(); fillFolderSel(); } },
    { sep: true },
    { label: '＋ New category…', fn: () => categoryModal(null, f => { n.folder = f.id; touch(n); commit(); fillFolderSel(); }) }
  ]);
  hydrateCovers($('#menu'));
}

// ---------- List ----------
function filtered() {
  let ns = liveNotes();
  const k = view.kind;
  ns = ns.filter(n => k === 'trash' ? n.trashed : k === 'archive' ? (n.archived && !n.trashed) : (!n.trashed && !n.archived));
  if (k === 'pinned') ns = ns.filter(n => n.pinned);
  if (k === 'tasks') ns = ns.filter(n => tasksOf(n).some(t => !t.done));
  if (k === 'folder') ns = ns.filter(n => n.folder === view.id);
  if (k === 'unfiled') ns = ns.filter(n => !n.folder || !db.folders[n.folder] || db.folders[n.folder].deleted);
  if (k === 'tag') ns = ns.filter(n => tagsOf(n).includes(view.id));
  if (k === 'reminders') ns = ns.filter(n => n.remindAt);
  if (query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    ns = ns.filter(n => { const hay = (n.title + '\n' + n.body + '\n' + (db.folders[n.folder]?.name || '') + '\n' + (n.media || []).map(m => m.text || '').join(' ')).toLowerCase(); return words.every(w => hay.includes(w)); });
  }
  const s = cfg.sort;
  if (k === 'reminders') return ns.sort((a, b) => a.remindAt - b.remindAt);
  ns.sort((a, b) => s === 'title' ? displayTitle(a).localeCompare(displayTitle(b)) : s === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt);
  return ns;
}
function hl(text) {
  if (!query) return esc(text);
  let out = esc(text);
  for (const w of query.split(/\s+/).filter(Boolean)) out = out.replace(new RegExp('(' + esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>');
  return out;
}
function greeting() {
  const h = +new Date().toLocaleString('en-IN', { ...IST, hour: 'numeric', hour12: false });
  return h < 5 ? 'Late night thoughts 🌙' : h < 12 ? 'Good morning ☀️' : h < 17 ? 'Good afternoon 🌤' : h < 21 ? 'Good evening 🌆' : 'Good night 🌙';
}
const todayShort = () => new Date().toLocaleDateString('en-IN', { ...IST, weekday: 'long', day: 'numeric', month: 'long' });
const dayKey = t => new Date(t).toLocaleDateString('en-CA', IST);
function statsHtml() {
  const ns = liveNotes().filter(n => !n.trashed);
  const open = ns.filter(n => !n.archived).reduce((a, n) => a + tasksOf(n).filter(t => !t.done).length, 0);
  const days = new Set(); ns.forEach(n => { days.add(dayKey(n.createdAt)); days.add(dayKey(n.updatedAt)); });
  let streak = 0, d = now();
  if (!days.has(dayKey(d))) d -= 864e5;
  while (days.has(dayKey(d))) { streak++; d -= 864e5; }
  const week = ns.filter(n => now() - n.updatedAt < 7 * 864e5).length;
  const tile = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
  return tile(ns.filter(n => !n.archived).length, 'notes') + tile(open, 'to-dos') + tile(week, 'this week') + tile(streak + '🔥', 'streak');
}
function cardHtml(n, i = 0) {
  const all = tasksOf(n), tags = tagsOf(n);
  const tasks = [...all.filter(t => !t.done), ...all.filter(t => t.done)];
  const done = tasks.filter(t => t.done).length;
  const snip = plainSnippet(n);
  const taskList = tasks.length ? `<ul class="tasks">${tasks.slice(0, 4).map(t => `<li class="${t.done ? 'done' : ''}"><input type="checkbox" data-line="${t.line}"${t.done ? ' checked' : ''}${n.trashed ? ' disabled' : ''}><span>${hl(t.text.replace(/\*\*|~~|`/g, ''))}</span></li>`).join('')}${tasks.length > 4 ? `<li class="muted">+ ${tasks.length - 4} more</li>` : ''}</ul>` : '';
  const cf = catOf(n);
  const folder = cf && view.kind !== 'folder' ? `<span class="cat-mini c-${cf.color || 'grey'}">${catPic(cf, 'cpic xs')} ${esc(cf.name)}</span>` : '';
  const rem = n.remindAt ? `<span class="rem ${n.remindAt <= now() ? 'late' : ''}">⏰ ${fmtRemind(n.remindAt)}${n.repeat ? ' ↻' : ''}</span>` : '';
  const img = (n.media || []).find(m => m.type === 'image'), aud = (n.media || []).filter(m => m.type === 'audio'), nImg = (n.media || []).filter(m => m.type === 'image').length;
  return `<div class="card ${n.color ? 'c-' + n.color : ''} ${n.id === currentId ? 'sel' : ''} ${img ? 'has-cover' : ''}" data-id="${n.id}" tabindex="0" style="--i:${Math.min(i, 12)}">
    ${img ? `<div class="cover" data-cover="${img.id}">${nImg > 1 ? `<span class="cover-count">📷 ${nImg}</span>` : ''}</div>` : ''}
    ${n.pinned && !n.trashed ? '<span class="pin">📌</span>' : ''}
    <h3>${hl(displayTitle(n))}</h3>
    ${snip ? `<div class="snip">${hl(snip)}</div>` : ''}${taskList}
    <div class="foot">${rem}${aud.length ? `<span class="aud-badge">🎧 ${fmtDur(aud.reduce((a, m) => a + (m.dur || 0), 0))}</span>` : ''}<span>${fmtWhen(n.updatedAt)}</span>${folder}${tags.slice(0, 3).map(t => `<span class="tag">#${esc(t)}</span>`).join('')}${tasks.length ? `<span class="prog"><span class="bar"><i style="width:${Math.round(done / tasks.length * 100)}%"></i></span>${done}/${tasks.length}</span>` : ''}</div>
  </div>`;
}
function renderList() {
  const ns = filtered();
  if (view.kind === 'cats') return renderCatsPage();
  const titles = { all: 'All notes', pinned: 'Pinned', tasks: 'To-dos', archive: 'Archive', trash: 'Trash', unfiled: 'No category', reminders: 'Reminders' };
  const home = view.kind === 'all' && !query;
  const kickers = { reminders: 'Coming up', pinned: 'Smart list', tasks: 'Smart list', archive: 'Stored away', trash: 'Kept for 30 days', unfiled: 'Smart list', folder: 'Folder', tag: 'Tag', all: 'Search' };
  $('#hero').className = 'hero' + (home ? ' home' : '');
  $('#heroKicker').textContent = home ? todayShort() : (query ? `Results for “${query}”` : kickers[view.kind]);
  $('#heroPic').innerHTML = view.kind === 'folder' && db.folders[view.id] && !query ? catPic(db.folders[view.id], 'cpic hero') : ''; hydrateCovers($('#heroPic'));
  $('#listTitle').textContent = home ? greeting() : view.kind === 'folder' ? (db.folders[view.id] ? db.folders[view.id].name : 'Category') : view.kind === 'tag' ? '#' + view.id : titles[view.kind];
  $('#listCount').textContent = home ? '' : ns.length ? `${ns.length} note${ns.length > 1 ? 's' : ''}` : '';
  $('#stats').innerHTML = home ? statsHtml() : '';
  $('#capture').classList.toggle('hidden', view.kind === 'trash' || view.kind === 'archive');
  $$('#tabbar [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === view.kind));
  $('#emptyTrash').classList.toggle('hidden', !(view.kind === 'trash' && ns.length));
  $('#quickBar').classList.toggle('hidden', !home);
  renderCatBar(); renderUpNext(home);
  const list = $('#notesList');
  list.className = 'notes ' + cfg.view;
  $('#viewBtn').textContent = cfg.view === 'grid' ? '≣' : '▦';
  let html = '';
  const showGroups = !['pinned', 'trash', 'archive', 'reminders'].includes(view.kind) && !query;
  const pinned = showGroups ? ns.filter(n => n.pinned) : [];
  const rest = showGroups ? ns.filter(n => !n.pinned) : ns;
  let k = 0; const ch = n => cardHtml(n, k++);
  if (pinned.length) html += '<div class="group-label">📌 Pinned</div>' + pinned.map(ch).join('') + (rest.length ? '<div class="group-label">Recent</div>' : '');
  html += rest.map(ch).join('');
  list.innerHTML = html;
  const empty = $('#emptyState');
  empty.classList.toggle('hidden', ns.length > 0);
  if (!ns.length) empty.innerHTML = query ? `<div class="big">🔍</div>No notes match “${esc(query)}”.`
    : view.kind === 'trash' ? '<div class="big">🗑</div>Trash is empty. Deleted notes stay here for 30 days.'
    : view.kind === 'archive' ? '<div class="big">🗄</div>Nothing archived.'
    : view.kind === 'tasks' ? '<div class="big">✅</div>All to-dos done. Nice!'
    : view.kind === 'reminders' ? '<div class="big">⏰</div>No reminders. Open a note and tap ⏰ to set one.'
    : '<div class="big">📝</div>No notes here yet. Tap ＋ to write one.';
  hydrateCovers();
}
$('#notesList').addEventListener('click', e => {
  const tile = e.target.closest('.cat-tile');
  if (tile) { const v = tile.dataset.cat; if (v === '__new') categoryModal(null, f => setView('folder', f.id)); else setView('folder', v); $('#listPane').scrollTop = 0; return; }
  const cb = e.target.closest('input[type=checkbox]');
  const card = e.target.closest('.card'); if (!card) return;
  if (cb) { e.stopPropagation(); toggleTask(card.dataset.id, +cb.dataset.line); if (cb.checked) burst(e.clientX, e.clientY); return; }
  if (card.dataset.noclick) return;
  openNote(card.dataset.id);
});
$('#notesList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('card')) openNote(e.target.dataset.id); });
$('#notesList').addEventListener('contextmenu', e => {
  const tile = e.target.closest('.cat-tile[data-cat]'); if (tile && db.folders[tile.dataset.cat]) { e.preventDefault(); folderMenu(tile.dataset.cat, e.clientX, e.clientY); return; }
  const card = e.target.closest('.card'); if (!card) return;
  e.preventDefault(); noteMenu(card.dataset.id, e.clientX, e.clientY);
});
$('#emptyTrash').onclick = () => confirmModal('Empty trash?', 'These notes will be deleted forever on every device.', 'Delete forever', () => {
  for (const n of liveNotes()) if (n.trashed) purge(n);
  commit(); toast('Trash emptied');
});
let searchTimer;
$('#search').addEventListener('input', e => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { query = e.target.value.trim(); renderList(); }, 120); });
$('#search').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.target.value = ''; query = ''; renderList(); e.target.blur(); }
  if (e.key === 'Enter') { const first = $('.card'); if (first) openNote(first.dataset.id); }
});
$('#viewBtn').onclick = () => { cfg.view = cfg.view === 'grid' ? 'list' : 'grid'; saveCfg(); renderList(); };
$('#sortBtn').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  const opt = (k, l) => ({ label: (cfg.sort === k ? '✓ ' : ' ') + l, fn: () => { cfg.sort = k; saveCfg(); renderList(); } });
  openMenu(r.left, r.bottom + 4, [opt('updated', 'Last edited'), opt('created', 'Date created'), opt('title', 'Title A to Z')]);
};

function purge(n) { // keep a tombstone so other devices delete it too
  for (const m of n.media || []) { mDel(m.id); }
  db.notes[n.id] = { id: n.id, deleted: true, updatedAt: now() };
}

// ---------- Notes CRUD ----------
function newNote(opts = {}) {
  const t = now();
  const n = { id: uid(), title: opts.title || '', body: opts.body || '', kind: opts.kind || '', folder: opts.folder !== undefined ? opts.folder : view.kind === 'folder' ? view.id : null, pinned: false, archived: false, trashed: false, color: '', createdAt: t, updatedAt: t };
  if (view.kind === 'tag' && !opts.body) n.body = '\n\n#' + view.id;
  db.notes[n.id] = n;
  if (['archive', 'trash', 'pinned', 'tasks', 'reminders'].includes(view.kind) && !opts.keepView) view = { kind: 'all', id: null };
  commit(false);
  openNote(n.id, { focus: opts.focus ?? 'title', cursor: opts.cursor, mode: opts.mode || 'edit' });
  return n;
}
function touch(n) { n.updatedAt = now(); }
function commit(rerender = true) {
  persist(); renderSidebar(); renderList(); if (rerender && currentId) refreshEditorMeta();
  scheduleSync();
}
function toggleTask(id, line) {
  const n = db.notes[id]; if (!n || n.trashed) return;
  const lines = n.body.split('\n');
  lines[line] = lines[line].replace(/\[( |x|X)\]/, (_, c) => c === ' ' ? '[x]' : '[ ]');
  n.body = lines.join('\n'); touch(n); persist();
  if (id === currentId) { $('#bodyIn').value = n.body; if (modeNow === 'read') renderPreview(); }
  renderList(); renderSidebar(); scheduleSync();
}
function noteMenu(id, x, y) {
  const n = db.notes[id];
  if (n.trashed) {
    return openMenu(x, y, [
      { label: '↩️ Restore', fn: () => { n.trashed = false; touch(n); commit(); toast('Note restored'); } },
      { label: '🗑 Delete forever', cls: 'danger', fn: () => confirmModal('Delete forever?', 'This removes the note from every device.', 'Delete', () => { purge(n); if (currentId === id) closeEditor(); commit(); }) }
    ]);
  }
  openMenu(x, y, [
    { html: `<div class="colors">${COLORS.map(c => `<button class="swatch ${c ? 'c-' + c : ''} ${n.color === c ? 'cur' : ''}" data-color="${c}" title="${c || 'No colour'}" aria-label="${c || 'No colour'}"></button>`).join('')}</div>`, onclick: e => {
      const s = e.target.closest('.swatch'); if (!s) return false; n.color = s.dataset.color; touch(n); commit(); applyEditorColor(); return true; } },
    { sep: true },
    { label: n.pinned ? '📌 Unpin' : '📌 Pin to top', fn: () => { n.pinned = !n.pinned; touch(n); commit(); updatePinBtn(); } },
    { label: '✨ Smart sort', fn: () => smartSort(n, true) },
    { label: '🏷 Change category…', fn: () => catPicker(n, x, y) },
    { label: '📷 Add photo…', fn: () => { if (currentId !== n.id) openNote(n.id); pickPhotos(); } },
    { label: '🎤 Record voice note', fn: () => recordVoiceNote(n) },
    { label: n.remindAt ? '⏰ Change reminder…' : '⏰ Remind me…', fn: () => reminderModal(n) },
    ...(tasksOf(n).length ? [
      { label: '↺ Untick all items', fn: () => { n.body = n.body.replace(/^(\s*[-*+] )\[[xX]\]/gm, '$1[ ]'); touch(n); commit(); syncEditorBody(n); } },
      { label: '🧹 Remove ticked items', fn: () => { const old = n.body; n.body = n.body.split('\n').filter(l => !/^\s*[-*+] \[[xX]\] /.test(l)).join('\n'); touch(n); commit(); syncEditorBody(n); toast('Ticked items removed', () => { n.body = old; touch(n); commit(); syncEditorBody(n); }); } }] : []),
    { label: n.archived ? '📤 Unarchive' : '🗄 Archive', fn: () => { n.archived = !n.archived; touch(n); commit(); toast(n.archived ? 'Archived' : 'Moved back to notes', () => { n.archived = !n.archived; touch(n); commit(); }); if (n.archived && currentId === id && isMobile()) closeEditor(); } },
    { label: '📄 Duplicate', fn: () => { const c = { ...n, id: uid(), title: (n.title || displayTitle(n)) + ' (copy)', createdAt: now(), updatedAt: now(), pinned: false }; db.notes[c.id] = c; commit(); openNote(c.id); } },
    { label: '📤 Share…', fn: () => shareSheet(n) },
    { label: '⬇️ Download as .md', fn: () => download((displayTitle(n).replace(/[^\w\- ]+/g, '').trim() || 'note') + '.md', (n.title ? `# ${n.title}\n\n` : '') + n.body, 'text/markdown') },
    { sep: true },
    { label: '🗑 Move to trash', cls: 'danger', fn: () => trashNote(n) }
  ]);
}
function trashNote(n) {
  n.trashed = true; n.pinned = false; touch(n);
  if (currentId === n.id) closeEditor();
  commit();
  toast('Moved to trash', () => { n.trashed = false; touch(n); commit(); });
}
async function shareNote(n) {
  const text = (n.title ? n.title + '\n\n' : '') + n.body;
  if (navigator.share) { try { await navigator.share({ title: displayTitle(n), text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { toast('Could not copy'); }
}
function syncEditorBody(n) { if (n.id !== currentId) return; bodyIn.value = n.body; if (modeNow === 'read') renderPreview(); refreshEditorMeta(); }
function moveModal(n) {
  const fs = liveFolders();
  openModal('Move to folder', `<div class="nav">${[{ id: '', name: 'No folder (Unfiled)' }, ...fs].map(f => `<button data-f="${f.id}" class="${(n.folder || '') === f.id ? 'active' : ''}"><span class="n-ico">${f.id ? '📁' : '📥'}</span>${esc(f.name)}</button>`).join('')}
    <button data-new="1"><span class="n-ico">＋</span>New folder…</button></div>`, body => {
    body.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.new) { closeModal(); return promptModal('New folder', '', name => { if (!name.trim()) return; const f = { id: uid(), name: name.trim(), updatedAt: now() }; db.folders[f.id] = f; n.folder = f.id; touch(n); commit(); fillFolderSel(); }); }
      n.folder = b.dataset.f || null; touch(n); commit(); fillFolderSel(); closeModal(); toast('Moved');
    });
  });
}

// ---------- Editor ----------
const titleIn = $('#titleIn'), bodyIn = $('#bodyIn'), preview = $('#preview');
function openNote(id, opts = {}) {
  const n = db.notes[id]; if (!n || n.deleted) return;
  stopVoice();
  currentId = id;
  $('#noSel').classList.add('hidden'); $('#editor').classList.remove('hidden');
  titleIn.value = n.title; bodyIn.value = n.body;
  const ro = !!n.trashed;
  titleIn.readOnly = bodyIn.readOnly = ro;
  fillFolderSel(); updatePinBtn(); applyEditorColor(); refreshEditorMeta(); renderMedia(); $('#smartBar').classList.add('hidden');
  setMode(ro ? 'read' : (opts.mode || (n.body.trim() ? 'read' : 'edit')), false);
  $('#app').classList.add('editing');
  if (isMobile() && history.state?.ed !== 1) history.pushState({ ed: 1 }, '');
  $$('.card.sel').forEach(c => c.classList.remove('sel'));
  $(`.card[data-id="${id}"]`)?.classList.add('sel');
  $('#edScroll').scrollTop = 0;
  requestAnimationFrame(() => {
    autoGrow();
    if (opts.focus === 'title') titleIn.focus();
    else if (opts.focus === 'body') { bodyIn.focus(); const c = opts.cursor ?? bodyIn.value.length; bodyIn.setSelectionRange(c, c); }
  });
}
function closeEditor(fromPop) {
  stopVoice();
  const n = db.notes[currentId];
  if (n && !n.deleted && !n.title.trim() && !n.body.trim() && !(n.media || []).length) { delete db.notes[currentId]; persist(); renderSidebar(); renderList(); } // discard empty new note
  currentId = null;
  $('#app').classList.remove('editing');
  $('#editor').classList.add('hidden'); $('#noSel').classList.remove('hidden');
  $$('.card.sel').forEach(c => c.classList.remove('sel'));
  if (!fromPop && history.state?.ed === 1) history.back();
}
window.addEventListener('popstate', () => { if ($('#app').classList.contains('editing') && isMobile()) closeEditor(true); else if ($('#app').classList.contains('drawer')) $('#app').classList.remove('drawer'); });
$('#backBtn').onclick = () => closeEditor();

function refreshEditorMeta() {
  const n = db.notes[currentId]; if (!n || n.deleted) return;
  const words = (n.title + ' ' + n.body).trim().split(/\s+/).filter(Boolean).length;
  $('#edMeta').textContent = `${n.trashed ? 'In trash · ' : n.archived ? 'Archived · ' : ''}Edited ${fmtFull(n.updatedAt)} · ${words} word${words === 1 ? '' : 's'}`;
  $('#edTags').innerHTML = (n.remindAt ? `<button class="rem-pill ${n.remindAt <= now() ? 'late' : ''}">⏰ ${fmtRemind(n.remindAt)}${n.repeat ? ' · ' + n.repeat : ''}</button>` : '') + tagsOf(n).map(t => `<span>#${esc(t)}</span>`).join('');
}
function fillFolderSel() {
  const n = db.notes[currentId]; if (!n) return;
  const f = catOf(n); const b = $('#catBtn');
  b.className = 'cat-btn' + (f ? ' c-' + (f.color || 'grey') : '');
  b.innerHTML = f ? `${catPic(f, 'cpic sm')} ${esc(f.name)} <span class="caret">▾</span>` : `🏷 Category <span class="caret">▾</span>`;
  hydrateCovers(b);
  updateRemBtn();
}
$('#catBtn').onclick = e => { const n = db.notes[currentId]; if (!n || n.trashed) return; const r = e.currentTarget.getBoundingClientRect(); catPicker(n, r.left, r.bottom + 6); };
$('#remBtn').onclick = () => { const n = db.notes[currentId]; if (n && !n.trashed) reminderModal(n); };
$('#shareBtn').onclick = () => { const n = db.notes[currentId]; if (n) shareSheet(n); };
function updateRemBtn() { const n = db.notes[currentId]; $('#remBtn').classList.toggle('on', !!n?.remindAt); }
$('#edTags').addEventListener('click', e => { if (e.target.closest('.rem-pill')) reminderModal(db.notes[currentId]); });
function updatePinBtn() { const n = db.notes[currentId]; $('#pinBtn').classList.toggle('on', !!n?.pinned); }
$('#pinBtn').onclick = () => { const n = db.notes[currentId]; if (!n || n.trashed) return; n.pinned = !n.pinned; touch(n); commit(); updatePinBtn(); toast(n.pinned ? 'Pinned' : 'Unpinned'); };
$('#moreBtn').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); noteMenu(currentId, r.right - 220, r.bottom + 4); };
function applyEditorColor() {
  const n = db.notes[currentId]; const ed = $('#editorPane');
  ed.className = 'editor-pane' + (n?.color ? ' c-' + n.color : '');
  $('#toolbar').className = 'toolbar' + (n?.color ? ' c-' + n.color : '');
}
let saveTimer;
function onEdit() {
  const n = db.notes[currentId]; if (!n || n.trashed) return;
  n.title = titleIn.value; n.body = bodyIn.value; touch(n);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { persist(); renderList(); renderSidebar(); refreshEditorMeta(); scheduleSync(); }, 350);
}
titleIn.addEventListener('input', onEdit);
titleIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (modeNow === 'read' && $('#addItem')) { $('#addItem').focus(); return; } setMode('edit'); bodyIn.focus(); bodyIn.setSelectionRange(0, 0); } });
bodyIn.addEventListener('input', () => { autoGrow(); onEdit(); });
function autoGrow() { bodyIn.style.height = 'auto'; bodyIn.style.height = Math.max(bodyIn.scrollHeight, window.innerHeight * 0.5) + 'px'; }
window.addEventListener('resize', () => currentId && autoGrow());

// Smart list continuation on Enter, Tab indent
bodyIn.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    const { selectionStart: s, selectionEnd: en, value: v } = bodyIn;
    if (s !== en) return;
    const ls = v.lastIndexOf('\n', s - 1) + 1, line = v.slice(ls, s);
    const m = line.match(/^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> )/);
    if (!m) return;
    e.preventDefault();
    if (line.trim() === m[2].trim()) { setRange(ls, s, ''); return; } // empty item ends the list
    let next = m[1] + m[2];
    if (/\[[xX]\]/.test(m[2])) next = m[1] + m[2].replace(/\[[xX]\]/, '[ ]');
    if (m[3]) next = m[1] + (parseInt(m[3], 10) + 1) + m[4] + ' ';
    setRange(s, s, '\n' + next);
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const { selectionStart: s, value: v } = bodyIn; const ls = v.lastIndexOf('\n', s - 1) + 1;
    if (e.shiftKey) { if (v.slice(ls, ls + 2) === '  ') { bodyIn.setSelectionRange(ls, ls + 2); setRange(ls, ls + 2, ''); bodyIn.setSelectionRange(s - 2, s - 2); } }
    else { setRange(ls, ls, '  '); bodyIn.setSelectionRange(s + 2, s + 2); }
  }
});
function setRange(a, b, text) {
  bodyIn.focus(); bodyIn.setSelectionRange(a, b);
  if (!document.execCommand('insertText', false, text)) { bodyIn.setRangeText(text, a, b, 'end'); }
  bodyIn.dispatchEvent(new Event('input'));
}

// Toolbar
function wrap(pre, post = pre, ph = 'text') {
  const { selectionStart: s, selectionEnd: e, value: v } = bodyIn;
  const sel = v.slice(s, e) || ph;
  setRange(s, e, pre + sel + post);
  bodyIn.setSelectionRange(s + pre.length, s + pre.length + sel.length);
}
function prefixLines(p, toggleRe) {
  const { selectionStart: s, selectionEnd: e, value: v } = bodyIn;
  const ls = v.lastIndexOf('\n', s - 1) + 1; let le = v.indexOf('\n', e); if (le < 0) le = v.length;
  const block = v.slice(ls, le).split('\n');
  const all = block.every(l => toggleRe.test(l));
  const out = block.map((l, i) => all ? l.replace(toggleRe, '') : (typeof p === 'function' ? p(i) : p) + l.replace(/^(\s*)([-*+] \[[ xX]\] |[-*+] |\d+[.)] |> |#{1,3} )/, '$1')).join('\n');
  setRange(ls, le, out);
  const end = ls + out.length; bodyIn.setSelectionRange(end, end);
}
$('#toolbar').addEventListener('mousedown', e => e.preventDefault());
$('#toolbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const n = db.notes[currentId]; if (!n || n.trashed) return;
  if (modeNow === 'read') setMode('edit');
  const k = b.dataset.md;
  if (k === 'b') wrap('**');
  else if (k === 'i') wrap('*');
  else if (k === 's') wrap('~~');
  else if (k === 'code') { const sel = bodyIn.value.slice(bodyIn.selectionStart, bodyIn.selectionEnd); sel.includes('\n') ? wrap('```\n', '\n```', 'code') : wrap('`', '`', 'code'); }
  else if (k === 'h') prefixLines('## ', /^#{1,3} /);
  else if (k === 'ul') prefixLines('- ', /^- (?!\[)/);
  else if (k === 'ol') prefixLines(i => (i + 1) + '. ', /^\d+[.)] /);
  else if (k === 'task') prefixLines('- [ ] ', /^[-*+] \[[ xX]\] /);
  else if (k === 'quote') prefixLines('> ', /^> /);
  else if (k === 'link') { const { selectionStart: s, selectionEnd: en, value: v } = bodyIn; const sel = v.slice(s, en) || 'link'; setRange(s, en, `[${sel}](https://)`); const p = s + sel.length + 3; bodyIn.setSelectionRange(p, p + 8); }
  else if (k === 'hr') { const s = bodyIn.selectionStart; setRange(s, s, '\n---\n'); }
  else if (k === 'date') { const s = bodyIn.selectionStart; setRange(s, s, new Date().toLocaleString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })); }
});

// Read / edit mode
function setMode(m, remember = true) {
  if (remember) { cfg.mode = m; saveCfg(); }
  const read = m === 'read';
  bodyIn.classList.toggle('hidden', read); preview.classList.toggle('hidden', !read);
  $('#editor').classList.toggle('reading', read);
  $('#modeBtn').textContent = read ? '✏️' : '👁';
  $('#modeBtn').title = read ? 'Edit (Ctrl E)' : 'Read view (Ctrl E)';
  if (read) renderPreview(); else autoGrow();
  modeNow = m;
}
let modeNow = 'edit';
function renderPreview() {
  const n = db.notes[currentId]; if (!n) return;
  const isList = n.kind === 'list' || tasksOf(n).length > 0;
  let html = (n.body.trim() || !isList) ? renderMd(n.body, { fold: true }) : '';
  if (isList && !n.trashed) html += `<div class="add-item"><span class="add-plus">＋</span><input id="addItem" placeholder="Add a to-do…" enterkeyhint="done" autocomplete="off"><button class="add-mic" id="addMic" title="Speak items" aria-label="Speak items">🎙</button></div>`;
  preview.innerHTML = html;
  const d = $('.done-group', preview); if (d) d.addEventListener('toggle', () => { doneOpen = d.open; });
}
function addItem(text) {
  const n = db.notes[currentId]; if (!n) return;
  const lines = n.body ? n.body.split('\n') : []; const ts = tasksOf(n); const line = '- [ ] ' + text;
  if (ts.length) lines.splice(ts[ts.length - 1].line + 1, 0, line);
  else { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push(line); }
  n.body = lines.join('\n'); touch(n); bodyIn.value = n.body; persist();
  renderPreview(); renderList(); renderSidebar(); refreshEditorMeta(); scheduleSync();
  $('#addItem')?.focus();
}
preview.addEventListener('keydown', e => {
  if (e.target.id !== 'addItem' || e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault(); const v = e.target.value.trim(); if (v) addItem(v);
});
$('#modeBtn').onclick = () => { const n = db.notes[currentId]; if (n?.trashed) return; setMode(modeNow === 'read' ? 'edit' : 'read'); if (modeNow === 'edit') bodyIn.focus(); };
preview.addEventListener('click', e => {
  if (e.target.closest('#addMic')) { listVoice(); return; }
  if (e.target.closest('.add-item, summary')) return;
  const cb = e.target.closest('input[type=checkbox]');
  if (cb) { toggleTask(currentId, +cb.dataset.line); if (cb.checked) burst(e.clientX, e.clientY); return; }
  const tag = e.target.closest('.tag'); if (tag) { setView('tag', tag.dataset.tag); if (isMobile()) closeEditor(); return; }
  if (e.target.closest('a')) return;
  if (getSelection().toString()) return;
  if (db.notes[currentId]?.trashed) return;
  setMode('edit'); bodyIn.focus();
});

// ---------- Reminders ----------
function fmtRemind(t) {
  const d = new Date(t), today = new Date();
  const tm = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - day0) / 864e5);
  if (diff === 0) return 'Today ' + tm; if (diff === 1) return 'Tomorrow ' + tm; if (diff === -1) return 'Yesterday ' + tm;
  if (diff > 1 && diff < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' }) + ' ' + tm;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + tm;
}
function quickPicks() {
  const n = new Date(), h = n.getHours();
  const at = (off, hh) => new Date(n.getFullYear(), n.getMonth(), n.getDate() + off, hh, 0).getTime();
  const out = [['⏱', 'In 1 hour', now() + 36e5]];
  if (h < 17) out.push(['🌆', 'This evening', at(0, 18)]); else if (h < 20) out.push(['🌙', 'Tonight', at(0, 21)]);
  out.push(['☀️', 'Tomorrow', at(1, 9)], ['🌇', 'Tomorrow eve', at(1, 18)]);
  const toSat = (6 - n.getDay() + 7) % 7 || 7; out.push(['🏖', 'Weekend', at(toSat, 10)]);
  const toMon = (1 - n.getDay() + 7) % 7 || 7; out.push(['📅', 'Next week', at(toMon, 9)]);
  return out;
}
const toLocalInput = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
function reminderModal(n) {
  if (!n) return;
  const cur = n.remindAt || null; let repeat = n.repeat || '';
  openModal('⏰ Remind me', `
    ${cur ? `<div class="note-box">Set for <b>${fmtRemind(cur)}</b>${n.repeat ? ' · repeats ' + n.repeat : ''}</div>` : `<p class="muted small" style="margin-top:0">${esc(displayTitle(n))}</p>`}
    <div class="picks" id="rPicks">${quickPicks().map(([i, l, t]) => `<button data-t="${t}"><span class="p-ico">${i}</span><b>${l}</b><small>${fmtRemind(t).replace(/^(Today|Tomorrow) /, '')}</small></button>`).join('')}</div>
    <label class="lbl">Repeat</label>
    <div class="seg" id="rRep">${[['', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([v, l]) => `<button data-r="${v}" class="${repeat === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="field"><label for="rWhen">Or pick a date and time</label><input type="datetime-local" id="rWhen" value="${toLocalInput(cur || now() + 36e5)}"></div>
    <div class="row end">${cur ? '<button class="btn-secondary" id="rDel">Remove</button>' : ''}<button class="btn-primary" id="rSave">Set reminder</button></div>
    <p class="muted small">The app alerts you on this device, and syncs the reminder to your other devices. For an alert even when the app is closed, also add it to Google Calendar.</p>`, b => {
    const setRem = t => {
      if (t < now() - 6e4) { toast('That time has already passed'); return; }
      n.remindAt = t; n.repeat = repeat; n.remindFiredAt = null; touch(n); commit(); fillFolderSel(); refreshEditorMeta(); closeModal(); askNotify();
      toast('⏰ ' + fmtRemind(t), null, ['Add to Calendar', () => window.open(gcalUrl(n), '_blank', 'noopener')]);
    };
    $('#rPicks', b).onclick = e => { const x = e.target.closest('button'); if (x) setRem(+x.dataset.t); };
    $('#rRep', b).onclick = e => { const x = e.target.closest('button'); if (!x) return; repeat = x.dataset.r; $$('#rRep button', b).forEach(y => y.classList.toggle('on', y === x)); };
    $('#rSave', b).onclick = () => { const t = new Date($('#rWhen', b).value).getTime(); if (!t) { toast('Pick a date and time'); return; } setRem(t); };
    const del = $('#rDel', b); if (del) del.onclick = () => { n.remindAt = null; n.repeat = ''; touch(n); commit(); fillFolderSel(); refreshEditorMeta(); closeModal(); toast('Reminder removed'); };
  });
}
function gcalUrl(n) {
  const f = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const p = new URLSearchParams({ action: 'TEMPLATE', text: displayTitle(n), dates: f(n.remindAt) + '/' + f(n.remindAt + 30 * 6e4), details: 'Reminder from Mehitha Notes' });
  if (n.repeat) p.set('recur', 'RRULE:FREQ=' + n.repeat.toUpperCase());
  return 'https://calendar.google.com/calendar/render?' + p;
}
function askNotify() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }
function nextRepeat(t, r) { const d = new Date(t); do { if (r === 'daily') d.setDate(d.getDate() + 1); else if (r === 'weekly') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1); } while (d.getTime() <= now()); return d.getTime(); }
async function fireReminder(n) {
  const title = '⏰ ' + displayTitle(n), body = plainSnippet(n).slice(0, 140) || 'Reminder';
  if ('Notification' in window && Notification.permission === 'granted') {
    try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.showNotification(title, { body, tag: n.id, icon: 'icon-192.png', badge: 'icon-192.png', data: { id: n.id }, requireInteraction: true, vibrate: [200, 100, 200] }); else new Notification(title, { body, tag: n.id }); } catch {}
  }
  if (document.visibilityState === 'visible') toast(title, null, ['Open', () => openNote(n.id)]);
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
}
function checkReminders() {
  let changed = false;
  for (const n of liveNotes()) {
    if (!n.remindAt || n.trashed) continue;
    if (n.remindAt <= now() && n.remindFiredAt !== n.remindAt) {
      n.remindFiredAt = n.remindAt; fireReminder(n);
      if (n.repeat) n.remindAt = nextRepeat(n.remindAt, n.repeat);
      touch(n); changed = true;
    }
  }
  if (changed) commit();
  const late = liveNotes().filter(n => n.remindAt && n.remindAt <= now() && !n.trashed).length;
  try { late ? navigator.setAppBadge?.(late) : navigator.clearAppBadge?.(); } catch {}
}
function doneReminder(n) { if (n.repeat) n.remindAt = nextRepeat(now(), n.repeat); else { n.remindAt = null; n.repeat = ''; } touch(n); commit(); fillFolderSel(); toast('Done 🎉'); }
function renderUpNext(home) {
  const box = $('#upNext');
  const soon = home ? liveNotes().filter(n => n.remindAt && !n.trashed && !n.archived && n.remindAt <= now() + 864e5).sort((a, b) => a.remindAt - b.remindAt).slice(0, 4) : [];
  box.classList.toggle('hidden', !soon.length); if (!soon.length) return;
  box.innerHTML = `<div class="up-head"><span>⏰ Up next</span><button class="link-btn" data-all>See all</button></div>` + soon.map(n =>
    `<div class="up-row ${n.remindAt <= now() ? 'late' : ''}" data-id="${n.id}"><span class="up-time">${n.remindAt <= now() ? 'Due · ' : ''}${fmtRemind(n.remindAt)}</span><span class="up-title">${esc(displayTitle(n))}</span><button class="up-done" data-done title="Mark done" aria-label="Mark done">✓</button></div>`).join('');
}
$('#upNext').addEventListener('click', e => {
  if (e.target.closest('[data-all]')) return setView('reminders');
  const row = e.target.closest('.up-row'); if (!row) return;
  const n = db.notes[row.dataset.id];
  if (e.target.closest('[data-done]')) { burst(e.clientX, e.clientY); doneReminder(n); return; }
  openNote(n.id);
});
setInterval(checkReminders, 15000);
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.open && db.notes[e.data.open]) openNote(e.data.open); });

// ---------- Sharing ----------
function shareText(n) {
  const body = n.body.replace(/^(\s*)[-*+] \[[xX]\] /gm, '$1☑ ').replace(/^(\s*)[-*+] \[ \] /gm, '$1☐ ').replace(/^#{1,6}\s+/gm, '').replace(/\*\*([^*]+)\*\*/g, '*$1*').trim();
  return (n.title.trim() ? n.title.trim() + '\n\n' : '') + body;
}
async function packNote(n) {
  const json = JSON.stringify({ t: n.title, b: n.body, c: n.color || '' });
  let bytes;
  if (window.CompressionStream) bytes = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  else bytes = new TextEncoder().encode(json);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return (window.CompressionStream ? 'z' : 'j') + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpackNote(s) {
  const kind = s[0]; const u = Uint8Array.from(atob(s.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const text = kind === 'z' ? await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(u);
  return JSON.parse(text);
}
function shareSheet(n) {
  const hasPhotos = (n.media || []).some(m => m.type === 'image');
  const opts = [['wa', '💬', 'WhatsApp'], ['img', '🖼', 'As a picture'], ['link', '🔗', 'Share a link'], ['copy', '📋', 'Copy text'], ['mail', '✉️', 'Email'], ['more', '📤', hasPhotos ? 'With photos' : 'More apps']];
  openModal('Share note', `<p class="muted small" style="margin-top:0">${esc(displayTitle(n))}</p><div class="share-grid">${opts.map(([k, i, l]) => `<button data-s="${k}"><span>${i}</span>${l}</button>`).join('')}</div>
    <p class="muted small">A link opens a read-only copy of this note that the other person can save to their own Mehitha Notes. Your other notes stay private.</p>`, b => {
    $('.share-grid', b).onclick = async e => {
      const k = e.target.closest('button')?.dataset.s; if (!k) return;
      const text = shareText(n);
      if (k === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
      else if (k === 'mail') location.href = 'mailto:?subject=' + encodeURIComponent(displayTitle(n)) + '&body=' + encodeURIComponent(text);
      else if (k === 'copy') { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy'); } }
      else if (k === 'more') {
        const files = [];
        for (const m of (n.media || []).filter(m => m.type === 'image')) { const bl = await mGet(m.id); if (bl) files.push(new File([bl], m.id + '.jpg', { type: 'image/jpeg' })); }
        if (navigator.share) { try { if (files.length && navigator.canShare?.({ files })) await navigator.share({ title: displayTitle(n), text, files }); else await navigator.share({ title: displayTitle(n), text }); } catch {} }
        else { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch {} }
      }
      else if (k === 'link') {
        const url = location.origin + location.pathname + '#s=' + await packNote(n);
        if (url.length > 8000) { toast('This note is too long for a link. Share it as text or a picture.'); return; }
        if (navigator.share) { try { await navigator.share({ title: displayTitle(n), text: '📝 ' + displayTitle(n), url }); closeModal(); return; } catch (err) { if (err.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); closeModal(); toast('Link copied. Paste it in any chat.'); } catch { toast('Could not copy'); }
      }
      else if (k === 'img') shareImage(n);
      if (k !== 'link' && k !== 'img') closeModal();
    };
  });
}
async function shareImage(n) {
  try { await document.fonts.ready; } catch {}
  const W = 1080, P = 90, inner = W - P * 2 - 80;
  const cs = getComputedStyle(document.documentElement); const a1 = cs.getPropertyValue('--a1').trim() || '#ea6a2a', a2 = cs.getPropertyValue('--a2').trim() || '#f7a440';
  const tint = { red: '#ffe3df', orange: '#ffe8d0', yellow: '#fff3c4', green: '#dff3d8', teal: '#d3f1ec', blue: '#dbe8ff', purple: '#ebe0ff', pink: '#ffe0ef', grey: '#ecebe7' }[n.color] || '#ffffff';
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const wrap = (txt, font, max) => { x.font = font; const out = []; for (const para of txt.split('\n')) { let line = ''; for (const w of para.split(/(\s+)/)) { const t = line + w; if (x.measureText(t).width > max && line.trim()) { out.push(line.trimEnd()); line = w.trimStart(); } else line = t; } out.push(line); } return out; };
  const titleFont = '700 64px Fraunces, Georgia, serif', bodyFont = '500 38px Jakarta, system-ui, sans-serif';
  const titleLines = wrap(displayTitle(n), titleFont, inner);
  const rows = []; let lines = n.body.replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__|~~|`/g, '').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!n.title.trim()) { const i = lines.findIndex(l => l.trim()); if (i >= 0) lines.splice(i, 1); }
  for (const l of lines.slice(0, 60)) { const m = l.match(/^\s*[-*+] \[( |x|X)\] (.*)$/); if (m) wrap(m[2], bodyFont, inner - 70).forEach((t, j) => rows.push({ t, box: j === 0 ? (m[1] === ' ' ? 'o' : 'x') : '', indent: 70 })); else wrap(l.replace(/^\s*[-*+] /, '• '), bodyFont, inner).forEach(t => rows.push({ t, indent: 0 })); }
  const H = Math.min(4000, P * 2 + 80 + titleLines.length * 78 + 30 + rows.length * 58 + 120);
  c.width = W; c.height = H;
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, a1); g.addColorStop(1, a2); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
  x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 40; x.shadowOffsetY = 16; x.fillStyle = tint; rr(P, P, W - P * 2, H - P * 2 - 60, 48); x.fill(); x.shadowColor = 'transparent';
  let y = P + 40 + 64; x.fillStyle = '#1d1a16'; x.font = titleFont; titleLines.forEach(t => { x.fillText(t, P + 40, y); y += 78; }); y += 20;
  x.font = bodyFont;
  for (const r of rows) {
    if (r.box) { x.lineWidth = 4; x.strokeStyle = r.box === 'x' ? a1 : '#b9b0a2'; rr(P + 40, y - 34, 40, 40, 10); if (r.box === 'x') { x.fillStyle = a1; x.fill(); x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(P + 50, y - 14); x.lineTo(P + 58, y - 5); x.lineTo(P + 72, y - 25); x.stroke(); } else x.stroke(); }
    x.fillStyle = r.box === 'x' ? '#8b8478' : '#2a2620'; x.fillText(r.t, P + 40 + r.indent, y);
    if (r.box === 'x') { const w = x.measureText(r.t).width; x.fillRect(P + 40 + r.indent, y - 13, w, 3); }
    y += 58;
  }
  x.fillStyle = 'rgba(255,255,255,.95)'; x.font = '700 30px Jakarta, system-ui, sans-serif'; x.fillText('📝 Mehitha Notes', P, H - P + 10);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], (displayTitle(n).replace(/[^\w\- ]+/g, '').trim() || 'note') + '.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: displayTitle(n) }); closeModal(); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('Picture saved'); closeModal();
}
async function openSharedFromHash() {
  const m = location.hash.match(/#s=([\w-]+)/); if (!m) return;
  history.replaceState(null, '', location.pathname);
  let d; try { d = await unpackNote(m[1]); } catch { toast('That shared note link is broken'); return; }
  openModal('📝 Shared with you', `<div class="shared-note ${d.c ? 'c-' + d.c : ''}"><h2>${esc(d.t || 'Untitled')}</h2><div class="preview">${renderMd(d.b || '')}</div></div>
    <div class="row end"><button class="btn-secondary" id="shClose">Close</button><button class="btn-primary" id="shSave">Save to my notes</button></div>`, b => {
    $$('input[type=checkbox]', b).forEach(i => i.disabled = true);
    $('#shClose', b).onclick = closeModal;
    $('#shSave', b).onclick = () => { closeModal(); newNote({ title: d.t || '', body: d.b || '', mode: 'read', focus: null }); const n = db.notes[currentId]; if (n) { n.color = d.c || ''; persist(); applyEditorColor(); renderList(); } toast('Saved to your notes'); };
  });
}

// ---------- Swipe a card (phone): left = archive, right = pin ----------
(() => {
  let sx = 0, sy = 0, card = null, dx = 0, horiz = null;
  const list = $('#notesList');
  list.addEventListener('touchstart', e => { const c = e.target.closest('.card'); if (!c || e.target.closest('input')) return; card = c; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; horiz = null; }, { passive: true });
  list.addEventListener('touchmove', e => {
    if (!card) return; const t = e.touches[0]; dx = t.clientX - sx; const dy = t.clientY - sy;
    if (horiz === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) horiz = Math.abs(dx) > Math.abs(dy) * 1.4;
    if (!horiz) return;
    card.style.transition = 'none'; card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`; card.style.opacity = String(Math.max(.35, 1 - Math.abs(dx) / 300));
    card.dataset.swipe = dx < -60 ? 'archive' : dx > 60 ? 'pin' : '';
  }, { passive: true });
  list.addEventListener('touchend', () => {
    if (!card) return; const c = card; card = null;
    c.style.transition = ''; c.style.transform = ''; c.style.opacity = '';
    if (!horiz || Math.abs(dx) < 90) return;
    const n = db.notes[c.dataset.id]; if (!n || n.trashed) return;
    c.dataset.noclick = '1'; setTimeout(() => delete c.dataset.noclick, 400);
    if (dx < 0) { n.archived = !n.archived; touch(n); commit(); toast(n.archived ? 'Archived' : 'Unarchived', () => { n.archived = !n.archived; touch(n); commit(); }); }
    else { n.pinned = !n.pinned; touch(n); commit(); toast(n.pinned ? '📌 Pinned' : 'Unpinned'); }
  });
})();

// little celebration when a to-do is ticked
function burst(x, y) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 10; i++) {
    const p = document.createElement('i'); p.className = 'spark';
    const a = (Math.PI * 2 * i) / 10, d = 26 + Math.random() * 18;
    p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--h:${i * 36}`;
    document.body.appendChild(p); setTimeout(() => p.remove(), 650);
  }
}

// ---------- Voice typing ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, voiceOn = false;
const isAndroid = /Android/i.test(navigator.userAgent);
function speechFix(t) {
  return t.replace(/\s*\b(new paragraph)\b\s*/gi, '\n\n').replace(/\s*\b(new line|next line)\b\s*/gi, '\n')
    .replace(/\s*\bfull stop\b/gi, '.').replace(/\s*\bcomma\b/gi, ',').replace(/\s*\bquestion mark\b/gi, '?').replace(/\s*\bexclamation mark\b/gi, '!')
    .replace(/\s*\b(new item|next item)\b\s*/gi, '\n- [ ] ');
}
function startVoice() {
  if (!SR) { toast('Voice typing needs Chrome or Edge.'); return; }
  const n = db.notes[currentId]; if (!n || n.trashed) return;
  if (modeNow === 'read') setMode('edit');
  voiceOn = true; $('#micBtn').classList.add('on'); $('#voiceBar').classList.remove('hidden'); $('#voiceText').textContent = 'Listening… speak now';
  bodyIn.focus();
  const run = () => {
    rec = new SR(); rec.lang = cfg.lang || 'en-IN'; rec.interimResults = true; rec.continuous = !isAndroid; rec.maxAlternatives = 1;
    rec.onresult = ev => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) insertSpoken(r[0].transcript); else interim += r[0].transcript;
      }
      $('#voiceText').textContent = interim || 'Listening…';
    };
    rec.onerror = ev => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { toast('Microphone permission is blocked. Allow it in the browser settings.'); stopVoice(); }
      else if (ev.error === 'network') { toast('Voice typing needs internet.'); stopVoice(); }
    };
    rec.onend = () => { if (voiceOn) { try { run(); } catch { stopVoice(); } } };
    try { rec.start(); } catch { /* already started */ }
  };
  run();
}
function insertSpoken(text) {
  text = speechFix(text.trim()); if (!text) return;
  const { selectionStart: s, value: v } = bodyIn;
  const before = v.slice(0, s);
  const needSpace = before && !/[\s\n]$/.test(before) && !/^[.,?!\n]/.test(text);
  const atSentenceStart = !before.trim() || /[.?!\n]\s*$/.test(before);
  if (atSentenceStart && /^[a-z]/.test(text)) text = text[0].toUpperCase() + text.slice(1);
  setRange(s, s, (needSpace ? ' ' : '') + text);
}
function listVoice() {
  if (!SR) { toast('Voice typing needs Chrome or Edge.'); return; }
  if (voiceOn) { stopVoice(); return; }
  voiceOn = true; $('#voiceBar').classList.remove('hidden'); $('#voiceText').textContent = 'Say each item, pause between them…';
  const run = () => {
    rec = new SR(); rec.lang = cfg.lang || 'en-IN'; rec.interimResults = true; rec.continuous = !isAndroid;
    rec.onresult = ev => { let interim = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) { r[0].transcript.split(/\s*(?:\bnext item\b|\bnext\b|,)\s*/i).map(x => x.trim()).filter(Boolean).forEach(x => addItem(x[0].toUpperCase() + x.slice(1))); } else interim += r[0].transcript; } $('#voiceText').textContent = interim || 'Listening…'; };
    rec.onerror = ev => { if (/not-allowed|network/.test(ev.error)) { toast('Voice typing is not available right now'); stopVoice(); } };
    rec.onend = () => { if (voiceOn) { try { run(); } catch { stopVoice(); } } };
    try { rec.start(); } catch {}
  };
  run();
}
function stopVoice() {
  if (!voiceOn && !rec) return;
  voiceOn = false; try { rec && rec.stop(); } catch {} rec = null;
  $('#micBtn').classList.remove('on'); $('#voiceBar').classList.add('hidden');
}
$('#micBtn').onclick = () => voiceOn ? stopVoice() : startVoice();
$('#voiceStop').onclick = stopVoice;

// ---------- Quick actions ----------
function todayNote() {
  const title = todayTitle();
  const ex = liveNotes().find(n => !n.trashed && n.title === title);
  if (ex) { if (ex.archived) { ex.archived = false; touch(ex); commit(); } openNote(ex.id, { focus: 'body', mode: 'edit' }); return; }
  const body = '## Plan\n- [ ] \n\n## Notes\n\n\n#daily';
  newNote({ title, body, focus: 'body', cursor: body.indexOf('- [ ] ') + 6 });
}
$('#qTodayBtn').onclick = todayNote;
$('#qListBtn').onclick = () => { newNote({ kind: 'list', mode: 'read', focus: 'title' }); };
$('#qRemBtn').onclick = () => { const n = newNote({ focus: 'title' }); setTimeout(() => reminderModal(n), 120); };
const voiceNote = () => recordVoiceNote(null);
$('#qVoiceBtn').onclick = voiceNote;
$('#capMic').onclick = voiceNote;
$('#qIdeaBtn').onclick = () => newNote({ folder: db.folders['cat-ideas'] && !db.folders['cat-ideas'].deleted ? 'cat-ideas' : undefined, title: '💡 ', body: '**The idea in one line:** \n\n## Why it could work\n- \n\n## Risks\n- \n\n## Next steps\n- [ ] \n\n#idea', focus: 'title' });
$('#qMeetBtn').onclick = () => newNote({ title: 'Meeting · ' + new Date().toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short' }), body: '**With:** \n\n## Notes\n- \n\n## Decisions\n- \n\n## Action items\n- [ ] \n\n#meeting', focus: 'body', cursor: 10 });
$('#capIn').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const v = e.target.value.trim(); if (!v) return;
  e.preventDefault();
  const t = now();
  const isTask = /^(\[\]|\[ \]|todo:?|- \[ \])\s*/i.test(v);
  const n = { id: uid(), title: '', body: isTask ? '- [ ] ' + v.replace(/^(\[\]|\[ \]|todo:?|- \[ \])\s*/i, '') : v, folder: view.kind === 'folder' ? view.id : null, pinned: false, archived: false, trashed: false, color: '', createdAt: t, updatedAt: t };
  db.notes[n.id] = n; e.target.value = ''; commit();
  const c = $(`.card[data-id="${n.id}"]`); c && c.classList.add('pop');
  if (!(cfg.autoSort !== false && smartSort(n, false, v))) toast('Saved ✓', null, ['Open', () => openNote(n.id, { focus: 'body' })]);
});
$('#tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  const t = b.dataset.tab;
  if (t === 'drawer') { $('#menuBtn').click(); return; }
  if (t === 'settings') { openSettings(); return; }
  if (currentId) closeEditor();
  setView(t); $('#listPane').scrollTop = 0;
});
$('#fab').onclick = () => newNote();
$('#sbNew').onclick = () => newNote();
$('#menuBtn').onclick = () => { $('#app').classList.add('drawer'); history.pushState({ dr: 1 }, ''); };
$('#scrim').onclick = () => { $('#app').classList.remove('drawer'); if (history.state?.dr) history.back(); };
$('#themeBtn').onclick = () => { cfg.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; saveCfg(); applyTheme(); };
$('#settingsBtn').onclick = () => openSettings();
$('#syncPill').onclick = () => syncCfg ? syncNow(true) : openSettings('sync');

// Keyboard shortcuts
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (isMobile() && currentId) closeEditor(); $('#search').focus(); $('#search').select(); }
  else if (e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newNote(); }
  else if (mod && e.key.toLowerCase() === 'e' && currentId) { e.preventDefault(); $('#modeBtn').click(); }
  else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); persist(); syncNow(false); toast('Saved'); }
  else if (mod && e.key.toLowerCase() === 'b' && document.activeElement === bodyIn) { e.preventDefault(); wrap('**'); }
  else if (mod && e.key.toLowerCase() === 'i' && document.activeElement === bodyIn) { e.preventDefault(); wrap('*'); }
  else if (e.key === 'Escape') {
    if (!$('#modal').classList.contains('hidden')) closeModal();
    else if (!$('#menu').classList.contains('hidden')) closeMenu();
    else if (voiceOn) stopVoice();
    else if (currentId && isMobile()) closeEditor();
    else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
});

// ---------- Menu / modal / toast ----------
function openMenu(x, y, items) {
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => it.sep ? '<div class="sep"></div>' : it.html ? `<div data-i="${i}">${it.html}</div>` : `<button data-i="${i}" class="${it.cls || ''}">${it.label}</button>`).join('');
  m.classList.remove('hidden');
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  m.onclick = e => {
    const el = e.target.closest('[data-i]'); if (!el) return;
    const it = items[+el.dataset.i];
    if (it.onclick) { if (it.onclick(e)) closeMenu(); return; }
    closeMenu(); it.fn && it.fn();
  };
  setTimeout(() => document.addEventListener('pointerdown', outside), 0);
}
function outside(e) { if (!e.target.closest('#menu')) closeMenu(); }
function closeMenu() { $('#menu').classList.add('hidden'); document.removeEventListener('pointerdown', outside); }
function openModal(title, html, setup) {
  $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html;
  $('#modal').classList.remove('hidden'); setup && setup($('#modalBody'));
}
let modalOnClose = null;
function closeModal() { const f = modalOnClose; modalOnClose = null; $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; if (f) f(); }
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
function promptModal(title, val, cb) {
  openModal(title, `<div class="field"><input id="pIn" value="${esc(val)}" maxlength="60" enterkeyhint="done"></div><div class="row" style="justify-content:flex-end"><button class="btn-secondary" id="pCancel">Cancel</button><button class="btn-primary" id="pOk">Save</button></div>`, b => {
    const i = $('#pIn', b); i.focus(); i.select();
    const ok = () => { const v = i.value; closeModal(); cb(v); };
    $('#pOk', b).onclick = ok; $('#pCancel', b).onclick = closeModal;
    i.onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
}
function confirmModal(title, text, btn, cb) {
  openModal(title, `<p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn-secondary" id="cNo">Cancel</button><button class="btn-danger" id="cYes">${esc(btn)}</button></div>`, b => {
    $('#cNo', b).onclick = closeModal; $('#cYes', b).onclick = () => { closeModal(); cb(); };
  });
}
let toastTimer;
function toast(text, undo, action) {
  $('#toastText').textContent = text;
  const fn = undo || action?.[1];
  const b = $('#toastBtn'); b.classList.toggle('hidden', !fn); b.textContent = action ? action[0] : 'Undo';
  b.onclick = () => { fn && fn(); $('#toast').classList.add('hidden'); };
  $('#toast').classList.remove('show'); void $('#toast').offsetWidth; $('#toast').classList.add('show');
  $('#toast').classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.add('hidden'), fn ? 5000 : 2200);
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Sync (GitHub private repo) ----------
const API = 'https://api.github.com';
let syncing = false, syncAgain = false, syncTimer, lastErr = '';
function setSyncUi(state, text) {
  const p = $('#syncPill'); p.className = 'sync-pill ' + state; $('#syncText').textContent = text;
}
function syncLabel() {
  if (!syncCfg) return setSyncUi('', 'Sync off · tap to set up');
  if (lastErr) return setSyncUi('err', lastErr);
  setSyncUi('ok', syncCfg.lastSync ? 'Synced ' + fmtWhen(syncCfg.lastSync) : 'Sync on');
}
function scheduleSync(delay = 2500) { if (!syncCfg) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), delay); }
async function gh(path, opts = {}, token = syncCfg?.token) {
  const r = await fetch(API + path, { ...opts, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  return r;
}
const b64enc = str => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const b64dec = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
async function readRemote() {
  const p = `/repos/${syncCfg.repo}/contents/${syncCfg.path || 'notes.json'}`;
  const r = await gh(p + '?t=' + now());
  if (r.status === 404) return { sha: null, data: null };
  if (!r.ok) throw httpErr(r);
  const j = await r.json();
  let text;
  if (j.content && j.encoding === 'base64') text = b64dec(j.content);
  else { const b = await gh(`/repos/${syncCfg.repo}/git/blobs/${j.sha}`); if (!b.ok) throw httpErr(b); text = b64dec((await b.json()).content); }
  return { sha: j.sha, data: JSON.parse(text) };
}
function httpErr(r) { const e = new Error('HTTP ' + r.status); e.status = r.status; return e; }
function mergeInto(remote) {
  let changed = false;
  if (!remote) return false;
  for (const rn of remote.notes || []) {
    const ln = db.notes[rn.id];
    if (!ln || rn.updatedAt > ln.updatedAt) { db.notes[rn.id] = rn; changed = true; }
  }
  for (const rf of remote.folders || []) {
    const lf = db.folders[rf.id];
    if (!lf || rf.updatedAt > lf.updatedAt) { db.folders[rf.id] = rf; changed = true; }
  }
  return changed;
}
function sameAsRemote(remote) {
  if (!remote) return false;
  const rm = new Map((remote.notes || []).map(n => [n.id, n.updatedAt]));
  const rf = new Map((remote.folders || []).map(f => [f.id, f.updatedAt]));
  const ns = Object.values(db.notes), fs = Object.values(db.folders);
  return ns.length === rm.size && fs.length === rf.size && ns.every(n => rm.get(n.id) === n.updatedAt) && fs.every(f => rf.get(f.id) === f.updatedAt);
}
async function syncNow(manual) {
  if (!syncCfg) return;
  if (!navigator.onLine) { lastErr = ''; setSyncUi('', 'Offline · will sync later'); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true; setSyncUi('busy', 'Syncing…');
  // flush any pending edit first
  if (currentId && db.notes[currentId] && !db.notes[currentId].trashed && !db.notes[currentId].deleted) { clearTimeout(saveTimer); persist(); }
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { sha, data } = await readRemote();
      const editingBefore = currentId ? db.notes[currentId]?.updatedAt : null;
      const changed = mergeInto(data);
      if (changed) { persist(); afterRemoteChange(editingBefore); }
      if (sameAsRemote(data)) break;
      // purge old tombstones (90 days) and trash older than 30 days
      cleanup();
      const payload = { app: 'mehitha-notes', version: 1, savedAt: now(), notes: Object.values(db.notes), folders: Object.values(db.folders) };
      const r = await gh(`/repos/${syncCfg.repo}/contents/${syncCfg.path || 'notes.json'}`, { method: 'PUT', body: JSON.stringify({ message: `Sync from ${syncCfg.device || 'device'}`, content: b64enc(JSON.stringify(payload)), ...(sha ? { sha } : {}) }) });
      if (r.ok) break;
      if (r.status === 409 || r.status === 422) continue; // someone else wrote; re-read and merge
      throw httpErr(r);
    }
    lastErr = ''; syncCfg.lastSync = now(); save(SYNC, syncCfg);
    uploadMedia().catch(() => {});
    if (manual) toast('All synced');
  } catch (e) {
    lastErr = e.status === 401 ? 'Sync key expired · tap' : e.status === 403 || e.status === 404 ? 'No access to notes repo' : 'Sync failed · will retry';
    if (manual) toast(lastErr);
    if (!e.status || e.status >= 500) scheduleSync(30000);
  } finally {
    syncing = false; syncLabel();
    if (syncAgain) { syncAgain = false; scheduleSync(500); }
  }
}
function cleanup() {
  const t = now();
  for (const n of Object.values(db.notes)) {
    if (n.deleted && t - n.updatedAt > 90 * 864e5) delete db.notes[n.id];
    else if (!n.deleted && n.trashed && t - n.updatedAt > 30 * 864e5) purge(n);
  }
}
function afterRemoteChange(editingBefore) {
  renderSidebar(); renderList();
  if (!currentId) return;
  const n = db.notes[currentId];
  if (!n || n.deleted) { closeEditor(); toast('This note was deleted on another device'); return; }
  if (n.updatedAt !== editingBefore) {
    const focused = document.activeElement === bodyIn || document.activeElement === titleIn;
    const pos = bodyIn.selectionStart;
    titleIn.value = n.title; bodyIn.value = n.body;
    if (focused) bodyIn.setSelectionRange(Math.min(pos, n.body.length), Math.min(pos, n.body.length));
    fillFolderSel(); updatePinBtn(); applyEditorColor(); refreshEditorMeta(); renderMedia(); autoGrow();
    if (modeNow === 'read') renderPreview();
  }
}
window.addEventListener('online', () => scheduleSync(500));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { scheduleSync(300); checkReminders(); renderList(); } else if (syncCfg) { persist(); syncNow(false); } });
setInterval(() => { if (document.visibilityState === 'visible') syncNow(false); }, 45000);
setInterval(() => { if (syncCfg && !syncing) syncLabel(); }, 30000);

// Linking a device via URL fragment (#link=...)
function deviceLink() {
  const payload = btoa(JSON.stringify({ r: syncCfg.repo, t: syncCfg.token, p: syncCfg.path || 'notes.json' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#link=' + payload;
}
function readLinkFromHash() {
  const m = location.hash.match(/#link=([\w-]+)/); if (!m) return;
  history.replaceState(null, '', location.pathname);
  try {
    const j = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!j.r || !j.t) throw 0;
    connect(j.r, j.t, j.p, true);
  } catch { toast('That sync link is not valid'); }
}
async function connect(repo, token, path, fromLink) {
  repo = repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  token = token.trim();
  setSyncUi('busy', 'Checking…');
  try {
    const r = await gh(`/repos/${repo}`, {}, token);
    if (r.status === 401) throw new Error('That key is not valid. Copy it again from GitHub.');
    if (r.status === 404 || r.status === 403) throw new Error(`The key can’t see ${repo}. When creating the key, choose “Only select repositories” and pick ${repo.split('/')[1]}.`);
    if (!r.ok) throw new Error('GitHub said ' + r.status + '. Try again.');
    const info = await r.json();
    if (!info.private) throw new Error(`${repo} is public. Make it private first so your notes stay private.`);
    if (info.permissions && !info.permissions.push) throw new Error('The key can only read. Set “Contents” to “Read and write”.');
    syncCfg = { repo, token, path: path || 'notes.json', lastSync: 0, device: deviceName() };
    save(SYNC, syncCfg); lastErr = '';
    toast(fromLink ? 'This device is now linked. Syncing…' : 'Sync is on. Syncing…');
    await syncNow(false);
    if (!$('#modal').classList.contains('hidden')) openSettings('sync');
    return true;
  } catch (e) {
    syncLabel();
    if (fromLink) toast(e.message); else { const el = $('#syncErr'); if (el) { el.textContent = e.message; el.classList.remove('hidden'); } }
    return false;
  }
}
function deviceName() {
  const ua = navigator.userAgent;
  return /Android/.test(ua) ? 'Android phone' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : 'device';
}

// ---------- Settings ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function openSettings(section) {
  const tokenUrl = 'https://github.com/settings/personal-access-tokens/new?name=Mehitha+Notes+sync&description=Lets+Mehitha+Notes+save+notes+to+your+private+notes+repo&expires_in=none&contents=write';
  const newRepoUrl = 'https://github.com/new?name=mehitha-notes-data&visibility=private&description=Private+storage+for+Mehitha+Notes';
  const standalone = matchMedia('(display-mode: standalone)').matches;
  const syncHtml = syncCfg ? `
    <div class="note-box">✅ Syncing with <b>${esc(syncCfg.repo)}</b> (private).<br>Last sync: ${syncCfg.lastSync ? fmtFull(syncCfg.lastSync) : 'not yet'}${lastErr ? `<br>⚠️ ${esc(lastErr)}` : ''}</div>
    <div class="row"><button class="btn-primary" id="sNow">Sync now</button><button class="btn-secondary" id="sLink">Link my phone or another computer</button></div>
    <div id="linkBox" class="hidden" style="margin-top:12px">
      <p class="small">On your other device, <b>scan this code with the camera</b>, or open the link there. It signs that device in to the same notes.</p>
      <div class="qr" id="qrBox"></div>
      <div class="row" style="margin-top:8px"><button class="btn-secondary" id="sCopy">Copy link</button></div>
      <p class="muted small">Keep this code private: it opens your notes.</p>
    </div>
    <div class="row" style="margin-top:10px"><button class="link-btn" id="sOff">Turn off sync on this device</button></div>`
  : `
    <p class="small">Notes sync through a <b>private GitHub repository</b> that only you can see. It’s free. You set it up once on one device, then link the others with a QR code.</p>
    <ol class="steps">
      <li><b>Create your private notes storage.</b><br><a class="link-btn" style="padding:0" href="${newRepoUrl}" target="_blank" rel="noopener">Open GitHub → Create repository</a><br><span class="muted small">The name and “Private” are filled in. Just press “Create repository”.</span></li>
      <li><b>Create a sync key.</b><br><a class="link-btn" style="padding:0" href="${tokenUrl}" target="_blank" rel="noopener">Open GitHub → New key</a><br><span class="muted small">Under “Repository access” choose <b>Only select repositories</b> → <b>mehitha-notes-data</b>. Everything else is filled in. Press “Generate token” and copy it.</span></li>
      <li><b>Paste it here.</b>
        <div class="field"><label for="sRepo">Notes repository</label><input id="sRepo" value="${esc(guessRepo())}" autocomplete="off" spellcheck="false"></div>
        <div class="field"><label for="sTok">Sync key</label><input id="sTok" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false"></div>
        <p id="syncErr" class="note-box hidden" style="color:#d0453a"></p>
        <button class="btn-primary" id="sGo">Turn on sync</button>
      </li>
    </ol>
    <p class="muted small">Already set up on another device? Open “Link my phone” there and scan the code. The key stays on your devices and is only sent to GitHub.</p>`;
  openModal('Settings', `
    <h3>Sync between phone and computer</h3>${syncHtml}
    <h3>Appearance</h3>
    <div class="seg" id="sTheme">${['system', 'light', 'dark'].map(t => `<button data-t="${t}" class="${cfg.theme === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <h3>Accent colour</h3>
    <div class="accents" id="sAccent">${[['tangerine', 'Tangerine'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['grape', 'Grape'], ['rose', 'Rose'], ['ink', 'Ink']].map(([k, l]) => `<button data-a="${k}" class="acc acc-${k} ${(cfg.accent || 'tangerine') === k ? 'on' : ''}" title="${l}" aria-label="${l}"></button>`).join('')}</div>
    <h3>Text size</h3>
    <div class="seg" id="sSize">${[['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']].map(([k, l]) => `<button data-z="${k}" class="${(cfg.size || 'm') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <h3>Voice typing language</h3>
    <div class="field"><select id="sLang">${[['en-IN', 'English (India)'], ['hi-IN', 'Hindi'], ['kn-IN', 'Kannada'], ['mr-IN', 'Marathi'], ['te-IN', 'Telugu'], ['ta-IN', 'Tamil'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)']].map(([v, l]) => `<option value="${v}" ${cfg.lang === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <p class="muted small">Say “new line”, “full stop”, “comma”, or “next item” (adds a checklist item) while dictating.</p>
    <h3>Install</h3>
    ${standalone ? '<p class="small">✅ Installed as an app.</p>' : `<p class="small">Install to get an app icon and open it like any app, even offline.</p><button class="btn-secondary" id="sInstall">Install app</button><p class="muted small">On iPhone: Share → Add to Home Screen.</p>`}
    <h3>Backup</h3>
    <div class="row"><button class="btn-secondary" id="sExport">Export all notes</button><button class="btn-secondary" id="sImport">Import backup</button><input type="file" id="sFile" accept=".json,application/json" hidden></div>
    <p class="muted small">Mehitha Notes · ${liveNotes().filter(n => !n.trashed).length} notes on this device</p>
  `, b => {
    $('#sTheme', b).onclick = e => { const t = e.target.closest('button')?.dataset.t; if (!t) return; cfg.theme = t; saveCfg(); applyTheme(); $$('#sTheme button', b).forEach(x => x.classList.toggle('on', x.dataset.t === t)); };
    $('#sAccent', b).onclick = e => { const a = e.target.closest('button')?.dataset.a; if (!a) return; cfg.accent = a; saveCfg(); applyTheme(); $$('#sAccent button', b).forEach(x => x.classList.toggle('on', x.dataset.a === a)); };
    $('#sSize', b).onclick = e => { const z = e.target.closest('button')?.dataset.z; if (!z) return; cfg.size = z; saveCfg(); applyTheme(); $$('#sSize button', b).forEach(x => x.classList.toggle('on', x.dataset.z === z)); };
    $('#sLang', b).onchange = e => { cfg.lang = e.target.value; saveCfg(); };
    const inst = $('#sInstall', b);
    if (inst) inst.onclick = async () => { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; closeModal(); } else toast('Use the browser menu → “Install app” or “Add to Home screen”.'); };
    $('#sExport', b).onclick = () => download(`mehitha-notes-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'mehitha-notes', version: 1, notes: Object.values(db.notes), folders: Object.values(db.folders) }, null, 1));
    $('#sImport', b).onclick = () => $('#sFile', b).click();
    $('#sFile', b).onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.notes)) throw 0; const before = liveNotes().length; mergeInto(j); commit(); toast(`Imported. ${liveNotes().length - before} new notes.`); closeModal(); }
      catch { toast('That file is not a Mehitha Notes backup'); }
    };
    if (syncCfg) {
      $('#sNow', b).onclick = () => syncNow(true);
      $('#sLink', b).onclick = () => {
        $('#linkBox', b).classList.remove('hidden');
        try { const q = qrcode(0, 'L'); q.addData(deviceLink()); q.make(); $('#qrBox', b).innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { $('#qrBox', b).textContent = 'QR not available. Use Copy link.'; }
        $('#linkBox', b).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
      $('#sCopy', b).onclick = async () => { try { await navigator.clipboard.writeText(deviceLink()); toast('Link copied. Open it on your other device.'); } catch { toast('Could not copy'); } };
      $('#sOff', b).onclick = () => confirmModal('Turn off sync here?', 'Notes stay on this device. Other devices keep syncing.', 'Turn off', () => { syncCfg = null; localStorage.removeItem(SYNC); lastErr = ''; syncLabel(); });
    } else {
      $('#sGo', b).onclick = async () => {
        const btn = $('#sGo', b); btn.disabled = true; btn.textContent = 'Checking…';
        const ok = await connect($('#sRepo', b).value, $('#sTok', b).value);
        if (!ok && $('#sGo')) { $('#sGo').disabled = false; $('#sGo').textContent = 'Turn on sync'; }
      };
    }
    if (section === 'sync') setTimeout(() => (syncCfg ? $('#sNow', b) : $('#sRepo', b))?.scrollIntoView({ block: 'nearest' }), 50);
  });
}
function guessRepo() { return 'sharanuvl1-png/mehitha-notes-data'; }

// ---------- Media: photos and voice recordings (IndexedDB, synced as files) ----------
const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const capFirst = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const mediaDB = new Promise((res, rej) => { const r = indexedDB.open('mnotes-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function mPut(id, blob) { const d = await mediaDB; return new Promise((res, rej) => { const t = d.transaction('m', 'readwrite'); t.objectStore('m').put(blob, id); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function mGet(id) { try { const d = await mediaDB; return await new Promise(res => { const r = d.transaction('m').objectStore('m').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch { return null; } }
async function mDel(id) { try { const d = await mediaDB; d.transaction('m', 'readwrite').objectStore('m').delete(id); } catch {} }
const urlCache = new Map(), tempMedia = {};
function findMedia(id) {
  for (const n of Object.values(db.notes)) for (const m of n.media || []) if (m.id === id) return m;
  for (const f of Object.values(db.folders)) if (f.cover && f.cover.id === id) return f.cover;
  return tempMedia[id] || null;
}
async function mediaURL(m) {
  if (!m) return null;
  if (urlCache.has(m.id)) return urlCache.get(m.id);
  let b = await mGet(m.id);
  if (!b && syncCfg) b = await downloadMedia(m);
  if (!b) return null;
  const u = URL.createObjectURL(b); urlCache.set(m.id, u); return u;
}
function hydrateCovers(root = document) {
  $$('[data-cover]', root).forEach(el => {
    const id = el.dataset.cover; if (!id || el.dataset.ok === id) return;
    el.dataset.ok = id; const m = findMedia(id); if (!m) return;
    mediaURL(m).then(u => { if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('loaded'); } });
  });
}
async function compressImage(file, max = 1400, q = 0.78) {
  let img = null;
  try { img = await createImageBitmap(file); } catch {}
  if (!img) img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const sc = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  return { blob, w: c.width, h: c.height };
}
let photoForNew = false;
function pickPhotos(forNew, anchor) {
  photoForNew = !!forNew;
  if (!isMobile()) { $('#photoIn').click(); return; }
  const r = (anchor || document.body).getBoundingClientRect();
  openMenu(r.left, r.bottom + 6, [
    { label: '📸 Take a photo', fn: () => $('#camIn').click() },
    { label: '🖼 Choose from gallery', fn: () => $('#photoIn').click() }
  ]);
}
async function addImages(n, files, quiet) {
  let added = 0;
  for (const f of files) {
    if (!/^image\//.test(f.type)) continue;
    try {
      const { blob, w, h } = await compressImage(f);
      const m = { id: 'm' + uid(), type: 'image', mime: 'image/jpeg', w, h, size: blob.size, at: now() };
      await mPut(m.id, blob); (n.media = n.media || []).push(m); added++;
    } catch { toast('Could not read that picture'); }
  }
  if (!added) return;
  touch(n); commit(); if (n.id === currentId) renderMedia();
  if (!quiet) toast(added > 1 ? `📷 ${added} photos added` : '📷 Photo added');
}
async function audioDuration(blob) {
  return new Promise(res => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : 0); a.onerror = () => res(0); a.src = URL.createObjectURL(blob); setTimeout(() => res(0), 3000); });
}
function removeMedia(n, id) {
  n.media = (n.media || []).filter(m => m.id !== id); mDel(id); urlCache.delete(id);
  if (playingId === id) { player.pause(); playingId = null; }
  touch(n); commit(); renderMedia();
}

// Editor media strip
function renderMedia() {
  const n = db.notes[currentId]; const box = $('#mediaStrip'); const ms = n?.media || [];
  box.classList.toggle('hidden', !ms.length); if (!ms.length) { box.innerHTML = ''; return; }
  const imgs = ms.filter(m => m.type === 'image'), auds = ms.filter(m => m.type === 'audio');
  box.innerHTML = (imgs.length ? `<div class="m-grid n${Math.min(imgs.length, 4)}">${imgs.map(m => `<button class="m-img" data-m="${m.id}" aria-label="Open photo"><span class="m-ph" data-cover="${m.id}"></span></button>`).join('')}</div>` : '') +
    auds.map(m => `<div class="m-aud" data-m="${m.id}"><div class="m-row"><button class="m-play" aria-label="Play">▶</button><div class="m-wave"><i></i></div><span class="m-dur">${fmtDur(m.dur)}</span>${n.trashed ? '' : '<button class="m-del" aria-label="Delete recording">✕</button>'}</div>${m.text ? `<div class="m-text">“${esc(m.text)}”</div>` : m.name ? `<div class="m-text">${esc(m.name)}</div>` : ''}</div>`).join('');
  hydrateCovers(box);
}
const player = new Audio(); let playingId = null;
player.addEventListener('timeupdate', () => {
  const row = $(`.m-aud[data-m="${playingId}"]`); if (!row) return;
  const m = findMedia(playingId); const total = isFinite(player.duration) && player.duration ? player.duration : (m?.dur || 0);
  if (total) $('.m-wave i', row).style.width = Math.min(100, player.currentTime / total * 100) + '%';
  $('.m-dur', row).textContent = fmtDur(player.currentTime);
});
player.addEventListener('ended', () => {
  const row = $(`.m-aud[data-m="${playingId}"]`);
  if (row) { $('.m-play', row).textContent = '▶'; $('.m-wave i', row).style.width = '0'; $('.m-dur', row).textContent = fmtDur(findMedia(playingId)?.dur); }
  playingId = null;
});
async function togglePlay(id) {
  const btn = $(`.m-aud[data-m="${id}"] .m-play`);
  if (playingId === id && !player.paused) { player.pause(); if (btn) btn.textContent = '▶'; return; }
  const u = await mediaURL(findMedia(id)); if (!u) { toast('This recording has not reached this device yet'); return; }
  if (playingId !== id) { $$('.m-play').forEach(b => b.textContent = '▶'); player.src = u; playingId = id; }
  try { await player.play(); if (btn) btn.textContent = '❚❚'; } catch { toast('Could not play this recording here'); }
}
function openViewer(id) {
  const v = $('#viewer'); v.dataset.m = id; $('#vImg').removeAttribute('src');
  mediaURL(findMedia(id)).then(u => { if (u) $('#vImg').src = u; });
  v.classList.remove('hidden');
}
function closeViewer() { $('#viewer').classList.add('hidden'); }

// ---------- Voice notes: record audio + live transcript ----------
async function recordVoiceNote(target) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { toast('Recording is not supported in this browser. Use Chrome.'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { toast('Microphone permission is blocked. Allow it in the browser settings.'); return; }
  stopVoice();
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : {});
  const chunks = []; mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  let transcript = '', interim = '', sr = null, live = true, srBroken = false; const t0 = now();
  const upd = () => { const el = $('#rcLive'); if (el) el.textContent = (transcript + ' ' + interim).trim() || (srBroken ? 'Recording… (live text is not available while recording on this device)' : 'Listening… speak naturally'); };
  if (SR) {
    const run = () => {
      sr = new SR(); sr.lang = cfg.lang || 'en-IN'; sr.interimResults = true; sr.continuous = !isAndroid;
      sr.onresult = ev => { interim = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) transcript += (transcript ? ' ' : '') + r[0].transcript.trim(); else interim += r[0].transcript; } upd(); };
      sr.onerror = ev => { if (/audio-capture|not-allowed|service-not-allowed|network/.test(ev.error)) { srBroken = true; live = false; upd(); } };
      sr.onend = () => { if (live) { try { run(); } catch {} } };
      try { sr.start(); } catch {}
    };
    run();
  } else srBroken = true;
  mr.start(1000);
  let timer;
  const finish = async save => {
    clearInterval(timer); live = false; try { sr && sr.stop(); } catch {}
    await new Promise(r => { if (mr.state === 'inactive') return r(); mr.onstop = r; try { mr.stop(); } catch { r(); } });
    stream.getTracks().forEach(t => t.stop());
    modalOnClose = null; closeModal();
    if (!save) return;
    await new Promise(r => setTimeout(r, 400));
    const text = speechFix(capFirst((transcript + ' ' + interim).trim()));
    const dur = (now() - t0) / 1000;
    const blob = new Blob(chunks, { type: (mr.mimeType || mime || 'audio/webm').split(';')[0] });
    const m = { id: 'm' + uid(), type: 'audio', mime: blob.type, dur, size: blob.size, at: now(), text };
    await mPut(m.id, blob);
    let n = target && db.notes[target.id] && !db.notes[target.id].deleted ? db.notes[target.id] : null;
    if (!n) { n = newNote({ mode: 'read', focus: null }); n.title = ''; }
    (n.media = n.media || []).push(m);
    if (text) n.body = (n.body.trim() ? n.body.replace(/\s*$/, '') + '\n\n' : '') + text;
    if (!n.title.trim() && !text) n.title = '🎧 Voice note · ' + new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    touch(n); commit();
    if (currentId === n.id) { titleIn.value = n.title; syncEditorBody(n); renderMedia(); } else openNote(n.id, { mode: 'read' });
    if (text && cfg.autoSort !== false && !(target && n.body.length > text.length + 2)) smartSort(n, false, text);
    else toast('🎧 Voice note saved');
  };
  openModal('🎙 Voice note', `<div class="rec-sheet">
      <div class="rec-orb"><span>🎙</span></div>
      <div class="rec-time" id="rcTime">0:00</div>
      <div class="rec-live" id="rcLive">Listening… speak naturally</div>
      <p class="muted small">Try “buy milk, eggs and bread” or “remind me tomorrow at 9 to call the bank”. I'll turn it into a checklist, category or reminder.</p>
      <div class="row center"><button class="btn-secondary" id="rcCancel">Cancel</button><button class="btn-primary" id="rcStop">■ Stop and save</button></div>
    </div>`, b => {
    $('#rcCancel', b).onclick = () => finish(false);
    $('#rcStop', b).onclick = () => finish(true);
  });
  modalOnClose = () => finish(false);
  timer = setInterval(() => { const sec = (now() - t0) / 1000; const el = $('#rcTime'); if (el) el.textContent = fmtDur(sec); if (sec >= 900) finish(true); }, 500);
}

// ---------- Smart sort: text → category, checklist, reminder ----------
const CAT_WORDS = {
  'cat-shopping': 'buy|purchase|grocer|milk|eggs|bread|rice|atta|dal|sugar|oil|vegetables|veggies|fruits|onions?|tomato|paneer|amazon|flipkart|shop|shopping|market|supermarket|blinkit|zepto|bigbasket',
  'cat-work': 'meeting|office|client|project|deadline|team|manager|email|presentation|report|review|standup|stakeholder|appraisal|hiring|interview|ops|escalation|work',
  'cat-ideas': 'idea|what if|concept|brainstorm|startup|business plan|could build|app for',
  'cat-money': 'pay|paid|bill|emi|rent|salary|invest|sip|stocks?|shares|loan|bank|upi|rupees|lakh|crore|budget|expense|insurance|tax|credit card|fd|mutual fund',
  'cat-personal': 'family|kids|daughter|son|wife|husband|mom|mum|dad|amma|appa|birthday|anniversary|doctor|dentist|health|gym|school|home|trip|holiday'
};
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5 };
function parseWhen(text) {
  const t = ' ' + text.toLowerCase().replace(/(\d)\.(\d\d)/g, '$1:$2').replace(/\b([ap])\.m\.?/g, '$1m') + ' ';
  const nd = new Date(); let at = null;
  const m = t.match(/\bin (\d+|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|half an?) (min(?:ute)?s?|hours?|hrs?|days?)\b/);
  if (m) {
    const q = /^\d/.test(m[1]) ? +m[1] : NUMW[m[1].split(' ')[0]];
    at = now() + q * (m[2][0] === 'm' ? 6e4 : m[2][0] === 'h' ? 36e5 : 864e5);
  } else {
    let day = null;
    if (/\bday after tomorrow\b/.test(t)) day = 2; else if (/\btomorrow\b/.test(t)) day = 1; else if (/\b(today|tonight|this evening|this afternoon|this morning)\b/.test(t)) day = 0;
    const dn = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const dm = t.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (day === null && dm) day = (dn.indexOf(dm[1]) - nd.getDay() + 7) % 7 || 7;
    if (day === null && /\bweekend\b/.test(t)) day = (6 - nd.getDay() + 7) % 7 || 7;
    if (day === null && /\bnext week\b/.test(t)) day = (1 - nd.getDay() + 7) % 7 || 7;
    let h = null, mi = 0;
    const tm = t.match(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/) || t.match(/\b(?:at|by|around) (\d{1,2})(?::(\d{2}))?\b(?! ?(?:items?|kg|rupees|minutes?|hours?|days?|percent|%))/);
    if (tm) { h = +tm[1]; mi = +(tm[2] || 0); const ap = tm[3]; if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; if (!ap && h >= 1 && h <= 7) h += 12; if (h > 23 || mi > 59) h = null; }
    if (h === null) { if (/\bmorning\b/.test(t)) h = 9; else if (/\bafternoon\b/.test(t)) h = 14; else if (/\bevening\b/.test(t)) h = 18; else if (/\b(tonight|night)\b/.test(t)) h = 21; }
    if (day === null && h === null) return null;
    if (day === null) day = 0; if (h === null) h = 9;
    const d = new Date(nd.getFullYear(), nd.getMonth(), nd.getDate() + day, h, mi);
    if (d.getTime() <= now()) { if (day === 0) d.setDate(d.getDate() + 1); else return null; }
    at = d.getTime();
  }
  let what = '';
  const w = text.match(/\bremind me (?:to|about|that) (.+)/i) || text.match(/\b(?:to|about) ((?:call|pay|buy|send|book|check|email|meet|pick|take|get|go|finish|submit|renew|order|collect|visit|wish|reply|transfer)\b.+)/i) || text.match(/\bdon'?t forget (?:to )?(.+)/i);
  if (w) what = w[1].replace(/\s+(?:tomorrow|today|tonight|day after tomorrow|at \d.*|by \d.*|on \w+day.*|in (?:\d+|an?|half).*|next week.*|this (?:morning|evening|afternoon|weekend).*|(?:\d{1,2}(?::\d\d)? ?[ap]\.?m\.?).*)$/i, '').replace(/[.,!]+$/, '').trim();
  return { at, what };
}
function parseItems(text) {
  let t = text.replace(/\n+/g, ', ').trim();
  const trigger = /\b(buy|get|need|bring|pick up|grocer|groceries|shopping|list|to ?do|todo|tasks?|pack|items?)\b/i.test(t);
  t = t.replace(/^.*?\b(?:shopping list|to ?do list|grocery list|packing list|list|need to buy|have to buy|i need|we need|need to|buy|get|pick up|bring|pack)\b\s*(?:is|are|:|-)?\s*/i, '');
  const parts = t.split(/\s*(?:,|;|\band then\b|\bthen\b|\band also\b|\balso\b|\band\b|\bnext item\b|\bplus\b|\n)\s*/i)
    .map(x => x.trim().replace(/^(?:some|a few|a|an|to|the|and)\s+/i, '').replace(/[.!?]+$/, '').trim())
    .filter(x => x && x.split(/\s+/).length <= 7);
  if (parts.length < 2 || (!trigger && parts.length < 3)) return [];
  return parts.map(capFirst);
}
function analyzeText(text, manual) {
  const t = text.toLowerCase(); const out = {};
  let best = null, score = 0;
  for (const f of liveFolders()) {
    let sc = 0; const words = CAT_WORDS[f.id];
    if (words) sc += (t.match(new RegExp('(?:^|[^a-z])(?:' + words + ')', 'g')) || []).length;
    const nm = f.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (nm.length > 2 && new RegExp('(^|[^a-z])' + nm + '([^a-z]|$)').test(t)) sc += 2;
    if (sc > score) { score = sc; best = f; }
  }
  if (best) out.cat = best;
  const strong = manual || /remind|don'?t forget|alarm|\b\d{1,2}(:\d{2})? ?([ap]\.?m)\b|\b(at|by) \d{1,2}\b/.test(t);
  if (strong) { const r = parseWhen(text); if (r) out.remind = r; }
  if (t.split(/\s+/).length <= 60 && !out.remind) {
    const items = parseItems(text);
    if (items.length >= 2) { out.items = items; if (/\b(buy|grocer|shopping|milk|vegetables|market)\b/.test(t)) out.listTitle = 'Shopping list'; else if (/\bpack/.test(t)) out.listTitle = 'Packing list'; }
  }
  return out;
}
function smartSort(n, manual, srcText) {
  const text = srcText || [n.title, n.body, ...(n.media || []).map(m => m.text || '')].join('\n');
  const a = analyzeText(text, manual); const done = []; const before = JSON.parse(JSON.stringify(n));
  if (a.cat && n.folder !== a.cat.id && (!catOf(n) || manual)) { n.folder = a.cat.id; done.push(`${catIcon(a.cat)} ${a.cat.name}`); }
  if (a.items && !tasksOf(n).length) {
    n.body = a.items.map(x => '- [ ] ' + x).join('\n'); n.kind = 'list';
    if (!n.title.trim()) n.title = a.listTitle || (a.cat ? a.cat.name + ' list' : 'To-do list');
    done.push(`☑ ${a.items.length} items`);
  }
  if (a.remind && !n.remindAt) {
    n.remindAt = a.remind.at; n.remindFiredAt = null;
    if (!n.title.trim() && a.remind.what) n.title = capFirst(a.remind.what);
    done.push('⏰ ' + fmtRemind(a.remind.at)); askNotify();
  }
  if (!done.length) { if (manual) toast('Nothing to sort here. Try words like “buy”, “remind me” or a time.'); return false; }
  touch(n); commit();
  if (n.id === currentId) { titleIn.value = n.title; syncEditorBody(n); fillFolderSel(); }
  toast('✨ ' + done.join(' · '), () => {
    for (const k of Object.keys(n)) delete n[k]; Object.assign(n, before); touch(n); commit();
    if (n.id === currentId) { titleIn.value = n.title; syncEditorBody(n); fillFolderSel(); renderMedia(); }
  });
  return true;
}

// ---------- Categories page ----------
function renderCatsPage() {
  $('#hero').className = 'hero'; $('#heroPic').innerHTML = ''; $('#heroKicker').textContent = 'Organise'; $('#listTitle').textContent = 'Categories';
  $('#listCount').textContent = ''; $('#stats').innerHTML = '';
  ['#capture', '#quickBar', '#catBar', '#upNext', '#emptyTrash', '#emptyState'].forEach(q => $(q).classList.add('hidden'));
  $$('#tabbar [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === 'cats'));
  const c = counts(); const list = $('#notesList'); list.className = 'notes cats';
  list.innerHTML = `<div class="cat-tiles">${liveFolders().map(f => {
    const recent = liveNotes().filter(n => n.folder === f.id && !n.trashed && !n.archived).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 2);
    return `<button class="cat-tile c-${f.color || 'grey'}" data-cat="${f.id}">
      ${f.cover ? `<span class="tile-img" data-cover="${f.cover.id}"></span>` : `<span class="tile-art">${catPic(f, 'cpic tile')}</span>`}
      <span class="tile-body"><b>${esc(f.name)}</b><small>${c.folders[f.id] || 0} note${c.folders[f.id] === 1 ? '' : 's'}</small>${recent.map(n => `<em>${esc(displayTitle(n))}</em>`).join('')}</span></button>`;
  }).join('')}<button class="cat-tile add" data-cat="__new"><span class="tile-art"><span class="cpic tile is-emoji">＋</span></span><span class="tile-body"><b>New category</b><small>Icon, colour or photo</small></span></button></div>
  <p class="muted small" style="text-align:center;margin-top:14px">Long-press a category to edit it or add a photo.</p>`;
  hydrateCovers(list);
}

// ---------- Media sync (files in the private notes repo) ----------
const UPKEY = 'mnotes.up'; const uploaded = new Set(load(UPKEY, []));
const extOf = m => /jpe?g/.test(m.mime) ? 'jpg' : /png/.test(m.mime) ? 'png' : /ogg|opus/.test(m.mime) ? 'ogg' : /mp4|m4a|aac/.test(m.mime) ? 'm4a' : /mpeg|mp3/.test(m.mime) ? 'mp3' : 'webm';
const mediaPath = m => `media/${m.id}.${extOf(m)}`;
const blobToB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });
function allMedia() {
  const out = [];
  for (const n of liveNotes()) if (!n.trashed) for (const m of n.media || []) out.push(m);
  for (const f of liveFolders()) if (f.cover) out.push(f.cover);
  return out;
}
let uploading = false;
async function uploadMedia() {
  if (!syncCfg || uploading) return; uploading = true;
  try {
    for (const m of allMedia()) {
      if (uploaded.has(m.id)) continue;
      const b = await mGet(m.id); if (!b) continue;
      if (b.size > 20e6) continue;
      const r = await gh(`/repos/${syncCfg.repo}/contents/${mediaPath(m)}`, { method: 'PUT', body: JSON.stringify({ message: 'Add media', content: await blobToB64(b) }) });
      if (r.ok || r.status === 422) { uploaded.add(m.id); save(UPKEY, [...uploaded]); } else break;
    }
  } finally { uploading = false; }
}
async function downloadMedia(m) {
  try {
    const r = await fetch(`${API}/repos/${syncCfg.repo}/contents/${mediaPath(m)}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw', Authorization: 'Bearer ' + syncCfg.token, 'X-GitHub-Api-Version': '2022-11-28' } });
    if (!r.ok) return null;
    const b = new Blob([await r.arrayBuffer()], { type: m.mime });
    await mPut(m.id, b); uploaded.add(m.id); save(UPKEY, [...uploaded]); return b;
  } catch { return null; }
}

// ---------- Receive photos / voice messages shared from other apps ----------
async function receiveShared() {
  try {
    const c = await caches.open('mnotes-share'); const keys = await c.keys(); if (!keys.length) return;
    let meta = {}; const files = [];
    for (const k of keys) {
      const r = await c.match(k);
      if (k.url.endsWith('/__share/meta')) meta = await r.json();
      else files.push({ blob: await r.blob(), name: decodeURIComponent(r.headers.get('X-Name') || 'file'), type: (r.headers.get('Content-Type') || '').split(';')[0] });
      await c.delete(k);
    }
    const text = [meta.text, meta.url].filter(Boolean).join('\n').trim();
    const n = newNote({ title: meta.title || '', body: text, mode: 'read', focus: null });
    const isAudio = f => /^audio\//.test(f.type) || /\.(ogg|opus|m4a|mp3|aac|wav|amr)$/i.test(f.name);
    const imgs = files.filter(f => /^image\//.test(f.type)), auds = files.filter(isAudio);
    if (imgs.length) await addImages(n, imgs.map(f => new File([f.blob], f.name, { type: f.type })), true);
    for (const f of auds) {
      const type = /^audio\//.test(f.type) ? f.type : /\.(ogg|opus)$/i.test(f.name) ? 'audio/ogg' : /\.mp3$/i.test(f.name) ? 'audio/mpeg' : 'audio/mp4';
      const blob = new Blob([f.blob], { type }); const id = 'm' + uid();
      await mPut(id, blob); (n.media = n.media || []).push({ id, type: 'audio', mime: type, dur: await audioDuration(blob), size: blob.size, at: now(), name: f.name });
    }
    if (!n.title.trim()) n.title = auds.length ? '🎧 Voice message' : imgs.length ? '📷 Photo' : '';
    touch(n); commit(); openNote(n.id, { mode: 'read' });
    if (!(text && cfg.autoSort !== false && smartSort(n, false, text))) toast('Saved. Tap the category button to file it.');
  } catch { toast('Could not read the shared item'); }
}

function setupMediaUi() {
  $('#photoBtn').onclick = e => { const n = db.notes[currentId]; if (n && !n.trashed) pickPhotos(false, e.currentTarget); };
  $('#capCam').onclick = e => pickPhotos(true, e.currentTarget);
  $('#qPhotoBtn').onclick = e => pickPhotos(true, e.currentTarget);
  $('#camIn').onchange = e => $('#photoIn').onchange(e);
  $('#photoIn').onchange = e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    let n = db.notes[currentId];
    if (photoForNew || !n) n = newNote({ mode: 'read', focus: null });
    photoForNew = false; addImages(n, files);
  };
  $('#toolbar').addEventListener('click', e => {
    const k = e.target.closest('button')?.dataset.md; const n = db.notes[currentId]; if (!n || n.trashed) return;
    if (k === 'photo') pickPhotos(false, e.target.closest('button')); else if (k === 'rec') recordVoiceNote(n);
  });
  $('#mediaStrip').addEventListener('click', e => {
    const n = db.notes[currentId]; if (!n) return;
    const img = e.target.closest('.m-img'); if (img) return openViewer(img.dataset.m);
    const aud = e.target.closest('.m-aud'); if (!aud) return;
    if (e.target.closest('.m-del')) return confirmModal('Delete this recording?', 'The audio will be removed from this note on all devices.', 'Delete', () => removeMedia(n, aud.dataset.m));
    togglePlay(aud.dataset.m);
  });
  $('#vClose').onclick = closeViewer;
  $('#viewer').addEventListener('click', e => { if (e.target.id === 'viewer') closeViewer(); });
  $('#vDel').onclick = () => { const n = db.notes[currentId]; const id = $('#viewer').dataset.m; closeViewer(); if (n) confirmModal('Delete this photo?', 'It will be removed from this note on all devices.', 'Delete', () => removeMedia(n, id)); };
  $('#vShare').onclick = async () => { const b = await mGet($('#viewer').dataset.m); if (!b) return; const f = new File([b], 'photo.jpg', { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} } else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'photo.jpg'; a.click(); } };
  bodyIn.addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); addImages(db.notes[currentId], fs); } });
  const pane = $('#editorPane');
  pane.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); pane.classList.add('drop'); } });
  pane.addEventListener('dragleave', () => pane.classList.remove('drop'));
  pane.addEventListener('drop', e => { pane.classList.remove('drop'); const fs = [...e.dataTransfer.files].filter(f => /^image\//.test(f.type)); if (fs.length && db.notes[currentId]) { e.preventDefault(); addImages(db.notes[currentId], fs); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#viewer').classList.contains('hidden')) closeViewer(); }, true);
}

// ---------- Boot ----------
applyTheme();
cleanup(); persist(); setupMediaUi();
seedCategories();
renderSidebar(); renderList(); syncLabel();
readLinkFromHash(); openSharedFromHash(); checkReminders();
if (syncCfg) syncNow(false);
// Share target / shortcuts: ?new=1, ?voice=1, ?today=1, ?text=...
(() => {
  const p = new URLSearchParams(location.search);
  if ([...p.keys()].length) history.replaceState(null, '', location.pathname + location.hash);
  const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean);
  if (shared.length) newNote({ title: p.get('title') || '', body: [p.get('text'), p.get('url')].filter(Boolean).join('\n'), focus: 'body' });
  else if (p.has('share')) receiveShared();
  else if (p.get('note') && db.notes[p.get('note')]) openNote(p.get('note'));
  else if (p.has('voice')) voiceNote();
  else if (p.has('today')) todayNote();
  else if (p.has('new')) newNote();
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
