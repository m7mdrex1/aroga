/* Aroga — a simple organizer for notes, pages and tasks.
 * Plain JS, no build step. Data lives in IndexedDB on the device.
 * Native services are provided by the shared platform adapter.
 */
(() => {
'use strict';

const platform = window.ArogaPlatform;

// ---------- Helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const ICON_PATHS = {
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  daily:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 6-2 6-2 8h16c0-2-2-2-2-8M10 20h4"/>',
  college:'<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v5c4 3 8 3 12 0v-5m4-2v7"/>',
  sliders:'<path d="M4 6h16M4 12h16M4 18h16"/><path fill="var(--icon-surface,var(--bg))" d="M7 4h3v4H7zm7 6h3v4h-3zm-5 6h3v4H9z"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.8 2.4-2 .9-2.3-.9-1.5 2.5 1.7 1.7v2.8l-1.7 1.7 1.5 2.5 2.3-.9 2 .9.8 2.4h3l.8-2.4 2-.9 2.3.9 1.5-2.5-1.7-1.7V9.6l1.7-1.7-1.5-2.5-2.3.9-2-.9L13 3z" transform="translate(.5 1)"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6"/>',
  arrow:'<path d="M4 12h15m-5-5 5 5-5 5"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  up:'<path d="M12 20V4m-5 5 5-5 5 5"/>',
  down:'<path d="M12 4v16m-5-5 5 5 5-5"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8m-9 4h4"/>',
  history:'<path d="M3 12a9 9 0 1 1 3 6.7M3 6v6h6m3-5v5l3 2"/>',
  folder:'<path d="M3 6h7l2 2h9v12H3z"/>',
  page:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
  star:'<path d="m12 3 2.7 5.4 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3Z"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1"/>',
  edit:'<path d="m4 16 12-12 4 4L8 20H4zM13 7l4 4"/>',
  pin:'<path d="m9 4 11 11-4 1-3 3-3-3-6 4 4-6-3-3 3-3z"/>',
  date:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 10h18m-13 5h2m4 0h2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  link:'<path d="m9 15 6-6m-7 9-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 6a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="translate(2 2) scale(.82)"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  repeat:'<path d="M4 9h15l-4-4M20 15H5l4 4"/>',
  movie:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m10 0h4M3 15h4m10 0h4"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.01m8 0h.01M8 14a4 4 0 0 0 8 0"/>',
  back:'<path d="m10 7-5 5 5 5M5 12h14"/>',
  appearance:'<circle cx="12" cy="12" r="8"/><path d="M12 4v16m0-3a5 5 0 0 0 0-10"/>',
  monitor:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4M8 21h8"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
};
const icon = name => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
const inbox = window.createArogaInbox({platform,h,esc,toast,openSheet,closeSheet,heading:utilityHeading,icon,
  getPairingKey:url=>pageSync.pairingKey(url),
  restorePairedPages:async key=>{
    const url=inbox.connection().url;
    if(pageSync.pairingKey(url)===key) return false;
    await pageSync.configure(key,'join');
    return true;
  },
  onOpen:()=>go({view:'inbox'}),onSettings:()=>openSettings('inbox'),onWorkspace:()=>pageSync.refresh(),
  onUpgrade:upgradeInboxWorker,settingsPanel,settingsAction});
// toast('Saved') or toast('Deleted', [{ label: 'Undo', fn }]) — with buttons it stays a few seconds longer.
function toast(msg, actions) {
  const t = $('#toast'); t.replaceChildren(h(`<span>${esc(msg)}</span>`));
  (actions || []).forEach(a => {
    const b = h(`<button class="toast-btn">${esc(a.label)}</button>`);
    b.onclick = () => { hideToast(); a.fn(); };
    t.append(b);
  });
  t.classList.remove('hidden', 'out');
  clearTimeout(toast._t); toast._t = setTimeout(hideToast, actions ? 6000 : 2200);
}
function hideToast() {
  const t = $('#toast');
  t.classList.add('out');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 180);
}
function fmtWhen(ts) {
  const d = new Date(ts), now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = new Date(d); day.setHours(0,0,0,0);
  const today = new Date(now); today.setHours(0,0,0,0);
  const diff = Math.round((day - today) / 864e5);
  if (diff === 0) return 'Today ' + time;
  if (diff === 1) return 'Tomorrow ' + time;
  if (diff === -1) return 'Yesterday ' + time;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + time;
}
function toLocalInput(ts) {
  const d = new Date(ts - new Date(ts).getTimezoneOffset() * 6e4);
  return d.toISOString().slice(0, 16);
}

// ---------- Storage (IndexedDB) ----------
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('aroga', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  get(k) {
    return new Promise((res, rej) => {
      const q = this.db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  },
  set(k, v) {
    return this.setMany([[k,v]]);
  },
  setMany(entries) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction('kv', 'readwrite');
      const store=tx.objectStore('kv');
      for(const [key,value] of entries) store.put(value,key);
      tx.oncomplete=res;
      tx.onabort=tx.onerror=()=>rej(tx.error);
    });
  },
  del(k) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(k);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  },
  keys(prefix) {
    return new Promise((res, rej) => {
      const q = this.db.transaction('kv').objectStore('kv').getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'));
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  }
};

let appReady = false, pendingTask = null;
let S = { pages: {}, order: [], settings: { theme: 'system' }, lastPage: null, nextNotif: 1 };
const pageSync=window.createArogaWorkspaceSync({
  db:DB,connection:inbox.connection,snapshot:workspaceSnapshot,validate:validateWorkspace,apply:applyWorkspace,
  isVisible:platform.inboxVisibility,
  canApply:()=>!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]') &&
    !document.body.classList.contains('dragging-now') && $('#sheetWrap').classList.contains('hidden') && $('#viewer').classList.contains('hidden'),
  onStatus:paintSyncStatus
});
let saveTimer;
function save() {
  if (appReady) queueAlertSync();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow().catch(e => toast('Save failed: ' + e.message)), 300);
}
function saveNow() { clearTimeout(saveTimer); return DB.set('state',S).then(()=>pageSync.changed()); }

// ---------- Model ----------
const blk = (type = 'text', text = '', extra = {}) => ({ id: uid(), type, text, ...extra });
function newPage(parentId = null, title = '', icon = '📄') {
  const p = { id: uid(), title, icon, parentId, blocks: [blk()], created: Date.now(), updated: Date.now(), fav: false, trashed: false, cover: null };
  S.pages[p.id] = p; S.order.push(p.id); save();
  return p;
}
const kids = (pid) => S.order.map(id => S.pages[id]).filter(p => p && !p.dailyDate && p.parentId === pid && !p.trashed);
const pageTitle = p => (p && p.title.trim()) || 'Untitled';
function isInTrash(p) { while (p) { if (p.trashed) return true; p = S.pages[p.parentId]; } return false; }
function descendants(id) { const out = []; S.order.forEach(k => { const p = S.pages[k]; if (p && p.parentId === id) out.push(k, ...descendants(k)); }); return out; }
function touch(p) { if (p) p.updated = Date.now(); S.editedAt = Date.now(); save(); Hist.mark(); }

// Blocks can contain blocks (toggle `children`), so most code works on "the list a block lives in".
function walk(list, fn, parent = null) { for (const b of list) { fn(b, list, parent); if (b.children) walk(b.children, fn, b); } }
function allBlocks(p) { const out = []; walk(p.blocks, b => out.push(b)); return out; }
function listOf(p, b) { let r = null; walk(p.blocks, (x, l) => { if (x === b) r = l; }); return r || p.blocks; }
function parentOf(p, b) { let r = null; walk(p.blocks, (x, l, par) => { if (x === b) r = par; }); return r; }
function addAfter(p, b, type = 'text', text = '') { const L = listOf(p, b), nb = blk(type, text); L.splice(L.indexOf(b) + 1, 0, nb); touch(p); return nb; }
function removeBlock(p, b) { const L = listOf(p, b), i = L.indexOf(b); if (i >= 0) L.splice(i, 1); if (!p.blocks.length) p.blocks.push(blk()); }
function cloneBlock(b) { const c = { ...cloneData(b), id: uid(), notifId: null }; delete c.pinId; delete c.dailyOrigin; if (b.children) c.children = b.children.map(cloneBlock); return c; }
function containsBlock(b, target) { let f = false; if (b.children) walk(b.children, x => { if (x === target) f = true; }); return f; }

// Move a page under a new parent (null = top level). Keeps the "page link" blocks in sync,
// so the page shows inside its new parent and disappears from the old one.
function movePage(pg, newParentId, beforeId = null) {
  if (newParentId === pg.id || descendants(pg.id).includes(newParentId)) return toast("Can't move a page inside itself");
  const old = S.pages[pg.parentId];
  if (old && pg.parentId !== newParentId) {
    walk(old.blocks, (x, l) => { if (x.type === 'page' && x.pageId === pg.id) l.splice(l.indexOf(x), 1); });
    if (!old.blocks.length) old.blocks.push(blk());
    touch(old);
  }
  pg.parentId = newParentId;
  const np = S.pages[newParentId];
  if (np && !allBlocks(np).some(x => x.type === 'page' && x.pageId === pg.id)) {
    const last = np.blocks[np.blocks.length - 1];
    const at = last && last.type === 'text' && !last.text ? np.blocks.length - 1 : np.blocks.length;
    np.blocks.splice(at, 0, blk('page', '', { pageId: pg.id }));
    touch(np);
  }
  if (beforeId !== null) {
    S.order.splice(S.order.indexOf(pg.id), 1);
    const i = beforeId ? S.order.indexOf(beforeId) : -1;
    S.order.splice(i < 0 ? S.order.length : i, 0, pg.id);
  }
  if (newParentId) { expanded.add(newParentId); saveExpanded(); }
  touch(pg);
}
async function trashPage(pg) {
  pg.trashed = true; touch(pg);
  for (const id of [pg.id, ...descendants(pg.id)]) for (const b of allBlocks(S.pages[id])) await cancelReminder(b);
  toast('"' + pageTitle(pg) + '" moved to trash', [{ label: 'Undo', fn: undo }]);
}

// ---------- Reminders ----------
async function ensureNotifPermission() {
  try {
    const result = await platform.requestNotificationPermission();
    if (result.exact === false) toast('Enable "Alarms & reminders" for exact times');
    return result.granted;
  } catch (e) { console.warn(e); return false; }
}
let alertTimer, syncChain = Promise.resolve(), lastSchedule = '';
function upcoming(b, now = Date.now()) {
  const d = new Date(b.remindAt);
  if (!b.remindAt || !Number.isFinite(+d)) return 0;
  if (+d > now) return +d;
  if (!['daily','weekly'].includes(b.repeat)) return 0;
  const next = new Date(now);
  next.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  if (b.repeat === 'weekly') next.setDate(next.getDate() + (d.getDay() - next.getDay() + 7) % 7);
  if (+next <= now) next.setDate(next.getDate() + (b.repeat === 'weekly' ? 7 : 1));
  return +next;
}
function currentAlerts() {
  const tasks = [];
  for (const p of Object.values(S.pages)) {
    if (isInTrash(p)) continue;
    for (const b of allBlocks(p)) {
      if (isTask(b.type) && !b.checked && b.remindAt)
        tasks.push({ id:b.id, page:p.id, title:pageTitle(p), text:b.text || (b.alarm ? 'Alarm' : 'Reminder'),
          at:b.remindAt, repeat:b.repeat || '', alarm:!!b.alarm, sound:b.alarmSound?.uri || '' });
    }
  }
  return tasks;
}
function queueAlertSync() {
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => rescheduleAll().catch(e => toast('Reminder setup: ' + e.message)), 300);
}
async function syncAlerts() {
  const tasks = currentAlerts(), signature = JSON.stringify(tasks);
  if (signature === lastSchedule) return;
  await platform.syncReminders(tasks,upcoming,target => {
    if (target) revealTask(target);
    else { lastSchedule = ''; queueAlertSync(); }
  });
  lastSchedule = signature;
}
function rescheduleAll() {
  syncChain = syncChain.catch(() => {}).then(syncAlerts);
  return syncChain;
}
async function scheduleReminder() { return rescheduleAll(); }
function cancelReminder(b) { b.notifId = null; queueAlertSync(); }
function revealTask(target) {
  if (!target?.blockId) return;
  if (!appReady) { pendingTask = target; return; }
  const pages = [S.pages[target.pageId], ...Object.values(S.pages)];
  const p = pages.find(pg => pg && !isInTrash(pg) && findBlock(pg,target.blockId));
  if (!p) return toast('This task is no longer on a page');
  let b = findBlock(p,target.blockId);
  for (let parent = parentOf(p,b); parent; parent = parentOf(p,parent)) parent.open = true;
  closeSheet(); closeViewer(); go({view:'page', id:p.id});
  const el = blockElOf(b.id);
  if (el) requestAnimationFrame(() => {
    el.scrollIntoView({block:'center', behavior:'instant'});
    el.classList.add('reminder-focus');
    setTimeout(() => el.classList.remove('reminder-focus'), 2300);
  });
  toast('تذكير · ' + (b.text || 'مهمة'));
}
platform.onTask(revealTask);

// ---------- Navigation ----------
const stack = [];
let route = null;
function go(r, push = true) {
  const previous = route;
  if (push && route) stack.push(route);
  if (r.view === 'page' && S.pages[r.id]?.dailyDate) { const day = S.pages[r.id].dailyDate; r = {view:'daily', day:day === localDay() ? null : day}; }
  route = r;
  if (r.view === 'page') { S.lastPage = r.id; save(); }
  closeSide(); closeSlash();
  render();
  if (appReady) playEnter(push ? 'fwd' : 'back');
  window.scrollTo(0, 0);
  if (r.view === 'settings' || r.view === 'history') {
    const previousSection = r.view === 'settings' && !r.section && previous?.view === 'settings' && previous.section;
    const target = previousSection && $('#view [data-section="'+previousSection+'"]');
    (target || $('#view h1[tabindex="-1"]'))?.focus({preventScroll:true});
  }
}
function playEnter(dir) {
  const v = $('#view');
  v.getAnimations().filter(a => a.id === 'navigation').forEach(a => a.cancel());
  if (reduceMotion.matches) return;
  const offset = dir === 'back' ? -8 : 8;
  v.animate([{opacity:.78,transform:'translateX('+offset+'px)'},{opacity:1,transform:'none'}],
    {id:'navigation',duration:170,easing:EASE});
}

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function slideOpen(el) {
  if (!el || reduceMotion.matches) return;
  el.animate([{height:'0px',opacity:.65,overflow:'hidden'},
    {height:el.scrollHeight+'px',opacity:1,overflow:'hidden'}],{duration:190,easing:EASE});
}
// Shrink to 0 (everything below glides up), then call done to re-render.
// A new line opens smoothly; a removed line folds away. Lines below glide instead of jumping.
function lineIn(el) {
  if (reduceMotion.matches) return;
  const ht = el.offsetHeight;
  el.animate([{ height: '0px', opacity: 0, overflow: 'hidden' }, { height: ht + 'px', opacity: 1, overflow: 'hidden' }], { duration: 180, easing: EASE });
}
function lineOut(el) {
  if (reduceMotion.matches) return el.remove();
  el.style.pointerEvents = 'none';
  const a = el.animate([{ height: el.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 160, easing: EASE, fill: 'forwards' });
  el.style.overflow = 'hidden';
  let gone = false; const rm = () => { if (!gone) { gone = true; el.remove(); } };
  a.onfinish = rm; setTimeout(rm, 220);
}
function slideClose(el, done) {
  if (!el || reduceMotion.matches) return done();
  el.style.overflow = 'hidden';
  const animation = el.animate([{height:el.scrollHeight+'px',opacity:1},{height:'0px',opacity:.6}],
    {duration:155,easing:EASE,fill:'forwards'});
  animation.onfinish = () => { if (el.isConnected) done(); };
}
function back() {
  if (!$('#viewer').classList.contains('hidden')) return closeViewer(), true;
  if (!$('#sheetWrap').classList.contains('hidden')) return closeSheet(), true;
  if (!$('#slash').classList.contains('hidden')) return closeSlash(), true;
  if ($('#app').classList.contains('side-open')) return closeSide(), true;
  while (stack.length) {
    const r = stack.pop();
    if (r.view !== 'page' || (S.pages[r.id] && !isInTrash(S.pages[r.id]))) { go(r, false); return true; }
  }
  return false;
}
const wideSidebar = matchMedia('(min-width: 900px)');
function syncSidebar() {
  const open = $('#app').classList.contains('side-open') && !wideSidebar.matches;
  $('#sidebar').inert = !open && !wideSidebar.matches;
  $('#main').inert = $('#fab').inert = open;
  $('#openSide').setAttribute('aria-expanded', String(open));
}
function openSide() {
  if (wideSidebar.matches || !$('#sheetWrap').classList.contains('hidden')) return;
  $('#app').classList.add('side-open'); syncSidebar();
  $('.nav-search').focus({preventScroll:true});
}
function closeSide() {
  const wasFocused = $('#app').classList.contains('side-open') && $('#sidebar').contains(document.activeElement);
  $('#app').classList.remove('side-open'); syncSidebar();
  if (wasFocused) $('#openSide').focus({preventScroll:true});
}
wideSidebar.addEventListener('change', closeSide);

// ---------- Sidebar ----------
const SHORTCUTS = [
  { view:'daily', name:'To-do Today', ic:'daily', detail:'Your daily list and unfinished tasks' },
  { view:'today', name:'Reminders', ic:'bell', detail:'Today, upcoming and overdue reminders' },
  { view:'college', name:'College', ic:'college', detail:'Weekly classes, assignments and exams' },
  { view:'inbox', name:'Inbox', ic:'archive', detail:'Files and text between your phone and PC' },
];
let shortcutPrefs = platform.localRead('aroga.shortcuts',null);
const shortcutVisible = view => shortcutPrefs?.[view] !== false;
function navButton(button, name, ic, suffix = '') {
  button.innerHTML = `<span class="nav-icon">${icon(ic)}</span><span>${name}</span>${suffix}`;
  button.onclick = () => go({ view:button.dataset.view });
}
function renderShortcuts() {
  const fragment = document.createDocumentFragment();
  for (const item of SHORTCUTS.filter(item => shortcutVisible(item.view))) {
    const button = h(`<button class="nav-item" data-view="${item.view}"></button>`);
    navButton(button, item.name, item.ic);
    fragment.append(button);
  }
  if (!fragment.childElementCount) {
    const empty = h('<button class="shortcut-empty">Choose shortcuts</button>');
    empty.onclick = shortcutSettings;
    fragment.append(empty);
  }
  $('#shortcuts').replaceChildren(fragment);
  document.querySelectorAll('.nav-item').forEach(button => {
    if (button.dataset.view === route?.view || (button.dataset.view === 'settings' && isSettingsView())) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
}
function shortcutSettings() {
  const box = h(`<div class="action-menu"><header class="action-head"><h3>Sidebar shortcuts</h3>
    <button class="icon-btn" aria-label="Close shortcuts">${icon('close')}</button></header>
    <p class="menu-note">Choose what appears above your pages. Hidden shortcuts keep their data.</p></div>`);
  $('button',box).onclick = closeSheet;
  box.append(...SHORTCUTS.map(shortcutChoice));
  const actions = h('<div class="btns"><button class="btn primary">Done</button></div>');
  $('button',actions).onclick = closeSheet; box.append(actions);
  openSheet(box);
}
function shortcutChoice(item) {
  const choice = h(`<label class="shortcut-choice"><span class="nav-icon">${icon(item.ic)}</span><span><strong>${item.name}</strong><small>${item.detail}</small></span><input type="checkbox"></label>`);
  const check = $('input',choice);
  check.checked = shortcutVisible(item.view);
  check.setAttribute('aria-label','Show ' + item.name);
  check.onchange = () => {
    (shortcutPrefs ||= {})[item.view] = check.checked;
    platform.localWrite('aroga.shortcuts',shortcutPrefs); renderShortcuts();
  };
  return choice;
}
const expanded = new Set(JSON.parse(localStorage.getItem('aroga.expanded') || '[]'));
function saveExpanded() { try { localStorage.setItem('aroga.expanded', JSON.stringify([...expanded])); } catch {} }
function renderTree() {
  const counts = new Map(), children = new Map();
  for (const id of S.order) {
    const p = S.pages[id]; if (!p || isInTrash(p)) continue;
    if (!p.dailyDate) {
      if (!children.has(p.parentId)) children.set(p.parentId,[]);
      children.get(p.parentId).push(p);
    }
    walk(p.blocks,b => { if (b.assign && b.assign !== id && !b.checked) counts.set(b.assign,(counts.get(b.assign)||0)+1); });
  }
  const build = (pid, depth) => {
    const frag = document.createDocumentFragment();
    for (const p of children.get(pid) || []) {
      const has = children.has(p.id);
      const open = expanded.has(p.id);
      const row = h(`<div class="row ${route?.view === 'page' && route.id === p.id ? 'active' : ''}" style="padding-left:${4 + depth * 14}px">
        <button class="tog ${has ? '' : 'empty'} ${open ? 'open' : ''}">▶</button>
        <button class="lbl"><span>${ico(p)}</span><span>${esc(pageTitle(p))}</span></button>
        ${counts.get(p.id) ? `<span class="badge">${counts.get(p.id)}</span>` : ''}
        <button class="add" title="Add page inside">＋</button></div>`);
      row.dataset.id = p.id;
      attachTreeDrag(row, p);
      row.querySelector('.tog').onclick = () => {
        if (expanded.has(p.id)) {
          expanded.delete(p.id); saveExpanded();
          row.querySelector('.tog').classList.remove('open');
          slideClose($(`.tree-kids[data-for="${p.id}"]`), renderTree);
        } else { expanded.add(p.id); saveExpanded(); renderTree(); slideOpen($(`.tree-kids[data-for="${p.id}"]`)); }
      };
      row.querySelector('.lbl').onclick = () => go({ view: 'page', id: p.id });
      row.querySelector('.add').onclick = () => { const c = newPage(p.id); expanded.add(p.id); saveExpanded(); go({ view: 'page', id: c.id }); focusTitle(); };
      frag.append(row);
      if (has && open) { const k = h(`<div class="tree-kids"></div>`); k.dataset.for = p.id; k.append(build(p.id, depth + 1)); frag.append(k); }
    }
    return frag;
  };
  $('#tree').replaceChildren(build(null, 0));
  const favs = S.order.map(id => S.pages[id]).filter(p => p && p.fav && !isInTrash(p));
  $('#favSection').classList.toggle('hidden', !favs.length);
  $('#favTree').replaceChildren(...favs.map(p => {
    const r = h(`<div class="row ${route?.id === p.id ? 'active' : ''}"><button class="lbl" style="padding-left:8px"><span>${ico(p)}</span><span>${esc(pageTitle(p))}</span></button></div>`);
    r.querySelector('.lbl').onclick = () => go({ view: 'page', id: p.id });
    return r;
  }));
}

// ---------- Rendering ----------
function render() {
  renderShortcuts();
  renderTree();
  inbox.setOpen(route.view === 'inbox');
  const v = $('#view');
  $('#pageMenuBtn').classList.toggle('hidden', !['page','daily'].includes(route.view));
  Hist.ui();
  $('#fab').classList.toggle('hidden', isSettingsView());
  if (route.view === 'page') {
    const p = S.pages[route.id];
    if (!p || isInTrash(p)) { route = { view: 'today' }; return render(); }
    renderPage(p);
  } else if (route.view === 'daily') renderDaily();
  else if (route.view === 'today') renderToday();
  else if (route.view === 'college') renderCollege();
  else if (route.view === 'inbox') { $('#crumbs').textContent = 'Inbox'; inbox.render(v); }
  else if (route.view === 'search') renderSearch();
  else if (route.view === 'trash') renderTrash();
  else if (route.view === 'settings') renderSettings();
  else if (route.view === 'archive') renderArchive();
  else if (route.view === 'history') renderHistory();
  else v.replaceChildren();
}

function renderCrumbs(p) {
  const chain = []; let c = p;
  while (c) { chain.unshift(c); c = S.pages[c.parentId]; }
  $('#crumbs').innerHTML = chain.map(x => `<a href="#" data-id="${x.id}">${ico(x)} ${esc(pageTitle(x))}</a>`).join(' / ');
  $('#crumbs').querySelectorAll('a').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.id !== p.id) go({ view: 'page', id: a.dataset.id }); });
}

let animToggle = null; // toggle that was just opened/closed, so only it animates
function renderPage(p) {
  Hist.flush();
  // Every sub-page should appear as a link inside its parent (fixes pages moved here from elsewhere).
  const linked = new Set(allBlocks(p).filter(b => b.type === 'page').map(b => b.pageId));
  kids(p.id).forEach(k => { if (!linked.has(k.id)) p.blocks.push(blk('page', '', { pageId: k.id })); });
  if (p.dailyDate) $('#crumbs').textContent = 'To-do Today'; else renderCrumbs(p);
  const view = $('#view');
  const draft = p.dailyDate && view.querySelector('.blocks')?.editorPage === p ? view.querySelector('.daily-compose input')?.value : '';
  const existing = view.querySelector('.blocks');
  const reuse = existing?.editorPage === p;
  const v = document.createDocumentFragment();
  if (p.dailyDate) { v.append(dailyHeader(p.dailyDate), pinnedRows(p)); }
  else {
  if (p.cover) v.append(h(`<div class="cover" style="background-image:url('${p.cover}')"></div>`));
  const icon = h(`<button class="page-icon ${p.cover ? 'small' : ''}">${ico(p)}</button>`);
  icon.onclick = () => pickPageIcon(p);
  v.append(icon);
  const title = h(`<div class="title" dir="auto" contenteditable="true" spellcheck="false"></div>`);
  title.textContent = p.title;
  title.oninput = () => { p.title = title.innerText.replace(/\n/g, ''); touch(p); renderTree(); renderCrumbs(p); };
  title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); focusBlock(p.blocks[0]?.id || addBlockAt(p, 0).id, 0); } };
  title.addEventListener('beforeinput', e => { if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); focusBlock(p.blocks[0]?.id || addBlockAt(p, 0).id, 0); } });
  v.append(title);
  }
  if (p.archive?.length) {
    const ar = h(`<button class="chip archive-chip">🗄 Archive · ${p.archive.length}</button>`);
    ar.onclick = () => go({ view: 'archive', id: p.id });
    v.append(ar);
  }
  const asg = renderAssignedSection(p);
  if (asg) v.append(asg);

  const list = reuse ? existing : h('<div class="blocks" contenteditable="true" role="textbox" aria-label="Page text" aria-multiline="true"></div>');
  if (!reuse) { list.editorPage = p; bindPageEditor(list,p); }
  const previous = reuse && !reduceMotion.matches ? new Map([...list.querySelectorAll('.block')].map(el => [el.dataset.id,el.dataset.kind])) : null;
  list.replaceChildren(); renderList(p,p.blocks,list);
  if (previous) for (const el of list.querySelectorAll('.block')) {
    if (previous.get(el.dataset.id) !== el.dataset.kind)
      el.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:180,easing:EASE});
  }
  if (reuse) {
    for (const node of [...view.children]) if (node !== list) node.remove();
    list.before(v);
  } else { v.append(list); view.replaceChildren(v); }

  if (p.dailyDate) { const form = dailyComposer(p); form.querySelector('input').value = draft || ''; view.append(form); return; }
  const add = h(`<button class="add-block">＋ Tap to write — use / for commands</button>`);
  add.onclick = () => {
    const last = p.blocks[p.blocks.length - 1];
    if (last && last.type === 'text' && !last.text) return focusBlock(last.id, 0);
    const b = addBlockAt(p, p.blocks.length); renderPage(p); focusBlock(b.id, 0);
  };
  view.append(add);
}

function isToggle(type) { return type === 'toggle' || type === 'tasktoggle'; }
function isTask(type) { return type === 'todo' || type === 'tasktoggle'; }
function checkTask(p,b,checked) {
  b.checked = checked;
  const pin = b.pinId && p.dailyPins?.find(item => item.id === b.pinId);
  if (pin) { if (checked) pin.done[p.dailyDate] = true; else delete pin.done[p.dailyDate]; }
  if (b.type === 'tasktoggle') walk(b.children || [], child => { if (isTask(child.type)) child.checked = checked; });
  if (!checked) for (let parent = parentOf(p,b); parent; parent = parentOf(p,parent)) {
    if (parent.type === 'tasktoggle') parent.checked = false;
  }
  touch(p);
}
function renderList(p, list, box) {
  let n = 0;
  list.forEach(b => { if (b.type === 'page' && (!S.pages[b.pageId] || isInTrash(S.pages[b.pageId]))) return; n = b.type === 'num' ? n + 1 : 0; box.append(renderBlock(p, b, n)); });
}

const PH = { text: 'Write something, or / for commands', h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', todo: 'To-do', bullet: 'List', num: 'List', quote: 'Quote', callout: 'Type something…', toggle: 'Toggle', tasktoggle: 'Task group' };

function renderBlock(p, b, n) {
  const el = h(`<div class="block b-${b.type}" data-id="${b.id}"></div>`);
  el.dataset.kind = b.type;
  const more = () => { const m = h(`<button class="more" aria-label="Block options">${icon('more')}</button>`); m.onmousedown = e => e.preventDefault(); m.onclick = () => blockMenu(p, b); return m; };
  const txt = () => {
    const t = h(`<div class="txt" dir="auto" data-ph="${esc(PH[b.type] || '')}"></div>`);
    t.textContent = b.text || '';
    if (!t.textContent) t.append(document.createElement('br'));
    wireText(p, b, t);
    return t;
  };

  switch (b.type) {
    case 'todo': {
      if (b.checked) el.classList.add('done');
      const c = h(`<input type="checkbox" class="chk" ${b.checked ? 'checked' : ''}>`);
      c.setAttribute('aria-label','Complete task' + (b.text ? ': ' + b.text : ''));
      c.onchange = async () => {
        checkTask(p,b,c.checked); el.classList.toggle('done', b.checked); touch(p);
        c.classList.remove('check-pulse'); void c.offsetWidth; c.classList.add('check-pulse');
        if (b.checked && !b.repeat) await cancelReminder(b);
        else if (!b.checked && b.remindAt) await scheduleReminder(p, b);
        if (parentOf(p,b)) renderPage(p);
        if (b.checked && !b.pinId) offerArchive(p, b);
      };
      el.append(c, txt());
      const pin = b.pinId && p.dailyPins?.find(item => item.id === b.pinId);
      if (pin) el.append(pinOptions(p,pin,p.dailyDate));
      if (b.remindAt) {
        const r = h(`<button class="remind ${!b.checked && !b.repeat && b.remindAt < Date.now() ? 'past' : ''}">⏰ ${fmtWhen(b.repeat ? upcoming(b) : b.remindAt)}${b.repeat ? ' ↻' : ''}</button>`);
        r.onclick = () => reminderSheet(p, b);
        el.append(r);
      }
      el.append(more());
      break;
    }
    case 'bullet': el.append(h(`<span class="bullet"></span>`), txt(), more()); break;
    case 'num': el.append(h(`<span class="num">${n}.</span>`), txt(), more()); break;
    case 'callout': {
      const e = h(`<button class="emo">${esc(b.emoji || '💡')}</button>`);
      e.onclick = () => pickEmoji(x => { b.emoji = x; touch(p); renderPage(p); });
      el.append(e, txt(), more()); break;
    }
    case 'tasktoggle': case 'toggle': {
      if (b.open) el.classList.add('open');
      const wrap = h(`<div style="flex:1;min-width:0"></div>`);
      const a = h(`<button class="arrow">▶</button>`);
      a.onclick = () => {
        const bodyOf = () => { const e = document.querySelector(`.block[data-id="${b.id}"]`); return e && [...e.querySelectorAll('.toggle-body')].find(x => x.closest('.block') === e); };
        if (b.open) { b.open = false; touch(p); el.classList.remove('open'); slideClose(bodyOf(), () => renderPage(p)); return; }
        b.open = true; animToggle = b.id; touch(p); renderPage(p); animToggle = null;
        slideOpen(bodyOf());
      };
      if (animToggle === b.id) a.classList.add(b.open ? 'spin-open' : 'spin-close');
      const row = h(`<div style="display:flex"></div>`); row.append(a);
      if (b.type === 'tasktoggle') {
        el.classList.add('b-toggle');
        const check = h('<input type="checkbox" class="chk" aria-label="Complete task group">');
        check.checked = !!b.checked;
        check.onchange = () => { checkTask(p,b,check.checked); renderPage(p); renderTree(); };
        row.append(check); row.classList.toggle('group-done',!!b.checked);
      }
      row.append(txt());
      wrap.append(row);
      if (b.open) {
        if (!b.children) b.children = [];
        const body = h(`<div class="toggle-body"></div>`);
        renderList(p, b.children, body);
        if (!b.children.length) {
          const e = h(`<button class="toggle-empty">Empty toggle. Tap to add inside (you can use / here)</button>`);
          e.onclick = () => { const nb = blk(b.type === 'tasktoggle' ? 'todo' : 'text'); b.children.push(nb); touch(p); renderPage(p); focusBlock(nb.id, 0); };
          body.append(e);
        }
        wrap.append(body);
      } else if (b.children?.length) {
        row.append(h(`<span class="toggle-count">${b.children.length}</span>`));
      }
      el.append(wrap, more()); break;
    }
    case 'movie': {
      const card = h('<div class="movie-card"><button class="movie-title"></button></div>');
      const title = card.firstChild;
      title.textContent = b.text;
      title.onclick = () => movieSearch(p,b);
      if (b.src) {
        const img = document.createElement('img'); img.src = b.src; img.alt = b.text;
        img.loading = 'lazy'; card.prepend(img);
      }
      const rate = b.rating ? ratingPill(p,b) : h('<button class="chip">Rate movie</button>');
      rate.onclick = () => ratingSheet(p,b);
      card.append(rate); el.append(card,more()); break;
    }
    case 'divider': el.append(h(`<hr>`), more()); break;
    case 'grades': el.append(gradesCard(p, b), more()); break;
    case 'score': el.append(scoreCard(p, b), more()); break;
    case 'image': {
      const col = h(`<div style="flex:1;min-width:0"></div>`);
      const img = h(`<img alt="" loading="lazy">`); img.src = b.src;
      img.onclick = () => { clearTimeout(closeViewer.timer); $('#viewer img').src = b.src; $('#viewer').classList.remove('hidden', 'closing'); };
      const cap = h(`<div class="cap txt" dir="auto" data-ph="Add a caption…"></div>`);
      cap.textContent = b.text || '';
      wireText(p,b,cap);
      col.append(img, cap);
      el.append(col, more()); break;
    }
    case 'link': {
      let host = b.url; try { host = new URL(b.url).hostname.replace(/^www\./, ''); } catch {}
      const a = h(`<a href="${esc(b.url)}" target="_blank" rel="noopener">
        <img src="https://www.google.com/s2/favicons?sz=64&domain=${esc(host)}" width="24" height="24" alt="">
        <div style="min-width:0"><div class="t">${esc(b.text || host)}</div><div class="u">${esc(b.url)}</div></div></a>`);
      $('img',a).onerror = event => event.currentTarget.replaceWith('🔗');
      if (platform.desktop) a.onclick = event => { event.preventDefault(); platform.openLink(b.url).catch(err => toast(err.message)); };
      el.append(a, more()); break;
    }
    case 'page': {
      const sp = S.pages[b.pageId];
      if (!sp || isInTrash(sp)) { el.append(h(`<span class="empty-hint">Page was deleted</span>`), more()); break; }
      const a = h(`<a href="#">${ico(sp)} ${esc(pageTitle(sp))}</a>`);
      a.onclick = e => { e.preventDefault(); go({ view: 'page', id: sp.id }); };
      el.append(a, more()); break;
    }
    default: el.append(txt(), more());
  }
  if (p.dailyDate && isTask(b.type) && b.dailyOrigin && b.dailyOrigin < p.dailyDate) {
    const origin = h(`<span class="daily-origin" contenteditable="false">${icon('history')}<time datetime="${esc(b.dailyOrigin)}">From ${esc(formatDay(b.dailyOrigin, {year:'numeric'}))}</time></span>`);
    el.classList.add('carried-task');
    el.append(origin);
  }
  if (b.rating && b.type !== 'movie') { const r = ratingPill(p, b); el.classList.add('has-rate'); const t = [...el.children].find(x => x.classList.contains('txt')); t ? t.after(r) : el.insertBefore(r, el.querySelector(':scope > .more')); }
  if (b.assign) { const c = assignChip(b); if (c) el.insertBefore(c, el.querySelector(':scope > .more')); }
  el.querySelectorAll('button, input, a, hr, img, .gc, .bullet, .num, .toggle-count, .empty-hint').forEach(control => control.contentEditable = 'false');
  attachBlockDrag(el, p, b);
  return el;
}

// ---------- Text editing ----------
function caretOffset(el) {
  const sel = getSelection(); if (!sel.rangeCount) return 0;
  const r = sel.getRangeAt(0); if (!el.contains(r.startContainer)) return 0;
  const pre = r.cloneRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}
function setCaret(el, pos) {
  (el.closest('.blocks') || el).focus({preventScroll:true});
  const sel = getSelection(), r = document.createRange();
  let left = pos, node = null;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode; if (left <= t.length) { node = t; break; } left -= t.length; }
  if (node) r.setStart(node, left); else { r.selectNodeContents(el); r.collapse(false); }
  r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
}
function focusBlock(id, pos = 0) {
  const run = () => {
    const el = document.querySelector(`.block[data-id="${id}"]`);
    const t = el && [...el.querySelectorAll('.txt')].find(x => x.closest('.block') === el);
    if (!t) return false;
    setCaret(t, pos === 'end' ? t.textContent.length : pos);
    keepInView(t);
    return true;
  };
  if (!run()) setTimeout(run, 0);
}
// Scroll gently only when the line is hidden behind the keyboard or the top bar.
function keepInView(t) {
  const r = t.getBoundingClientRect(), vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  if (r.bottom > bottom - 24) window.scrollBy({ top: r.bottom - bottom + 80, behavior: reduceMotion.matches ? 'instant' : 'smooth' });
  else if (r.top < 60) window.scrollBy({ top: r.top - 80, behavior: reduceMotion.matches ? 'instant' : 'smooth' });
}
// Holds focus while the page re-renders, so the phone keyboard stays open.
function holdKeyboard() {
  if (platform.desktop) return;
  if (document.activeElement?.matches('.blocks') || !document.activeElement?.closest?.('.txt, .title, #kbKeep')) return; // keyboard isn't open
  let k = $('#kbKeep');
  if (!k) { k = h(`<div id="kbKeep" contenteditable="true" aria-hidden="true"></div>`); document.body.append(k); }
  k.focus({ preventScroll: true });
}
const blockElOf = id => document.querySelector(`.block[data-id="${id}"]`);
function focusTitle() { setTimeout(() => { const t = $('.title'); if (t) setCaret(t, t.textContent.length); }, 0); }
function addBlockAt(p, i, type = 'text', text = '') { const b = blk(type, text); p.blocks.splice(i, 0, b); touch(p); return b; }

const MD = [
  [/^#\s$/, 'h1'], [/^##\s$/, 'h2'], [/^###\s$/, 'h3'], [/^\[\]\s$|^\[ \]\s$/, 'todo'],
  [/^[-*]\s$/, 'bullet'], [/^1[.)]\s$/, 'num'], [/^>\s$/, 'quote'], [/^---$/, 'divider'], [/^!\s$/, 'callout']
];

function selectedLine() {
  const node = getSelection()?.focusNode;
  return (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.txt');
}
function bindPageEditor(editor,p) {
  const lines = () => [...editor.querySelectorAll('.txt')];
  function selectionParts() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return [];
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return [];
    return lines().filter(el => range.intersectsNode(el)).map(el => {
      const part = document.createRange(); part.selectNodeContents(el);
      if (el.contains(range.startContainer)) part.setStart(range.startContainer,range.startOffset);
      if (el.contains(range.endContainer)) part.setEnd(range.endContainer,range.endOffset);
      const before = part.cloneRange(); before.selectNodeContents(el); before.setEnd(part.startContainer,part.startOffset);
      const start = before.toString().length;
      return {b:findBlock(p,el.closest('.block').dataset.id), start, end:start+part.toString().length, text:part.toString()};
    });
  }
  function replaceParts(parts, value) {
    const first = parts[0], last = parts[parts.length-1];
    const full = parts.length === lines().length && parts.every(x => x.start === 0 && x.end === x.b.text.length);
    if (full && !value) {
      for (const {b} of parts.reverse()) {
        if (['text','todo','bullet','num','h1','h2','h3','callout','quote'].includes(b.type)) {
          if (b.remindAt) cancelReminder(b);
          removeBlock(p,b);
        } else b.text = '';
      }
      const blank = p.blocks.find(x => x.type === 'text' && !x.text) || addBlockAt(p,p.blocks.length);
      touch(p); renderPage(p); focusBlock(blank.id); closeSlash(); return;
    }
    const suffix = last.b.text.slice(last.end);
    first.b.text = first.b.text.slice(0,first.start) + value;
    for (const part of parts.slice(1)) {
      const b = part.b;
      if (b.type === 'text' && !b.assign && !b.rating) {
        if (part === last) first.b.text += suffix;
        removeBlock(p,b);
      } else b.text = part === last ? suffix : '';
    }
    touch(p); renderPage(p); focusBlock(first.b.id,first.start+value.length); closeSlash();
  }
  const markRow = () => {
    const row = selectedLine()?.closest('.block');
    editor.querySelector('.editing-row')?.classList.remove('editing-row');
    if (row && editor.contains(row)) row.classList.add('editing-row');
  };
  editor.addEventListener('pointerup',markRow);
  editor.addEventListener('keyup',markRow);
  editor.addEventListener('click',markRow);
  const controls = e => e.target.closest('input,textarea,button,select,a');
  for (const type of ['keydown','beforeinput','input','paste','copy','cut']) {
    editor.addEventListener(type,e => {
      if (controls(e)) return;
      if (type === 'keydown' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        const all = lines(); if (!all.length) return;
        e.preventDefault(); const range = document.createRange();
        range.setStart(all[0],0); range.setEnd(all.at(-1),all.at(-1).childNodes.length);
        getSelection().removeAllRanges(); getSelection().addRange(range); return;
      }
      const parts = selectionParts();
      if (parts.length && (type === 'copy' || type === 'cut')) {
        e.preventDefault(); e.clipboardData.setData('text/plain',parts.map(part => part.text).join('\n'));
        if (type === 'cut') replaceParts(parts,''); return;
      }
      if (parts.length > 1) {
        if (type === 'keydown') return;
        if (type === 'beforeinput' || type === 'paste') {
          e.preventDefault();
          if (type === 'paste') replaceParts(parts,e.clipboardData.getData('text/plain'));
          else if (e.inputType.startsWith('delete')) replaceParts(parts,'');
          else if (e.inputType.startsWith('insert')) replaceParts(parts,e.data ?? (e.inputType === 'insertParagraph' ? '\n' : ''));
          return;
        }
      }
      if (e.target !== editor) return;
      const line = selectedLine();
      if (!line || !editor.contains(line)) { if (type === 'beforeinput') e.preventDefault(); return; }
      line.editorHandlers?.[type]?.(e);
    },true);
  }
}
function wireText(p, b, t) {
  t.editorHandlers = {};
  const on = (type,fn) => { t.editorHandlers[type] = fn; t.addEventListener(type,fn); };
  on('input', () => {
    b.text = t.innerText.replace(/\n$/, '');
    touch(p);
    // Markdown shortcuts like "# ", "[] ", "- "
    for (const [re, type] of MD) {
      if (re.test(b.text) && b.type !== type) { b.text = ''; return turnInto(p, b, type); }
    }
    // Slash commands
    const m = b.text.match(/(?:^|\s)\/([\p{L}\d ]{0,20})$/u);
    if (m) openSlash(p, b, t, m[1]); else closeSlash();
  });
  const onEnter = (e) => {
    if (slashOpen()) { e.preventDefault(); return slashPick(); }
    e.preventDefault();
    const pos = caretOffset(t), full = t.innerText.replace(/\n$/, '');
    const listy = ['todo', 'bullet', 'num'].includes(b.type);
    if (listy && !full) return turnInto(p, b, 'text');
    if (!full && b.type === 'text' && parentOf(p, b)) return outdent(p, b);
    if (isToggle(b.type) && full && pos >= full.length) {
      // Enter at the end of a toggle title starts typing inside it.
      b.open = true; b.children = b.children || [];
      const nb = blk(b.type === 'tasktoggle' ? 'todo' : 'text'); b.children.unshift(nb); touch(p); holdKeyboard(); renderPage(p); return focusBlock(nb.id, 0);
    }
    b.text = full.slice(0, pos);
    const nb = addAfter(p, b, listy ? b.type : 'text', full.slice(pos));
    const cur = blockElOf(b.id);
    if (cur && b.type !== 'num') {
      t.textContent = b.text;
      const ne = renderBlock(p, nb, 0);
      cur.after(ne);
      focusBlock(nb.id, 0);
      lineIn(ne);
      return;
    }
    holdKeyboard(); renderPage(p); focusBlock(nb.id, 0);
  };
  const onBackspace = (e) => {
    if (caretOffset(t) !== 0 || getSelection().toString()) return false;
    e.preventDefault();
    if (b.type !== 'text') { turnInto(p, b, 'text', 0); return true; }
    const L = listOf(p, b), i = L.indexOf(b);
    if (i === 0) { if (parentOf(p, b)) outdent(p, b); return true; }
    const prev = L[i - 1];
    if (['page','grades','score','movie'].includes(prev.type)) {
      const earlier = [...t.closest('.blocks').querySelectorAll('.txt')];
      const before = earlier[earlier.indexOf(t)-1]; if (before) setCaret(before,before.textContent.length);
      return true;
    }
    if (['divider', 'image', 'link'].includes(prev.type)) {
      L.splice(i - 1, 1); touch(p); holdKeyboard(); renderPage(p); focusBlock(b.id, 0); return true;
    }
    if (isToggle(prev.type) && prev.open) {
      // Backspace right below an open toggle moves this line inside it.
      L.splice(i, 1); prev.children = prev.children || []; prev.children.push(b); touch(p); holdKeyboard(); renderPage(p); focusBlock(b.id, 0); return true;
    }
    const at = (prev.text || '').length;
    prev.text = (prev.text || '') + (b.text || '');
    L.splice(i, 1); touch(p);
    const pe = blockElOf(prev.id), ce = blockElOf(b.id);
    const pt = pe && [...pe.querySelectorAll('.txt')].find(x => x.closest('.block') === pe);
    if (pt && ce && b.type === 'text' && !pe.querySelector('.toggle-body')) {
      pt.textContent = prev.text;
      focusBlock(prev.id, at);
      ce.remove();
      return true;
    }
    holdKeyboard(); renderPage(p); focusBlock(prev.id, at);
    return true;
  };
  on('keydown', e => {
    if (slashOpen() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); return slashMove(e.key === 'ArrowDown' ? 1 : -1); }
    if (e.key === 'Enter' && !e.shiftKey) return onEnter(e);
    if (e.key === 'Backspace') return onBackspace(e);
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const all = [...document.querySelectorAll('#view .blocks .txt')];
      const nxt = all[all.indexOf(t) + (e.key === 'ArrowUp' ? -1 : 1)];
      const off = caretOffset(t);
      if (nxt && ((e.key === 'ArrowUp' && off === 0) || (e.key === 'ArrowDown' && off === t.textContent.length))) {
        e.preventDefault(); setCaret(nxt, e.key === 'ArrowUp' ? nxt.textContent.length : 0);
      }
    }
  });
  // Android soft keyboards often skip keydown, so handle beforeinput as well.
  on('beforeinput', e => {
    if (e.inputType === 'insertParagraph') onEnter(e);
    else if (e.inputType === 'deleteContentBackward') onBackspace(e);
  });
  on('paste', async e => {
    const cd = e.clipboardData;
    if (!cd) return;
    const image = Array.from(cd.files || []).find(f => f.type.startsWith('image/')) ||
      Array.from(cd.items || []).find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
    if (image) {
      e.preventDefault();
      try { window.arogaPasteImage([p.id,b.id], await shrinkImage(image)); }
      catch { toast('Could not paste this image'); }
      return;
    }
    const text = cd.getData('text/plain');
    e.preventDefault();
    if (/^https?:\/\/\S+$/.test(text.trim()) && !b.text) {
      b.type = 'link'; b.url = text.trim(); b.text = ''; touch(p); renderPage(p); return;
    }
    if (/[\r\n]/.test(text)) {
      const selection = getSelection();
      if (!selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (!t.contains(range.startContainer) || !t.contains(range.endContainer)) return;
      const start = caretOffset(t);
      const end = start + range.toString().length;
      const value = text.replace(/\r\n?/g, '\n');
      // Inserting multiline text into the shared editable root can create flex siblings.
      b.text = t.textContent.slice(0, start) + value + t.textContent.slice(end);
      t.textContent = b.text;
      touch(p);
      closeSlash();
      setCaret(t, start + value.length);
      return;
    }
    document.execCommand('insertText', false, text);
  });
  on('blur', () => setTimeout(() => { if (!document.activeElement?.closest?.('#slash')) closeSlash(); }, 150));
}

function turnInto(p, b, type, caret = 'end') {
  holdKeyboard();
  closeSlash();
  if (type === 'divider') {
    if (b.remindAt) { cancelReminder(b); b.remindAt = null; }
    b.type = 'divider'; b.text = '';
    const L = listOf(p, b), next = L[L.indexOf(b) + 1];
    const nb = next && next.type === 'text' && !next.text ? next : addAfter(p, b);
    touch(p); renderPage(p); return focusBlock(nb.id, 0);
  }
  if (!isTask(type) && b.remindAt) { cancelReminder(b); b.remindAt = null; }
  if (isToggle(type)) { b.children = b.children || []; b.open = true; }
  if (isToggle(b.type) && !isToggle(type) && b.children?.length) {
    // Turning a toggle into something else keeps what was inside, right below it.
    const L = listOf(p, b); L.splice(L.indexOf(b) + 1, 0, ...b.children); b.children = [];
  }
  b.type = type; touch(p); renderPage(p); focusBlock(b.id, caret);
}
// Move a block out of its toggle, to just below the toggle.
function outdent(p, b) {
  holdKeyboard();
  const par = parentOf(p, b); if (!par) return;
  const L = listOf(p, b); L.splice(L.indexOf(b), 1);
  const PL = listOf(p, par); PL.splice(PL.indexOf(par) + 1, 0, b);
  touch(p); renderPage(p); focusBlock(b.id, 0);
}

// ---------- Slash command menu ----------
const CMDS = [
  { g: 'Media', k: 'movie', ic: '🎬', name: 'Movie', d: 'Movie poster and personal rating', kw: 'movie film cinema فيلم' },
  { g: 'Basic', k: 'text', ic: 'Aa', name: 'Text', d: 'Plain text', kw: 'text paragraph plain' },
  { g: 'Basic', k: 'h1', ic: 'H1', name: 'Heading 1', d: 'Big section heading', kw: 'heading title h1' },
  { g: 'Basic', k: 'h2', ic: 'H2', name: 'Heading 2', d: 'Medium heading', kw: 'heading h2 subtitle' },
  { g: 'Basic', k: 'h3', ic: 'H3', name: 'Heading 3', d: 'Small heading', kw: 'heading h3' },
  { g: 'Basic', k: 'todo', ic: '☑', name: 'To-do', d: 'Track a task', kw: 'todo task check box' },
  { g: 'Basic', k: 'bullet', ic: '•', name: 'Bulleted list', d: 'Simple list', kw: 'bullet list ul' },
  { g: 'Basic', k: 'num', ic: '1.', name: 'Numbered list', d: 'Ordered list', kw: 'number list ol' },
  { g: 'Basic', k: 'tasktoggle', ic: '☑', name: 'To-do toggle', d: 'Expandable checklist', kw: 'todo toggle to do list task group checklist قائمة مهام' },
  { g: 'Basic', k: 'toggle', ic: '▶', name: 'Toggle', d: 'Hide content inside', kw: 'toggle collapse fold' },
  { g: 'Basic', k: 'quote', ic: '❝', name: 'Quote', d: 'Capture a quote', kw: 'quote' },
  { g: 'Basic', k: 'callout', ic: '💡', name: 'Callout', d: 'Make text stand out', kw: 'callout note info' },
  { g: 'Basic', k: 'divider', ic: '—', name: 'Divider', d: 'Separate sections', kw: 'divider line hr' },
  { g: 'Media', k: 'image', ic: '🖼', name: 'Image', d: 'Upload from phone', kw: 'image photo picture upload' },
  { g: 'Media', k: 'link', ic: '🔗', name: 'Link', d: 'Save a web link', kw: 'link url bookmark web' },
  { g: 'Organize', k: 'page', ic: '📄', name: 'Page', d: 'Page inside this page', kw: 'page sub folder' },
  { g: 'Organize', k: 'inbox', ic: '🗄', name: 'Inbox', d: 'Send files or text to your other device', kw: 'inbox file transfer إرسال' },
  { g: 'Organize', k: 'remind', ic: '⏰', name: 'Remind me', d: 'Task with a reminder', kw: 'remind reminder date time notify' },
  { g: 'Organize', k: 'alarm', ic: '⏰', name: 'Alarm', d: 'Ring at a chosen time', kw: 'alarm clock منبه' },
  { g: 'College', k: 'grades', ic: '🎓', name: 'Course grades', d: 'Quizzes, midterm, final + what you need', kw: 'grades grade degree degrees marks mark darajat درجات درجة quiz mid midterm final exam college course university gpa' },
  { g: 'College', k: 'score', ic: '⭐', name: 'Score', d: 'Small rating next to the text, e.g. 9/10', kw: 'score rate rating mood percent percentage mark تقييم نسبة علامة' },
  { g: 'College', k: 'scorecard', ic: '💯', name: 'Score card', d: 'Exam result as a big card', kw: 'score card result exam test big نتيجة' },
  { g: 'Organize', k: 'today', ic: '📅', name: 'Date: today', d: 'Insert today\'s date', kw: 'date today now' },
];
let slashCtx = null;
const slashOpen = () => !$('#slash').classList.contains('hidden');
function openSlash(p, b, t, q) {
  q = q.trim().toLowerCase();
  const items = CMDS.filter(c => !q || c.name.toLowerCase().includes(q) || c.kw.includes(q) || c.k.includes(q));
  const groups = ['Basic','Organize','Media','College'];
  items.sort((a,b) => Number(b.k === q) - Number(a.k === q) || groups.indexOf(a.g) - groups.indexOf(b.g));
  if (!items.length) return closeSlash();
  slashCtx = { p, b, t, q, items, sel: 0 };
  const m = $('#slash');
  const names = {Basic:'Writing & lists', Organize:'Pages & reminders', Media:'Media & links', College:'Grades & scores'};
  let html = '<div class="slash-heading" role="presentation">Insert block</div>', g = '';
  items.forEach((c, i) => {
    if (c.g !== g) { g = c.g; html += `<div class="grp" role="presentation">${names[g]}</div>`; }
    html += `<button class="mi ${i === 0 ? 'sel' : ''}" id="slash-option-${i}" data-i="${i}" role="option" aria-selected="${i === 0}" tabindex="-1">
      <span class="ic" aria-hidden="true">${menuIcon(c.ic)}</span><span class="menu-copy">${esc(c.name)}<small>${esc(c.d)}</small></span></button>`;
  });
  m.innerHTML = html;
  m.querySelectorAll('.mi').forEach(x => { x.onmousedown = e => e.preventDefault(); x.onclick = () => { slashCtx.sel = +x.dataset.i; slashPick(); }; });
  m.classList.remove('hidden');
  const editor = t.closest('.blocks');
  editor?.setAttribute('aria-controls','slash');
  editor?.setAttribute('aria-activedescendant','slash-option-0');
  // Position under the caret, flipping above if there's no room (keyboard on phones).
  const r = (getSelection().rangeCount && getSelection().getRangeAt(0).getBoundingClientRect()) || t.getBoundingClientRect();
  const rect = r.height ? r : t.getBoundingClientRect();
  const vh = window.visualViewport ? window.visualViewport.height : innerHeight;
  const mh = Math.min(m.offsetHeight, m.scrollHeight);
  let top = rect.bottom + 6;
  if (top + mh > vh - 8) top = Math.max(8, rect.top - mh - 6);
  m.style.top = top + 'px';
  m.style.left = Math.max(8, Math.min(rect.left, innerWidth - m.offsetWidth - 8)) + 'px';
}
function closeSlash() {
  const editor = slashCtx?.t.closest('.blocks');
  editor?.removeAttribute('aria-activedescendant');
  editor?.removeAttribute('aria-controls');
  $('#slash').classList.add('hidden'); slashCtx = null;
}
function slashMove(d) {
  const c = slashCtx; c.sel = (c.sel + d + c.items.length) % c.items.length;
  $('#slash').querySelectorAll('.mi').forEach((x, i) => {
    x.classList.toggle('sel', i === c.sel);
    x.setAttribute('aria-selected',String(i === c.sel));
  });
  c.t.closest('.blocks')?.setAttribute('aria-activedescendant','slash-option-' + c.sel);
  $('#slash .mi.sel').scrollIntoView({ block: 'nearest' });
}
function slashPick() {
  const { p, b, items, sel } = slashCtx;
  const cmd = items[sel];
  b.text = b.text.replace(/\/[\p{L}\d ]{0,20}$/u, '').replace(/\s$/, '');
  closeSlash();
  runCommand(p, b, cmd.k);
}
function runCommand(p, b, k) {
  switch (k) {
    case 'inbox': {
      if (!b.text && b.type === 'text') removeBlock(p,b);
      touch(p);
      return go({view:'inbox'});
    }
    case 'movie': return movieSearch(p,b);
    case 'image': return pickImage(src => setImage(p, b, src));
    case 'link': return linkSheet(p, b);
    case 'page': {
      const sp = newPage(p.id); expanded.add(p.id); saveExpanded();
      const nb = b.text ? addAfter(p, b, 'page') : b;
      nb.type = 'page'; nb.pageId = sp.id; nb.text = ''; touch(p);
      go({ view: 'page', id: sp.id }); return focusTitle();
    }
    case 'alarm': case 'remind': renderPage(p); return reminderSheet(p, b, k === 'alarm');
    case 'grades': {
      b.type = 'grades'; b.course = b.text || ''; b.text = '';
      b.items = defaultGradeItems(); b.target = 90;
      const nb = addAfter(p, b); touch(p); renderPage(p); return blockElOf(b.id)?.querySelector('.gc-course')?.focus();
    }
    case 'score': touch(p); renderPage(p); return ratingSheet(p, b);
    case 'scorecard': {
      b.type = 'score'; b.scoreTitle = b.text || ''; b.text = ''; b.score = null; b.max = 10;
      touch(p); renderPage(p); return scoreSheet(p, b, true);
    }
    case 'today': {
      b.text = (b.text ? b.text + ' ' : '') + new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      touch(p); renderPage(p); return focusBlock(b.id, 'end');
    }
    default: return turnInto(p, b, k);
  }
}

// ---------- Images ----------
let imageRequest = null;
function pickImage(cb, decode = shrinkImage) {
  imageRequest = {cb,decode};
  const input = $('#fileInput'); input.value = ''; input.click();
}
$('#fileInput').oncancel = () => { imageRequest = null; };
$('#fileInput').onchange = async e => {
  const file = e.target.files[0], request = imageRequest;
  imageRequest = null;
  if (!file || !request) return;
  try { request.cb(await request.decode(file)); } catch { toast('Could not load image'); }
};
function shrinkImage(file, max = 1400) {
  // Resize so photos don't fill up storage.
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = e => { URL.revokeObjectURL(url); rej(e); }; img.src = url;
  });
}
window.arogaPasteTarget = () => {
  const el = document.activeElement?.closest('#view .block .txt') || (document.activeElement?.matches('.blocks') ? selectedLine() : null);
  const id = el?.closest('.block')?.dataset.id;
  return ['daily','page'].includes(route?.view) && id ? [route.id,id] : null;
};
window.arogaPasteImage = (target,src) => {
  if (!src) return toast('Could not paste this image');
  if (!Array.isArray(target)) return;
  const p = S.pages[target[0]], b = p && findBlock(p,target[1]);
  if (!b || isInTrash(p) || !['daily','page'].includes(route.view) || route.id !== p.id) return;
  setImage(p,b,src);
};
function setImage(p, b, src) {
  const target = (b.type === 'text' && !b.text) ? b : addAfter(p, b);
  target.type = 'image'; target.src = src; target.text = '';
  const nb = addAfter(p, target);
  touch(p); renderPage(p); focusBlock(nb.id, 0);
}

// ---------- Sheets ----------
let sheetTrigger;
function openSheet(node) {
  const w = $('#sheetWrap'), sheet = $('#sheet');
  clearTimeout(closeSheet._t);
  const swap = !w.classList.contains('hidden');
  if (!swap) sheetTrigger = document.activeElement;
  w.classList.remove('closing', 'hidden');
  sheet.replaceChildren(node); sheet.scrollTop = 0;
  const title = $('h3',node);
  if (title) { title.id ||= 'sheetTitle'; sheet.setAttribute('aria-labelledby',title.id); }
  else sheet.removeAttribute('aria-labelledby');
  sheet.setAttribute('aria-label',title ? title.textContent : 'Options');
  $('#app').inert = true;
  sheet.focus({preventScroll:true});
  if (swap) { node.classList.add('swap-in'); }
}
function closeSheet() {
  const w = $('#sheetWrap');
  if (w.classList.contains('hidden') || w.classList.contains('closing')) return;
  w.classList.add('closing');
  $('#app').inert = false;
  clearTimeout(closeSheet._t);
  closeSheet._t = setTimeout(() => {
    if (w.contains(document.activeElement) || document.activeElement === document.body) {
      if (sheetTrigger?.isConnected && !sheetTrigger.closest('[inert]')) sheetTrigger.focus({preventScroll:true});
      else if (isSettingsView()) $('#view h1[tabindex="-1"]')?.focus({preventScroll:true});
    }
    w.classList.add('hidden'); w.classList.remove('closing');
  }, reduceMotion.matches ? 0 : 170);
}
$('#sheetWrap').onclick = e => { if (e.target.id === 'sheetWrap') closeSheet(); };
$('#sheet').onkeydown = e => {
  if (e.key !== 'Tab') return;
  const controls = [...$('#sheet').querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')]
    .filter(control => control.tabIndex >= 0 && !control.disabled && control.getClientRects().length);
  const first = controls[0], last = controls.at(-1);
  if (!first || (e.shiftKey && (e.target === first || e.target === $('#sheet'))) || (!e.shiftKey && e.target === last)) {
    e.preventDefault(); (e.shiftKey ? last : first)?.focus();
  }
};
const MENU_ICONS = {
  '📌':'pin','⏰':'bell','🔔':'bell','➜':'arrow','✖':'close','⭐':'star','★':'star','☆':'star',
  '✏️':'edit','🖼':'image','🔁':'repeat','🗄':'archive','⬆️':'up','⬇️':'down','⇤':'back',
  '📂':'folder','⧉':'copy','🗑':'trash','😀':'smile','📄':'page','📑':'page','✅':'check','⬜':'daily',
  '⚙️':'settings','🕘':'history','🔍':'search','🎓':'college','☑':'daily','🔗':'link','📅':'date',
  '🎬':'movie','•':'list','📋':'list'
};
const menuIcon = value => MENU_ICONS[value] ? icon(MENU_ICONS[value]) : value || icon('more');
function menu(title, items, {hint = '', backTo = null} = {}) {
  const box = h(`<div class="action-menu"><header class="action-head">
    ${backTo ? `<button class="icon-btn action-back" aria-label="Back">${icon('left')}</button>` : ''}
    <h3>${esc(title)}</h3><button class="icon-btn action-close" aria-label="Close options">${icon('close')}</button></header>
    ${hint ? `<p class="menu-note">${esc(hint)}</p>` : ''}</div>`);
  $('.action-close',box).onclick = closeSheet;
  if (backTo) $('.action-back',box).onclick = backTo;
  let group;
  items.forEach(it => {
    if (it.group && it.group !== group) { group = it.group; box.append(h(`<h4 class="menu-group">${esc(group)}</h4>`)); }
    const b = h(`<button class="mi ${it.danger ? 'danger' : ''}"><span class="ic" aria-hidden="true">${menuIcon(it.ic)}</span>
      <span class="menu-copy">${esc(it.label)}${it.detail ? `<small>${esc(it.detail)}</small>` : ''}</span>${it.next ? `<span class="menu-next">${icon('right')}</span>` : ''}</button>`);
    b.onclick = () => { closeSheet(); it.fn(); };
    box.append(b);
  });
  openSheet(box);
}

function linkSheet(p, b) {
  const box = h(`<div><h3>🔗 Add a link</h3>
    <label class="field"><span>URL</span><input type="url" id="lu" placeholder="https://…" value="${esc(b.url || '')}"></label>
    <label class="field"><span>Title (optional)</span><input id="lt" placeholder="My link" value="${esc(b.type === 'link' ? b.text : '')}"></label>
    <div class="btns"><button class="btn" id="lc">Cancel</button><button class="btn primary" id="ls">Save</button></div></div>`);
  box.querySelector('#lc').onclick = closeSheet;
  box.querySelector('#ls').onclick = () => {
    let u = box.querySelector('#lu').value.trim(); if (!u) return;
    if (!/^[a-z][\w+.-]*:/i.test(u)) u = 'https://' + u;
    try { const url = new URL(u); if (!['https:','http:'].includes(url.protocol)) throw Error(); u = url.href; }
    catch { return toast('Enter a valid http or https link'); }
    const target = (b.type === 'link' || (b.type === 'text' && !b.text)) ? b : addAfter(p, b);
    target.type = 'link'; target.url = u; target.text = box.querySelector('#lt').value.trim();
    touch(p); closeSheet(); renderPage(p);
  };
  openSheet(box);
  setTimeout(() => box.querySelector('#lu').focus(), 100);
}

// Reminder picker: wheels for day / hour / minute (like phone alarm apps) and a live
// "reminds you in …" line so you never have to calculate.
function untilText(ts) {
  let ms = ts - Date.now();
  if (ms < 0) return '⚠️ This time has already passed';
  const min = Math.ceil(ms / 6e4);
  if (min < 1) return 'Reminds you in less than a minute';
  const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), mm = min % 60;
  const parts = [];
  if (d) parts.push(d + (d === 1 ? ' day' : ' days'));
  if (hh) parts.push(hh + (hh === 1 ? ' hour' : ' hours'));
  if (mm && d < 2) parts.push(mm + ' min');
  return 'Reminds you in ' + parts.join(' ');
}
const USE_12H = /am|pm/i.test(new Date(2020, 0, 1, 13).toLocaleTimeString());
function wheel(items, index, onChange) {
  // items: [{ label }]; a scroll-snapping column, the middle row is the chosen one.
  const ROW = 40;
  const col = h(`<div class="wheel"><div class="wheel-pad"></div>${items.map(i => `<div class="wheel-item">${esc(i.label)}</div>`).join('')}<div class="wheel-pad"></div></div>`);
  const options = [...col.querySelectorAll('.wheel-item')];
  let cur = index, t, selected;
  const mark = () => { selected?.classList.remove('on'); selected = options[cur]; selected?.classList.add('on'); };
  col.addEventListener('scroll', () => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(col.scrollTop / ROW)));
    if (i !== cur) { cur = i; mark(); onChange(i); }
    clearTimeout(t); t = setTimeout(() => { if (Math.abs(col.scrollTop - cur * ROW) > 1) col.scrollTo({ top: cur * ROW, behavior: reduceMotion.matches ? 'instant' : 'smooth' }); }, 120);
  }, { passive: true });
  options.forEach((x,i) => x.onclick = () => { col.setTo(i); onChange(i); });
  col.setTo = i => {
    clearTimeout(t); cur = i; mark();
    col.scrollTo({top:i*ROW,behavior:'instant'});
  };
  requestAnimationFrame(() => col.setTo(cur));
  mark();
  return col;
}
function reminderSheet(p, b, alarm = !!b.alarm, commitNew = null) {
  const startOfDay = (x) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d; };
  let when = new Date(b.remindAt || (() => { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); return +d; })());
  let repeat = b.repeat || '';
  let sound = b.alarmSound || null;
  const today0 = startOfDay(Date.now());
  const DAYS = 366;
  const dayItems = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(today0); d.setDate(d.getDate() + i);
    return { label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), d };
  });
  const hourItems = USE_12H ? Array.from({ length: 12 }, (_, i) => ({ label: String(i === 0 ? 12 : i) })) : Array.from({ length: 24 }, (_, i) => ({ label: String(i).padStart(2, '0') }));
  const minItems = Array.from({ length: 60 }, (_, i) => ({ label: String(i).padStart(2, '0') }));
  const ampmItems = [{ label: 'AM' }, { label: 'PM' }];

  const box = h(`<div class="rem">
    <div class="rem-top"><button class="rem-x">Cancel</button><b>${alarm ? '⏰ Alarm' : '⏰ Reminder'}</b><button class="rem-ok">Done</button></div>
    <input class="rem-task" placeholder="What should I remind you?" value="${esc(b.text || '')}">
    <label class="rem-time">Time <input type="time" class="exact-time"></label>
    ${alarm && platform.hasAlarmPicker ? '<button type="button" class="alarm-tone chip"></button>' : ''}
    <div class="rem-when"><div class="rem-date"></div><div class="rem-left"></div></div>
    <div class="wheels"><div class="wheel-band"></div></div>
    <div class="rem-quick">
      <button data-q="10m">+10 min</button><button data-q="1h">+1 hour</button><button data-q="3h">+3 hours</button>
      <button data-q="tonight">Tonight 8 PM</button><button data-q="tomorrow">Tomorrow 9 AM</button><button data-q="week">Next week</button>
    </div>
    <div class="seg"><button data-r="">Once</button><button data-r="daily">Every day</button><button data-r="weekly">Every week</button></div>
    ${b.remindAt ? '<button class="rem-remove">Remove reminder</button>' : ''}
  </div>`);
  const tone = box.querySelector('.alarm-tone');
  if (tone) {
    const label = () => { tone.textContent = '♪ ' + (sound?.name || 'Default alarm sound'); };
    label();
    tone.onclick = async () => {
      try {
        const choice = await platform.pickAlarmSound(sound?.uri || '');
        if (choice.chosen) { sound = choice.uri ? {uri:choice.uri,name:choice.name} : null; label(); }
      } catch (e) { toast('Sound picker unavailable'); }
    };
  }
  const W = box.querySelector('.wheels');
  const idx = () => {
    const di = Math.max(0, Math.min(DAYS - 1, Math.round((startOfDay(when) - today0) / 864e5)));
    const H = when.getHours();
    return { di, hi: USE_12H ? H % 12 : H, mi: when.getMinutes(), ai: H >= 12 ? 1 : 0 };
  };
  let sel = idx();
  const compose = () => {
    const d = new Date(dayItems[sel.di].d);
    const H = USE_12H ? (sel.hi % 12) + (sel.ai ? 12 : 0) : sel.hi;
    d.setHours(H, sel.mi, 0, 0); when = d; show();
  };
  const show = () => {
    box.querySelector('.exact-time').value = String(when.getHours()).padStart(2,'0') + ':' + String(when.getMinutes()).padStart(2,'0');
    box.querySelector('.rem-date').textContent = when.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + ' · ' + when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const left = box.querySelector('.rem-left');
    left.textContent = repeat === 'daily' ? '↻ Every day at ' + when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · next: ' + untilText(nextRepeat()).replace('Reminds you in ', 'in ')
      : repeat === 'weekly' ? '↻ Every ' + when.toLocaleDateString([], { weekday: 'long' }) + ' · next: ' + untilText(nextRepeat()).replace('Reminds you in ', 'in ')
      : untilText(+when);
    left.classList.toggle('past', !repeat && +when < Date.now());
  };
  const nextRepeat = () => {
    let t = +when; const step = repeat === 'weekly' ? 7 * 864e5 : 864e5;
    while (t < Date.now()) t += step;
    return t;
  };
  const wd = wheel(dayItems, sel.di, i => { sel.di = i; compose(); });
  const wh = wheel(hourItems, sel.hi, i => { sel.hi = i; compose(); });
  const wm = wheel(minItems, sel.mi, i => { sel.mi = i; compose(); });
  wd.classList.add('wide'); W.append(wd, wh, h('<div class="wheel-colon">:</div>'), wm);
  let wa; if (USE_12H) { wa = wheel(ampmItems, sel.ai, i => { sel.ai = i; compose(); }); W.append(wa); }
  const jump = (d) => {
    when = d; sel = idx();
    wd.setTo(sel.di); wh.setTo(sel.hi); wm.setTo(sel.mi); if (wa) wa.setTo(sel.ai);
    show();
  };
  box.querySelectorAll('[data-q]').forEach(c => c.onclick = () => {
    const d = new Date(), q = c.dataset.q;
    if (q === '10m') d.setTime(Date.now() + 6e5);
    if (q === '1h') d.setTime(Date.now() + 36e5);
    if (q === '3h') d.setTime(Date.now() + 3 * 36e5);
    if (q === 'tonight') d.setHours(20, 0, 0, 0);
    if (q === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
    if (q === 'week') { d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); }
    d.setSeconds(0, 0); jump(d);
  });
  box.querySelector('.exact-time').onchange = e => { if (!e.target.value) return; const [hours, minutes] = e.target.value.split(':').map(Number); const d = new Date(when); d.setHours(hours, minutes, 0, 0); jump(d); };
  const segs = box.querySelectorAll('.seg button');
  const markSeg = () => segs.forEach(x => x.classList.toggle('on', x.dataset.r === repeat));
  segs.forEach(x => x.onclick = () => { repeat = x.dataset.r; markSeg(); show(); });
  markSeg(); show();
  const tick = setInterval(() => { if (!document.body.contains(box)) clearInterval(tick); else show(); }, 30000);
  box.querySelector('.rem-x').onclick = closeSheet;
  const rm = box.querySelector('.rem-remove');
  if (rm) rm.onclick = async () => { await cancelReminder(b); b.remindAt = null; b.repeat = ''; touch(p); closeSheet(); render(); };
  const done = box.querySelector('.rem-ok');
  done.onclick = async () => {
    if (done.disabled) return;
    done.disabled = true;
    try {
    if (+when <= Date.now()) return toast('Pick a time in the future');
    if ((platform.android || platform.desktop) && !(await ensureNotifPermission())) return toast('Enable notifications to save this reminder');
    if (!platform.android && !platform.desktop) await platform.requestNotificationPermission();
    if (alarm && platform.android && (await platform.requestNotificationPermission(true)).exact === false)
      return toast('Enable Alarms & reminders, then tap Done');
    if (!box.isConnected || $('#sheetWrap').matches('.closing,.hidden')) return;
    if (commitNew) p = commitNew(b);
    b.alarm = alarm; b.alarmSound = alarm ? sound : null;
    if (!isTask(b.type)) b.type = 'todo'; b.text = box.querySelector('.rem-task').value; b.remindAt = +when;
    b.repeat = repeat; b.checked = false;
    touch(p); closeSheet(); render();
    try { await scheduleReminder(p, b); } catch (err) { return toast(err.message); }
    toast('⏰ ' + untilText(repeat ? nextRepeat() : +when));
    } catch (err) { toast('Reminder setup: ' + err.message); } finally { done.disabled = false; }
  };
  openSheet(box);
}

function blockMenu(p, b) {
  const L = listOf(p, b), i = L.indexOf(b);
  const tasks = [], edit = [], arrange = [];
  if (p.dailyDate && b.type === 'todo' && !b.pinId && b.text.trim()) tasks.push({ic:'📌',label:'Pin to each day',detail:'Keep a separate checkmark for each day',fn:() => {
    const pin = {id:uid(), title:b.text, start:p.dailyDate, end:null, done:{}};
    if (b.checked) pin.done[p.dailyDate] = true;
    (p.dailyPins ||= []).push(pin);
    // Keep today's block, including any reminder and assignment, in its original place.
    b.pinId = pin.id;
    touch(p); renderPage(p);
  }});
  if (isTask(b.type) || b.type === 'text') tasks.push({ ic: '⏰', label: b.remindAt ? 'Edit reminder' : 'Set a reminder', next:true, fn: () => reminderSheet(p, b) });
  if (!['divider', 'page'].includes(b.type)) {
    tasks.push({ ic: '➜', label: b.assign ? 'Change linked page' : 'Assign to a page', detail:'Show this block on another page too', next:true, fn: () => assignSheet(p, b) });
    if (b.assign) tasks.push({ ic: '✖', label: 'Remove assignment', fn: () => { b.assign = null; touch(p); renderPage(p); renderTree(); } });
  }
  if (b.type === 'link') edit.push({ ic: '✏️', label: 'Edit link', next:true, fn: () => linkSheet(p, b) });
  if (b.type === 'image') edit.push({ ic: '🖼', label: 'Replace image', fn: () => pickImage(src => { b.src = src; touch(p); renderPage(p); }) });
  if (!['image', 'link', 'page', 'divider'].includes(b.type)) edit.push({ ic: '🔁', label: 'Change block type', detail:'Switch to a heading, list, task or text', next:true, fn: () => turnIntoMenu(p, b) });
  if (!['grades', 'score', 'divider', 'page', 'image'].includes(b.type)) edit.push({ ic: '⭐', label: b.rating ? 'Edit score' : 'Add a score', next:true, fn: () => ratingSheet(p, b) });
  if (isTask(b.type) && b.checked) tasks.push({ ic: '🗄', label: 'Archive completed task', fn: () => archiveBlock(p, b) });
  function shift(offset) {
    const other = L[i+offset], pair = [b,other];
    const positions = reduceMotion.matches ? [] : pair.map(item => blockElOf(item.id)?.getBoundingClientRect().top);
    L.splice(i,1); L.splice(i+offset,0,b); touch(p); renderPage(p);
    positions.forEach((top,index) => {
      const el = blockElOf(pair[index].id);
      if (!el || top == null) return;
      const delta = top-el.getBoundingClientRect().top;
      if (delta) el.animate([{transform:'translateY('+delta+'px)'},{transform:'none'}],{duration:180,easing:EASE});
    });
  }
  if (i > 0) arrange.push({ ic: '⬆️', label: 'Move up', fn: () => shift(-1) });
  if (i < L.length - 1) arrange.push({ ic: '⬇️', label: 'Move down', fn: () => shift(+1) });
  if (parentOf(p, b)) arrange.push({ ic: '⇤', label: 'Move out of group', fn: () => outdent(p, b) });
  arrange.push({ ic: '📂', label: b.type === 'page' ? 'Move page' : 'Move to another page', next:true, fn: () => {
    if (b.type === 'page' && S.pages[b.pageId]) return movePageSheet(S.pages[b.pageId]);
    pagePicker({ title: 'Move block to…', exclude: p.id }, target => {
      removeBlock(p, b); target.blocks.push(b); touch(p); touch(target);
      renderPage(p); toast('Moved to ' + pageTitle(target), [{ label: 'Open', fn: () => go({ view: 'page', id: target.id }) }, { label: 'Undo', fn: undo }]);
    });
  } });
  arrange.push({ ic: '⧉', label: b.type === 'page' ? 'Duplicate page' : 'Duplicate block', fn: () => { const c = cloneBlock(b); if (b.type === 'page' && S.pages[b.pageId]) c.pageId = duplicatePage(S.pages[b.pageId]).id; L.splice(i + 1, 0, c); touch(p); renderPage(p); if (c.remindAt) scheduleReminder(p, c); } });
  const remove = { ic: '🗑', label: b.type === 'page' ? 'Remove page link' : 'Delete block', group:'Remove', danger: true, fn: async () => {
    if (b.type === 'page' && S.pages[b.pageId]?.parentId === p.id && allBlocks(p).filter(x => x.pageId === b.pageId).length === 1) { await trashPage(S.pages[b.pageId]); renderTree(); return renderPage(p); }
    const inner = []; walk([b], x => inner.push(x));
    for (const x of inner) await cancelReminder(x);
    removeBlock(p, b); touch(p); renderPage(p);
    toast('Block deleted', [{ label: 'Undo', fn: undo }]);
  } };
  if (b.type === 'page' && S.pages[b.pageId]?.parentId === p.id && allBlocks(p).filter(x => x.pageId === b.pageId).length === 1) remove.label = 'Move page to trash';
  const items = [];
  for (const [group,rows] of [['Tasks & links',tasks],['Edit block',edit],['Move & copy',arrange]]) {
    if (rows.length) { rows[0].group = group; items.push(...rows); }
  }
  const kind = CMDS.find(cmd => cmd.k === b.type)?.name || 'Block';
  menu(kind + ' options', [...items,remove], {hint:b.text.trim().slice(0,100)});
}
function turnIntoMenu(p, b) {
  menu('Change block type', CMDS.filter(c => ['text', 'h1', 'h2', 'h3', 'todo', 'bullet', 'num', 'toggle', 'tasktoggle', 'quote', 'callout'].includes(c.k))
    .map(c => ({ ic: c.ic, label: c.name, detail:c.d, fn: () => turnInto(p, b, c.k) })), {backTo:() => blockMenu(p,b)});
}

function duplicatePage(root) {
  const originals = [root, ...descendants(root.id).map(id => S.pages[id]).filter(p => !isInTrash(p))];
  const ids = new Map(originals.map(p => [p.id, uid()]));
  for (const p of originals) {
    const c = cloneData(p);
    c.id = ids.get(p.id); c.parentId = ids.get(p.parentId) || p.parentId;
    if (p === root) c.title = pageTitle(p) + ' (copy)';
    c.created = c.updated = Date.now(); c.fav = false; c.archive = [];
    c.blocks = p.blocks.map(cloneBlock);
    walk(c.blocks, b => {
      if (ids.has(b.pageId)) b.pageId = ids.get(b.pageId);
      if (ids.has(b.assign)) b.assign = ids.get(b.assign);
    });
    S.pages[c.id] = c; S.order.push(c.id);
  }
  const copy = S.pages[ids.get(root.id)];
  touch(copy); return copy;
}
function pageMenu(p) {
  const archiveMode = p.archiveMode || 'ask';
  menu('Page options', [
    { ic: p.fav ? '★' : '☆', group:'Page appearance', label: p.fav ? 'Remove from favorites' : 'Add to favorites', fn: () => { p.fav = !p.fav; touch(p); render(); } },
    { ic: '😀', label: 'Change page icon', next:true, fn: () => pickPageIcon(p) },
    { ic: '🖼', label: p.cover ? 'Change cover' : 'Add cover image', fn: () => pickImage(src => { p.cover = src; touch(p); render(); }) },
    ...(p.cover ? [{ ic: '✖', label: 'Remove cover', fn: () => { p.cover = null; touch(p); render(); } }] : []),
    { ic: '📄', group:'Organize page', label: 'Create a subpage', fn: () => { const c = newPage(p.id); expanded.add(p.id); saveExpanded(); p.blocks.push(blk('page', '', { pageId: c.id })); touch(p); go({ view: 'page', id: c.id }); focusTitle(); } },
    { ic: '📂', label: 'Move page', next:true, fn: () => movePageSheet(p) },
    { ic: '⧉', label: 'Duplicate page', fn: () => {
      const c = duplicatePage(p); go({view:'page',id:c.id});
    } },
    { ic: '🗄', group:'Completed tasks', label: 'Open task archive', detail:p.archive?.length ? p.archive.length + ' archived' : '', fn: () => go({ view: 'archive', id: p.id }) },
    { ic: '✅', label: 'Archive all completed tasks', fn: () => archiveAllChecked(p) },
    { ic: '⚙️', label: 'When I complete a task', detail:({ ask: 'Ask whether to archive', always: 'Archive automatically', never: 'Keep it on the page' })[archiveMode], next:true, fn: () => menu('When I complete a task', [
      { ic: '❔', label: 'Ask me to archive it', fn: () => { p.archiveMode = 'ask'; touch(p); } },
      { ic: '🗄', label: 'Archive it automatically', fn: () => { p.archiveMode = 'always'; touch(p); } },
      { ic: '📌', label: 'Keep it on the page', fn: () => { p.archiveMode = 'never'; touch(p); } },
    ], {backTo:() => pageMenu(p)}) },
    { ic: '🕘', group:'History & trash', label: 'Page history', detail:'View saved versions of this page', next:true, fn: () => pageHistory(p) },
    { ic: '🗑', label: 'Move to trash', danger: true, fn: async () => {
      await trashPage(p); go(p.parentId && !isInTrash(S.pages[p.parentId]) ? {view:'page', id:p.parentId} : {view:'today'}, false);
    } },
  ], {hint:pageTitle(p)});
}
function movePageSheet(pg) {
  pagePicker({ title: 'Move "' + pageTitle(pg) + '" to', exclude: pg.id, topLevel: true, current: pg.parentId }, target => {
    movePage(pg, target ? target.id : null);
    render(); toast('Moved to ' + (target ? pageTitle(target) : 'top level'), [{ label: 'Undo', fn: undo }]);
  });
}

// Full emoji set (www/emoji.json: [emoji, group, "name tags"]) with search and recents.
const EMOJI_GROUPS = [['🕘', 'Recent'], ['😀', 'Smileys'], ['👋', 'People'], ['🐱', 'Animals & nature'], ['🍕', 'Food & drink'],
  ['✈️', 'Travel & places'], ['⚽', 'Activities'], ['💡', 'Objects'], ['💯', 'Symbols'], ['🏳️', 'Flags']];
const GROUP_OF = { 0: 1, 1: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9 };
let EMOJI_DATA = null;
async function loadEmoji() {
  if (!EMOJI_DATA) { try { EMOJI_DATA = await (await fetch('emoji.json')).json(); } catch { EMOJI_DATA = []; } }
  return EMOJI_DATA;
}
function emojiPanel(onPick) {
  const wrap = h(`<div class="emoji-panel">
    <input class="search-box" type="search" placeholder="Search emoji… (e.g. money, rocket, heart)">
    <div class="emoji-cats">${EMOJI_GROUPS.map(([e, n], i) => `<button data-g="${i}" title="${n}">${e}</button>`).join('')}</div>
    <div class="emoji-scroll"></div></div>`);
  const inp = wrap.querySelector('input'), sc = wrap.querySelector('.emoji-scroll');
  const choose = (e) => {
    const r = (S.settings.recentEmoji || []).filter(x => x !== e); r.unshift(e);
    S.settings.recentEmoji = r.slice(0, 24); save();
    onPick(e);
  };
  const grid = (list) => {
    const g = h(`<div class="emoji-grid"></div>`);
    g.innerHTML = list.map(e => `<button>${esc(e)}</button>`).join('');
    g.onclick = ev => { const b = ev.target.closest('button'); if (b) choose(b.textContent); };
    return g;
  };
  const draw = async () => {
    const data = await loadEmoji();
    const q = inp.value.trim().toLowerCase();
    sc.replaceChildren();
    if (q) {
      const words = q.split(/\s+/);
      const hits = data.filter(([, , n]) => words.every(w => n.includes(w))).map(x => x[0]);
      sc.append(hits.length ? grid(hits.slice(0, 300)) : h(`<p class="empty-hint">No emoji found.</p>`));
      return;
    }
    const sections = EMOJI_GROUPS.map(() => []);
    sections[0] = S.settings.recentEmoji || [];
    data.forEach(([e, g]) => { if (GROUP_OF[g]) sections[GROUP_OF[g]].push(e); });
    sections.forEach((list, i) => {
      if (!list.length) return;
      sc.append(h(`<div class="grp" data-sec="${i}">${EMOJI_GROUPS[i][1]}</div>`), grid(list));
    });
  };
  wrap.querySelectorAll('.emoji-cats button').forEach(b => b.onclick = () => {
    inp.value = ''; const go2 = () => { const t = sc.querySelector(`[data-sec="${b.dataset.g}"]`); if (t) sc.scrollTop = t.offsetTop - sc.offsetTop; };
    if (!sc.querySelector('[data-sec]')) draw().then(go2); else go2();
  });
  inp.oninput = draw; draw();
  return wrap;
}
function pickEmoji(cb) {
  const box = h(`<div><h3>Pick an emoji</h3></div>`);
  box.append(emojiPanel(e => { closeSheet(); cb(e); }));
  openSheet(box);
}

// ---------- Page icons: emoji, app/website logos, or your own image ----------
// A page has an emoji `icon` and, optionally, `iconImg` (data URL, or a web URL if it couldn't be cached).
function ico(p) {
  if (!p) return '📄';
  return p.iconImg ? `<img class="pi" src="${esc(p.iconImg)}" alt="">` : esc(p.icon || '📄');
}
// Popular apps for the Logos tab. Logos are fetched from each site's own icon.
const BRANDS = [
  ['ChatGPT', 'chatgpt.com'], ['Claude', 'claude.ai'], ['Gemini', 'gemini.google.com'], ['Perplexity', 'perplexity.ai'],
  ['GitHub', 'github.com'], ['Figma', 'figma.com'], ['Google Docs', 'docs.google.com'], ['VS Code', 'code.visualstudio.com'],
  ['Google Drive', 'drive.google.com'], ['Gmail', 'mail.google.com'], ['Calendar', 'calendar.google.com'], ['YouTube', 'youtube.com'],
  ['WhatsApp', 'whatsapp.com'], ['Telegram', 'telegram.org'], ['Instagram', 'instagram.com'], ['X', 'x.com'],
  ['TikTok', 'tiktok.com'], ['LinkedIn', 'linkedin.com'], ['Spotify', 'spotify.com'], ['Netflix', 'netflix.com'],
  ['Amazon', 'amazon.com'], ['Canva', 'canva.com'], ['Trello', 'trello.com'], ['Slack', 'slack.com'],
  ['Discord', 'discord.com'], ['Reddit', 'reddit.com'], ['Play Store', 'play.google.com'], ['Firebase', 'firebase.google.com'],
];
const logoUrl = domain => `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(domain)}`;
function toDomain(q) {
  q = q.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!q) return '';
  const known = BRANDS.find(([n]) => n.toLowerCase() === q);
  if (known) return known[1];
  return q.includes('.') ? q : q.replace(/\s+/g, '') + '.com';
}
// Download a logo and store it inside the app so it also shows offline.
async function cacheLogo(url) {
  try { return await platform.favicon(url); } catch { return url; }
}
function squareImage(file, size = 256) {
  // Crop the middle square of an uploaded image so it looks good as an icon.
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url); res(c.toDataURL('image/png'));
    };
    img.onerror = e => { URL.revokeObjectURL(url); rej(e); }; img.src = url;
  });
}
function pickPageIcon(p, tab = 'emoji') {
  const done = () => { touch(p); closeSheet(); render(); };
  const box = h(`<div class="icon-picker">
    <div class="tabs"><button data-t="emoji">😀 Emoji</button><button data-t="logos">🌐 App logos</button><button data-t="paste">📋 Paste</button><button data-t="upload">🖼 Upload</button>
      <button data-t="remove" class="rm">Remove</button></div>
    <div class="tab-body"></div></div>`);
  const body = box.querySelector('.tab-body');
  const show = (t) => {
    box.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    body.replaceChildren();
    if (body.isConnected && !reduceMotion.matches) body.animate([{opacity:.65},{opacity:1}],{duration:130,easing:EASE});
    if (t === 'emoji') {
      body.append(emojiPanel(e => { p.icon = e; p.iconImg = null; done(); }));
    } else if (t === 'logos') {
      const search = h(`<div class="logo-search"><input type="search" placeholder="App name or website, e.g. chatgpt.com"><div class="logo-preview"></div></div>`);
      const inp = search.querySelector('input'), prev = search.querySelector('.logo-preview');
      inp.oninput = () => {
        const d = toDomain(inp.value);
        prev.replaceChildren();
        if (!d) return;
        const tile = h(`<button class="logo-tile big"><img src="${logoUrl(d)}" alt=""><span>Use logo of <b>${esc(d)}</b></span></button>`);
        tile.onclick = async () => { p.iconImg = await cacheLogo(logoUrl(d)); done(); };
        const web = h(`<a class="chip" target="_blank" rel="noopener" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(inp.value + ' logo png')}">Find more "${esc(inp.value)}" logos online ↗</a>`);
        prev.append(tile, web);
      };
      body.append(search, h(`<div class="grp">Popular</div>`));
      const grid = h(`<div class="logo-grid"></div>`);
      BRANDS.forEach(([name, d]) => {
        const b = h(`<button class="logo-tile"><img src="${logoUrl(d)}" alt="" loading="lazy"><span>${esc(name)}</span></button>`);
        b.onclick = async () => { b.classList.add('busy'); p.iconImg = await cacheLogo(logoUrl(d)); done(); };
        grid.append(b);
      });
      body.append(grid, h(`<p class="empty-hint">Tip: found a logo online? Long-press it, choose Copy image, then use the 📋 Paste tab.</p>`));
      setTimeout(() => inp.focus(), 100);
    } else if (t === 'upload') {
      const up = h(`<div style="padding:8px"><button class="btn primary" style="width:100%">Choose image from phone</button>
        <p class="empty-hint">Any photo or logo. It will be cropped to a square.</p></div>`);
      up.querySelector('button').onclick = () => pickImage(src => { p.iconImg = src; done(); },squareImage);
      body.append(up);
    } else if (t === 'paste') {
      // Copy an image anywhere (long-press → Copy image) and paste it here. No saving needed.
      const pb = h(`<div style="padding:8px">
        <button class="btn primary" style="width:100%">📋 Paste copied image</button>
        <div class="paste-zone" contenteditable="true">…or long-press here and choose <b>Paste</b></div>
        <p class="empty-hint">Works with "Copy image" from Chrome, screenshots, or a copied image link.</p></div>`);
      const zone = pb.querySelector('.paste-zone');
      const useBlob = async (blob) => { try { p.iconImg = await squareImage(blob); done(); } catch { toast("That didn't look like an image"); } };
      const useUrl = async (url) => {
        toast('Getting image…');
        const data = await cacheLogo(url);
        if (!data.startsWith('data:')) return toast('Could not download that image');
        useBlob(await (await fetch(data)).blob());
      };
      pb.querySelector('button').onclick = async () => {
        try {
          const items = await platform.clipboard();
          for (const it of items) {
            const type = it.types.find(t => t.startsWith('image/'));
            if (type) return useBlob(await it.getType(type));
            if (it.types.includes('text/plain')) {
              const txt = (await (await it.getType('text/plain')).text()).trim();
              if (/^https?:\/\//.test(txt)) return useUrl(txt);
            }
          }
          toast('No image copied. Long-press an image → Copy image');
        } catch { zone.focus(); toast('Long-press the box below and choose Paste'); }
      };
      zone.addEventListener('paste', e => {
        e.preventDefault();
        const cd = e.clipboardData;
        const f = [...(cd.items || [])].find(i => i.type.startsWith('image/'));
        if (f) return useBlob(f.getAsFile());
        const html = cd.getData('text/html'), m = html && html.match(/<img[^>]+src="([^"]+)"/i);
        if (m) return useUrl(m[1].replace(/&amp;/g, '&'));
        const txt = cd.getData('text/plain').trim();
        if (/^https?:\/\//.test(txt)) return useUrl(txt);
        toast('Copy an image first');
      });
      body.append(pb);
    } else if (t === 'remove') { p.icon = '📄'; p.iconImg = null; done(); }
  };
  box.querySelectorAll('.tabs button').forEach(b => b.onclick = () => show(b.dataset.t));
  show(tab);
  openSheet(box);
}

// ---------- Assign tasks to another page ----------
// A block can point to a page with `assign`; that page lists it under "Assigned here".
function assignedTo(pageId) {
  const out = [];
  for (const id of S.order) {
    const p = S.pages[id]; if (!p || p.id === pageId || isInTrash(p)) continue;
    allBlocks(p).forEach(b => { if (b.assign === pageId) out.push({ p, b }); });
  }
  return out;
}

// Pick a page by browsing pages like folders: tap a name to choose it, tap › to open what's inside.
// opts: { title, exclude (page id that can't be chosen), current, topLevel (offer "Top level") }
function pagePicker(opts, onPick) {
  const box = h(`<div><h3>${esc(opts.title)}</h3>
    <input class="search-box" type="search" placeholder="Search all pages…" style="margin:0 0 6px">
    <div class="folder-crumbs"></div><div class="list"></div></div>`);
  const list = box.querySelector('.list'), inp = box.querySelector('input'), crumbs = box.querySelector('.folder-crumbs');
  const banned = new Set(opts.exclude ? [opts.exclude] : []);
  let folder = opts.current && S.pages[opts.current] ? (S.pages[opts.current].parentId || null) : null;
  const pathOf = (x) => { const out = []; let c = S.pages[x.parentId]; while (c) { out.unshift(pageTitle(c)); c = S.pages[c.parentId]; } return out.join(' / '); };
  const pick = (target) => { closeSheet(); onPick(target); };
  const row = (x, showPath) => {
    const n = kids(x.id).length, self = banned.has(x.id), cur = opts.current === x.id;
    const r = h(`<div class="pick-row ${cur ? 'sel' : ''}">
      <button class="mi pick" ${self ? 'disabled' : ''}><span class="ic">${ico(x)}</span>
        <span>${esc(pageTitle(x))}<small>${showPath ? esc(pathOf(x) || 'Top level') : (n ? n + ' page' + (n > 1 ? 's' : '') + ' inside' : '')}${cur ? ' · current' : ''}${self ? ' · this page' : ''}</small></span></button>
      ${n && !showPath && !self ? '<button class="open" aria-label="Open">›</button>' : ''}</div>`);
    if (!self) r.querySelector('.pick').onclick = () => pick(x);
    const o = r.querySelector('.open'); if (o) o.onclick = () => { folder = x.id; draw(); };
    return r;
  };
  const draw = () => {
    const q = inp.value.trim().toLowerCase();
    list.replaceChildren(); crumbs.replaceChildren();
    if (q) {
      S.order.map(id => S.pages[id]).filter(x => x && !isInTrash(x) && pageTitle(x).toLowerCase().includes(q)).forEach(x => list.append(row(x, true)));
    } else {
      const chain = []; let c = S.pages[folder]; while (c) { chain.unshift(c); c = S.pages[c.parentId]; }
      const home = h(`<button>🏠 All pages</button>`); home.onclick = () => { folder = null; draw(); }; crumbs.append(home);
      chain.forEach(x => { const bt = h(`<button>${ico(x)} ${esc(pageTitle(x))}</button>`); bt.onclick = () => { folder = x.id; draw(); }; crumbs.append(h('<span>/</span>'), bt); });
      if (folder) {
        const f = S.pages[folder];
        const bk = h(`<button class="mi"><span class="ic">‹</span><span>Back</span></button>`);
        bk.onclick = () => { folder = f.parentId || null; draw(); };
        list.append(bk);
        if (!banned.has(f.id)) {
          const here = h(`<button class="mi assign-here"><span class="ic">${ico(f)}</span><span>Choose “${esc(pageTitle(f))}”<small>This folder itself</small></span></button>`);
          here.onclick = () => pick(f);
          list.append(here);
        }
      } else if (opts.topLevel) {
        const top = h(`<button class="mi assign-here"><span class="ic">🏠</span><span>Top level<small>Not inside any page</small></span></button>`);
        top.onclick = () => pick(null);
        list.append(top);
      }
      const items = kids(folder);
      items.forEach(x => list.append(row(x, false)));
      if (!items.length) list.append(h(`<p class="empty-hint" style="padding:0 8px">No pages inside.</p>`));
    }
    const nw = h(`<button class="mi"><span class="ic">＋</span><span>New page${q ? ` "<b>${esc(inp.value.trim())}</b>"` : ''}<small>${folder && !q ? 'Inside ' + esc(pageTitle(S.pages[folder])) : 'Create a new page'}</small></span></button>`);
    nw.onclick = () => { const np = newPage(q ? null : folder, inp.value.trim(), '📄'); if (np.parentId) movePage(np, np.parentId); pick(np); };
    list.append(nw);
  };
  inp.oninput = draw; draw();
  openSheet(box);
}
function assignSheet(p, b) {
  pagePicker({ title: '➜ Assign to page', exclude: p.id, current: b.assign }, target => {
    if (!target) return;
    b.assign = target.id; touch(p); renderPage(p); renderTree(); toast('Assigned to ' + pageTitle(target));
  });
}
function assignChip(b) {
  const t = S.pages[b.assign];
  if (!t || isInTrash(t)) return null;
  const c = h(`<button class="assign-chip" title="Assigned to ${esc(pageTitle(t))}">➜ ${ico(t)} <span>${esc(pageTitle(t))}</span></button>`);
  c.onmousedown = e => e.preventDefault();
  c.onclick = () => go({ view: 'page', id: t.id });
  return c;
}
function renderAssignedSection(p) {
  const items = assignedTo(p.id);
  if (!items.length) return null;
  const open = items.filter(t => !t.b.checked).length;
  const sec = h(`<div class="assigned-box"><div class="assigned-head">📌 Assigned here <span class="badge">${open}</span>
    <small>${items.length - open ? (items.length - open) + ' done' : ''}</small></div></div>`);
  items.sort((a, c) => (a.b.checked - c.b.checked));
  items.forEach(({ p: src, b }) => {
    const isTodo = isTask(b.type);
    const r = h(`<div class="item">${isTodo ? `<input type="checkbox" class="chk" ${b.checked ? 'checked' : ''}>` : '<span class="bullet"></span>'}
      <button class="grow" style="text-align:left"><div style="${b.checked ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(b.text || 'Untitled')}</div>
      <div class="meta">from ${ico(src)} ${esc(pageTitle(src))}${b.remindAt ? ' · ⏰ ' + fmtWhen(b.repeat ? upcoming(b) : b.remindAt) : ''}</div></button></div>`);
    const c = r.querySelector('input');
    if (c) c.onchange = async () => {
      checkTask(src,b,c.checked);
      if (b.checked && !b.repeat) await cancelReminder(b); else if (!b.checked && b.remindAt) await scheduleReminder(src, b);
      renderPage(p); renderTree();
    };
    r.querySelector('.grow').onclick = () => go({ view: 'page', id: src.id });
    sec.append(r);
  });
  return sec;
}



// ---------- College: course grades & scores ----------
// Grades block: b.course, b.items [{ id, name, score|null, max }], b.target (percent).
// Each item's `max` is how many course points it is worth (e.g. Quiz 10, Mid 30, Final 50).
const LETTERS = [[95, 'A+'], [90, 'A'], [85, 'B+'], [80, 'B'], [75, 'C+'], [70, 'C'], [65, 'D+'], [60, 'D'], [0, 'F']];
const letterOf = pct => (LETTERS.find(([min]) => pct >= min) || LETTERS[LETTERS.length - 1])[1];
// Color bands for any percentage.
function band(pct) {
  if (pct >= 90) return { c: '#0ca678', label: 'Excellent', emo: '🏆' };
  if (pct >= 80) return { c: '#40b36b', label: 'Very good', emo: '🌟' };
  if (pct >= 70) return { c: '#2a85e0', label: 'Good', emo: '👍' };
  if (pct >= 60) return { c: '#f59f00', label: 'Pass', emo: '🙂' };
  return { c: '#f03e3e', label: 'Needs work', emo: '💪' };
}
const fmtNum = n => (Math.round(n * 100) / 100).toString();
function defaultGradeItems() {
  return [['Quiz 1', 10], ['Midterm', 30], ['Quiz 2', 10], ['Final', 50]].map(([name, max]) => ({ id: uid(), name, score: null, max }));
}
function ring(pct, color, size = 92, stroke = 9, inner = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--hover)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-arc"/>
    ${inner}</svg>`;
}
function gradeStats(b) {
  const total = b.items.reduce((n, i) => n + (+i.max || 0), 0) || 100;
  const graded = b.items.filter(i => i.score !== null && i.score !== '' && !isNaN(i.score));
  const earned = graded.reduce((n, i) => n + +i.score, 0);
  const gradedMax = graded.reduce((n, i) => n + (+i.max || 0), 0);
  const remaining = total - gradedMax;
  const pctSoFar = gradedMax ? earned / gradedMax * 100 : 0;
  const pctOfTotal = earned / total * 100;
  return { total, earned, gradedMax, remaining, pctSoFar, pctOfTotal, done: remaining <= 0 };
}
// Grade scale per card: b.scale like "A+ 95, A 90, B 80" (falls back to LETTERS).
function scaleOf(b) {
  if (!b.scale) return LETTERS;
  const out = b.scale.split(',').map(x => x.trim().match(/^(\S+)\s+(\d+(?:\.\d+)?)$/)).filter(Boolean).map(m => [+m[2], m[1]]);
  if (!out.length) return LETTERS;
  out.sort((a, c) => c[0] - a[0]);
  if (out[out.length - 1][0] > 0) out.push([0, 'F']);
  return out;
}
const GRADE_COLORS = { blue: '#2a85e0', green: '#12b886', orange: '#e8590c', pink: '#e64980', gray: '#868e96' };
// Accept decimal input from Latin and Arabic keyboards.
function scoreNumber(raw) {
  const text = raw.trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)).replace(/[٫,]/g, '.');
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}
function validMark(score, max) {
  return Number.isFinite(max) && max > 0 && Number.isFinite(score) && score >= 0 && score <= max;
}
function gradesCard(p, b) {
  const opt = b.opts || (b.opts = { letter: true, percent: true, target: true, color: 'blue' });
  const scale = scaleOf(b);
  const letter = pct => (scale.find(([m]) => pct >= m) || scale[scale.length - 1])[1];
  const col = GRADE_COLORS[opt.color] || GRADE_COLORS.blue;
  const card = h(`<div class="gc" style="--gc:${col}">
    <div class="gc-head">
      <input class="gc-course" placeholder="Course name" value="${esc(b.course || '')}">
      <span class="gc-pct"></span><span class="gc-letter"></span>
      <button class="gc-opts" aria-label="Course card options">${icon('more')}</button>
    </div>
    <div class="gc-rows"></div>
    <button class="gc-add">＋ Add row</button>
    <div class="gc-foot"></div>
  </div>`);
  const rows = card.querySelector('.gc-rows');

  // Recalculate the header + footer while typing (no re-render, so the keyboard stays open).
  const refresh = () => {
    const st = gradeStats(b);
    const has = st.gradedMax > 0;
    const pct = st.done ? st.pctOfTotal : st.pctSoFar;
    card.querySelector('.gc-pct').textContent = opt.percent && has ? Math.round(pct) + '%' : '';
    const L = card.querySelector('.gc-letter');
    L.textContent = opt.letter && has ? letter(pct) : '';
    L.style.display = opt.letter && has ? '' : 'none';
    let foot = `<span>Total <b>${fmtNum(st.earned)}</b> / ${fmtNum(st.total)}</span>`;
    if (opt.target && !st.done && has) {
      const need = b.target / 100 * st.total - st.earned;
      foot += need <= 0 ? `<span class="gc-ok">${esc(letter(b.target))} secured 🎉</span>`
        : need > st.remaining ? `<span class="gc-bad">${esc(letter(b.target))} not reachable</span>`
        : `<button class="gc-need">🎯 Need <b>${fmtNum(need)}</b>/${fmtNum(st.remaining)} for ${esc(letter(b.target))}</button>`;
    }
    card.querySelector('.gc-foot').innerHTML = foot;
    const nb = card.querySelector('.gc-need'); if (nb) nb.onclick = pickTarget;
  };
  const pickTarget = () => menu('Target grade', scale.filter(([m]) => m > 0).map(([m, l]) => ({
    ic: esc(l), label: `${l} (${m}%+)`, fn: () => { b.target = m; touch(p); refresh(); },
  })));
  const rowEl = (it) => {
    const r = h(`<div class="gc-row">
      <input class="gc-name" value="${esc(it.name)}" placeholder="Name">
      <input class="gc-score" inputmode="decimal" placeholder="–" value="${it.score ?? ''}">
      <span class="gc-slash">/</span>
      <input class="gc-max" inputmode="decimal" value="${it.max}">
      <button class="gc-del" aria-label="Remove">×</button></div>`);
    const [nm, sc, mx] = r.querySelectorAll('input');
    const paint = () => {
      const done = it.score !== null && it.score !== '';
      sc.style.color = done ? band(+it.score / (+it.max || 1) * 100).c : '';
    };
    nm.oninput = () => { it.name = nm.value; touch(p); };
    const validate = () => {
      const max = scoreNumber(mx.value), empty = !sc.value.trim();
      const score = empty ? null : scoreNumber(sc.value);
      const maxOK = Number.isFinite(max) && max > 0;
      mx.setCustomValidity(maxOK ? '' : 'Enter a maximum greater than zero.');
      sc.setCustomValidity(empty || validMark(score,max) ? '' : 'Enter a mark between 0 and the maximum.');
      for (const field of [sc,mx]) field.setAttribute('aria-invalid', String(!field.validity.valid));
      return maxOK && (empty || validMark(score,max));
    };
    const commit = () => {
      if (!validate()) return false;
      it.score = sc.value.trim() ? scoreNumber(sc.value) : null;
      it.max = scoreNumber(mx.value); touch(p); paint(); refresh(); return true;
    };
    for (const input of [sc,mx]) {
      let original;
      input.onfocus = () => { original = {score:it.score,max:it.max}; };
      input.oninput = commit;
      input.onchange = () => {
        if (validate()) { commit(); return; }
        toast(!mx.validity.valid ? mx.validationMessage : sc.validationMessage);
        if (original) { Object.assign(it,original); touch(p); }
        sc.value = it.score ?? ''; mx.value = it.max; validate(); paint(); refresh();
      };
    }
    validate();
    r.querySelector('.gc-del').onclick = () => { b.items = b.items.filter(x => x !== it); touch(p); r.remove(); refresh(); };
    paint();
    return r;
  };
  b.items.forEach(it => rows.append(rowEl(it)));
  card.querySelector('.gc-course').oninput = e => { b.course = e.target.value; touch(p); };
  card.querySelector('.gc-add').onclick = () => {
    const it = { id: uid(), name: '', score: null, max: 10 };
    b.items.push(it); touch(p);
    const r = rowEl(it); rows.append(r); lineIn(r); r.querySelector('.gc-name').focus(); refresh();
  };
  card.querySelector('.gc-opts').onclick = () => gradesOptions(p, b);
  // Typing inside the card shouldn't start a block drag.
  card.addEventListener('touchstart', e => { if (e.target.closest('input')) e.stopPropagation(); }, { passive: true });
  refresh();
  return card;
}
function gradesOptions(p, b) {
  const o = b.opts;
  const tog = (k, label) => ({ ic: o[k] ? '✅' : '⬜', label, fn: () => { o[k] = !o[k]; touch(p); renderPage(p); gradesOptions(p, b); } });
  menu('Course card', [
    {...tog('percent', 'Show percentage'), group:'Show on card'},
    tog('letter', 'Show letter grade'),
    tog('target', 'Show “what I need” line'),
    { ic: '🎨', group:'Grades & appearance', label: 'Card color', next:true, fn: () => menu('Card color', Object.entries(GRADE_COLORS).map(([k, c]) => ({
      ic: `<span style="display:block;width:18px;height:18px;border-radius:50%;background:${c}"></span>`, label: k[0].toUpperCase() + k.slice(1),
      fn: () => { o.color = k; touch(p); renderPage(p); } }))) },
    { ic: '🔤', label: 'Edit grade scale', fn: () => {
      const v = prompt('Grade scale (letter and minimum %), separated by commas:', b.scale || LETTERS.filter(([m]) => m > 0).map(([m, l]) => l + ' ' + m).join(', '));
      if (v !== null) { b.scale = v.trim(); touch(p); renderPage(p); }
    } },
    { ic: '📋', label: 'Use a grade template', next:true, fn: () => menu('Course template', [
      ['Quiz / Midterm / Quiz / Final',defaultGradeItems()],
      ['Midterm / Final',[{name:'Midterm',max:40},{name:'Final',max:60}]],
      ['Coursework / Final',[{name:'Coursework',max:50},{name:'Final',max:50}]]
    ].map(([label,rows]) => ({label, ic:'▤', fn: async () => {
      if (b.items.some(it => it.score != null) && !await platform.confirm('Replace these assessment rows and marks?')) return;
      b.items = rows.map(it => ({id:uid(), name:it.name, max:it.max, score:null}));
      touch(p); renderPage(p);
    }}))) },
    { ic: '🗑', group:'Reset', label: 'Clear all marks', danger:true, fn: () => { b.items.forEach(i => i.score = null); touch(p); renderPage(p); toast('Marks cleared', [{ label: 'Undo', fn: undo }]); } },
  ]);
}

// Inline score: a small pill next to the text (e.g. "Today's mood ⭐ 9/10"). b.rating = { v, max }.
function ratingPill(p, b) {
  const { v, max } = b.rating, pct = v / (max || 1) * 100, c = band(pct).c;
  const el = h(`<button class="rate" style="--rc:${c}"><i></i><b>${fmtNum(v)}</b>/${fmtNum(max)}</button>`);
  el.onmousedown = e => e.preventDefault();
  el.onclick = () => ratingSheet(p, b);
  return el;
}
function ratingSheet(p, b) {
  let max = b.rating?.max || 10;
  const box = h(`<div><h3>⭐ Score</h3>
    <div class="seg rate-max">${[5, 10, 100].map(m => `<button data-m="${m}">out of ${m}</button>`).join('')}</div>
    <div class="rate-grid"></div>
    <div class="rate-custom"><input inputmode="decimal" placeholder="Other number"><button class="btn primary">Set</button></div>
    ${b.rating ? '<button class="rem-remove">Remove score</button>' : ''}</div>`);
  const grid = box.querySelector('.rate-grid'), inp = box.querySelector('.rate-custom input');
  inp.oninput = () => inp.setCustomValidity('');
  const set = (v) => { if (!validMark(v,max)) { inp.setCustomValidity('Enter a number between 0 and ' + max); inp.reportValidity(); return; } b.rating = { v, max }; touch(p); closeSheet(); renderPage(p); focusBlock(b.id, 'end'); };
  const draw = () => {
    box.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', +x.dataset.m === max));
    const opts = max === 100 ? [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] : Array.from({ length: max + 1 }, (_, i) => i);
    grid.innerHTML = opts.map(v => `<button style="--rc:${band(v / max * 100).c}" class="${b.rating?.v === v && b.rating?.max === max ? 'on' : ''}">${v}</button>`).join('');
    grid.querySelectorAll('button').forEach(x => x.onclick = () => set(+x.textContent));
  };
  box.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { max = +x.dataset.m; draw(); });
  box.querySelector('.rate-custom button').onclick = () => { set(scoreNumber(inp.value)); };
  const rm = box.querySelector('.rem-remove'); if (rm) rm.onclick = () => { b.rating = null; touch(p); closeSheet(); renderPage(p); };
  draw();
  openSheet(box);
}

// Score block: one exam result shown as a big ring. b.scoreTitle, b.score, b.max.
function scoreCard(p, b) {
  const has = b.score !== null && b.score !== undefined && b.score !== '';
  const pct = has ? +b.score / (+b.max || 1) * 100 : 0, bd = band(pct);
  const card = h(`<button class="scard" style="--sc:${has ? bd.c : 'var(--muted)'}">
    <div class="s-ring">${ring(has ? pct : 0, has ? bd.c : 'var(--line)', 120, 12, `<text x="60" y="64" class="ring-xl">${has ? Math.round(pct) + '%' : '—'}</text>`)}</div>
    <div class="s-info">
      <div class="s-title">${esc(b.scoreTitle || 'Exam')}</div>
      <div class="s-frac">${has ? `<b>${fmtNum(+b.score)}</b><span> out of ${fmtNum(+b.max)}</span>` : '<span>Tap to add your mark</span>'}</div>
      ${has ? `<div class="s-badge">${bd.emo} ${bd.label} · ${letterOf(pct)}</div>` : ''}
      ${has ? `<div class="s-dots">${Array.from({ length: 10 }, (_, i) => `<i class="${i < Math.round(pct / 10) ? 'on' : ''}"></i>`).join('')}</div>` : ''}
    </div></button>`);
  card.onclick = () => scoreSheet(p, b);
  return card;
}
function scoreSheet(p, b, isNew) {
  const box = h(`<div class="gi"><h3>💯 Score</h3>
    <label class="field"><span>Exam</span><input id="st" placeholder="e.g. Physics quiz 2" value="${esc(b.scoreTitle || '')}"></label>
    <div class="gi-score"><input id="ss" inputmode="decimal" placeholder="—" value="${b.score ?? ''}"><span>/</span><input id="sm" inputmode="decimal" value="${b.max ?? 10}"></div>
    <div class="gi-labels"><span>Your mark</span><span>Out of</span></div>
    <div class="g-presets row"><span class="meta">Out of</span>${[5, 10, 20, 30, 40, 50, 100].map(n => `<button data-m="${n}">${n}</button>`).join('')}</div>
    <div class="gi-preview"></div>
    <div class="btns"><button class="btn primary" id="sok">Save</button></div></div>`);
  const ss = box.querySelector('#ss'), sm = box.querySelector('#sm'), pv = box.querySelector('.gi-preview');
  const upd = () => {
    const sc = scoreNumber(ss.value), mx = scoreNumber(sm.value);
    box.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', +x.dataset.m === mx));
    if (!validMark(sc,mx)) { pv.textContent = ss.value.trim() ? 'Enter a mark between 0 and the maximum.' : ''; return; }
    const pct = sc / mx * 100, bd = band(pct);
    pv.innerHTML = `<span style="color:${bd.c}">${bd.emo} ${Math.round(pct)}% · ${bd.label} · ${letterOf(pct)}</span>`;
  };
  box.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { sm.value = x.dataset.m; upd(); ss.focus(); });
  ss.oninput = sm.oninput = upd; upd();
  box.querySelector('#sok').onclick = () => {
    const mx = scoreNumber(sm.value), sc = ss.value.trim() ? scoreNumber(ss.value) : null;
    if (!Number.isFinite(mx) || mx <= 0) return toast('Enter a maximum greater than zero.');
    if (sc !== null && !validMark(sc,mx)) return toast('Enter a mark between 0 and ' + mx);
    b.scoreTitle = box.querySelector('#st').value.trim(); b.max = mx; b.score = sc;
    touch(p); closeSheet(); renderPage(p);
    if (isNew) { const nb = addAfter(p, b); renderPage(p); focusBlock(nb.id, 0); }
  };
  openSheet(box);
  setTimeout(() => (isNew && !b.scoreTitle ? box.querySelector('#st') : ss).focus(), 100);
}

// ---------- Archive of checked tasks ----------
// Each page keeps `archive`: [{ id, at, path: ['Heading', 'Toggle'], block }].
// `path` remembers where the task was (its heading / toggle) so the archive stays organized.
function contextPath(p, b) {
  const L = listOf(p, b), par = parentOf(p, b), out = [];
  for (let i = L.indexOf(b) - 1; i >= 0; i--) if (/^h[123]$/.test(L[i].type)) { out.push(L[i].text || 'Untitled heading'); break; }
  if (par) out.unshift(...contextPath(p, par), par.text || 'Toggle');
  return out;
}
async function archiveBlock(p, b, quiet) {
  const entry = { id: uid(), at: Date.now(), path: contextPath(p, b), block: b };
  await cancelReminder(b);
  removeBlock(p, b);
  (p.archive = p.archive || []).unshift(entry);
  touch(p);
  if (['daily','page'].includes(route.view) && route.id === p.id) renderPage(p);
  if (!quiet) toast('Moved to archive', [{ label: 'Undo', fn: undo }, { label: 'View', fn: () => go({ view: 'archive', id: p.id }) }]);
}
function offerArchive(p, b) {
  const mode = p.archiveMode || (p.dailyDate ? 'never' : 'ask');
  if (mode === 'never') return;
  if (mode === 'always') return setTimeout(() => { if (b.checked && findBlock(p,b.id) === b) archiveBlock(p, b); }, 450);
  toast('Done! Move it to the archive?', [
    { label: 'Archive', fn: () => { if (b.checked) archiveBlock(p, b); } },
    { label: 'Keep', fn: () => {} },
  ]);
}
async function archiveAllChecked(p) {
  const done = allBlocks(p).filter(b => { if (!isTask(b.type) || !b.checked) return false; for (let par = parentOf(p,b); par; par = parentOf(p,par)) if (isTask(par.type) && par.checked) return false; return true; });
  if (!done.length) return toast('No checked tasks on this page');
  for (const b of done) await archiveBlock(p, b, true);
  toast(done.length + ' tasks moved to archive', [{ label: 'Undo', fn: undo }, { label: 'View', fn: () => go({ view: 'archive', id: p.id }) }]);
}
function restoreFromArchive(p, entry) {
  // Put it back under the same heading / inside the same toggle when they still exist.
  const last = entry.path[entry.path.length - 1];
  let placed = false;
  if (last) {
    walk(p.blocks, (x, l) => {
      if (placed || (x.text || '') !== last) return;
      if (isToggle(x.type)) {
        const c = (x.children = x.children || []);
        let i = c.length; while (i > 0 && c[i - 1].type === 'text' && !c[i - 1].text) i--;
        c.splice(i, 0, entry.block); placed = true;
      }
      else if (/^h[123]$/.test(x.type)) {
        let i = l.indexOf(x) + 1;
        while (i < l.length && !/^h[123]$/.test(l[i].type)) i++;
        while (i > l.indexOf(x) + 1 && l[i - 1].type === 'text' && !l[i - 1].text) i--;
        l.splice(i, 0, entry.block); placed = true;
      }
    });
  }
  if (!placed) p.blocks.push(entry.block);
  entry.block.checked = false;
  p.archive = p.archive.filter(e => e !== entry);
  touch(p);
  toast('Restored to "' + pageTitle(p) + '"', [{ label: 'Undo', fn: undo }]);
}
function renderArchive() {
  const p = S.pages[route.id];
  if (!p) return go({ view: 'today' }, false);
  Hist.flush();
  $('#crumbs').innerHTML = `${ico(p)} ${esc(pageTitle(p))} / 🗄 Archive`;
  const v = $('#view');
  v.replaceChildren(h(`<div class="h">🗄 Archive</div>`));
  const backBtn = h(`<button class="chip">‹ Back to ${ico(p)} ${esc(pageTitle(p))}</button>`);
  backBtn.onclick = () => go({ view: 'page', id: p.id });
  const q = h(`<input class="search-box" type="search" placeholder="Search the archive…" style="margin:10px 0">`);
  const list = h(`<div></div>`);
  v.append(backBtn, q, list);
  const draw = () => {
    list.replaceChildren();
    const term = q.value.trim().toLowerCase();
    const items = (p.archive || []).filter(e => !term || (e.block.text || '').toLowerCase().includes(term) || e.path.join(' ').toLowerCase().includes(term));
    if (!items.length) return list.append(h(`<p class="empty-hint">${p.archive?.length ? 'Nothing matches.' : 'Nothing archived yet. Check a to-do on this page and choose Archive.'}</p>`));
    const groups = new Map();
    items.forEach(e => { const k = e.path.join(' › ') || 'No heading'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
    groups.forEach((arr, k) => {
      list.append(h(`<div class="sec">${esc(k)} · ${arr.length}</div>`));
      arr.forEach(e => {
        const r = h(`<div class="item"><span class="arch-check">✓</span>
          <div class="grow"><div class="arch-text">${esc(e.block.text || 'Untitled task')}</div>
          <div class="meta">Done ${fmtWhen(e.at)}${e.block.assign && S.pages[e.block.assign] ? ' · ➜ ' + esc(pageTitle(S.pages[e.block.assign])) : ''}</div></div>
          <button class="chip" data-a="r">Restore</button><button class="chip" data-a="d" style="color:var(--danger)">✕</button></div>`);
        r.querySelector('[data-a=r]').onclick = () => { restoreFromArchive(p, e); draw(); };
        r.querySelector('[data-a=d]').onclick = () => {
          p.archive = p.archive.filter(x => x !== e); touch(p); draw();
          toast('Deleted from archive', [{ label: 'Undo', fn: undo }]);
        };
        list.append(r);
      });
    });
  };
  q.oninput = draw; draw();
}

// ---------- Undo / redo ----------
// Keeps snapshots of all pages. Text typing is grouped (one step per pause);
// every structural change (re-render) is its own step. Images are shared, not copied.
function cloneData(x) {
  if (Array.isArray(x)) return x.map(cloneData);
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = cloneData(x[k]); return o; }
  return x;
}
const Hist = {
  stack: [], i: -1, dirty: false, t: null, max: 80,
  snap() { return { pages: cloneData(S.pages), order: S.order.slice(), daily: cloneData(S.daily || {}), college:cloneData(collegeData()) }; },
  reset() { this.stack = [this.snap()]; this.i = 0; this.dirty = false; this.ui(); },
  mark() { this.dirty = true; clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 900); },
  flush() {
    clearTimeout(this.t);
    if (!this.dirty || this.restoring) return;
    this.dirty = false;
    this.stack.length = this.i + 1;
    this.stack.push(this.snap());
    if (this.stack.length > this.max) this.stack.shift();
    this.i = this.stack.length - 1;
    this.ui();
  },
  go(d) {
    this.flush();
    const j = this.i + d;
    if (j < 0 || j >= this.stack.length) return toast(d < 0 ? 'Nothing to undo' : 'Nothing to redo');
    this.i = j;
    const st = this.stack[j];
    this.restoring = true;
    S.pages = cloneData(st.pages); S.order = st.order.slice(); S.daily = cloneData(st.daily || {}); S.college = cloneData(st.college);
    save(); this.restoring = false; this.dirty = false;
    if (route.view === 'page' && (!S.pages[route.id] || isInTrash(S.pages[route.id]))) route = { view: 'today' };
    render(); this.ui();
    rescheduleAll();
  },
  ui() {
    const u = $('#undoBtn'), r = $('#redoBtn');
    if (u) u.disabled = this.i <= 0 && !this.dirty;
    if (r) r.disabled = this.i >= this.stack.length - 1;
  },
};
function undo() { Hist.go(-1); }
function redo() { Hist.go(1); }

// ---------- Automatic backups (version history) ----------
// While you edit, Aroga saves a full snapshot when the app goes to the background or after
// a few quiet minutes, at most once per backup interval (default 1 hour).
// Snapshots live in the app (IndexedDB 'bk:<time>'); big images are stored once ('img:<hash>').
// Once a day a copy also goes to the phone's Documents/Aroga folder, which survives uninstalling.
function hashStr(str) {
  let h1 = 0x811c9dc5;
  const step = Math.max(1, Math.floor(str.length / 4000));
  for (let i = 0; i < str.length; i += step) { h1 ^= str.charCodeAt(i); h1 = Math.imul(h1, 16777619); }
  return (h1 >>> 0).toString(36) + str.length.toString(36);
}
async function packImages(x, seen) {
  if (typeof x === 'string') {
    if (x.length > 2000 && x.startsWith('data:image')) {
      const k = 'img:' + hashStr(x);
      if (!seen.has(k)) { seen.add(k); if (!(await DB.get(k))) await DB.set(k, x); }
      return '@' + k;
    }
    return x;
  }
  if (Array.isArray(x)) { const o = []; for (const v of x) o.push(await packImages(v, seen)); return o; }
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = await packImages(x[k], seen); return o; }
  return x;
}
async function unpackImages(x) {
  if (typeof x === 'string') return x.startsWith('@img:') ? ((await DB.get(x.slice(1))) || '') : x;
  if (Array.isArray(x)) { const o = []; for (const v of x) o.push(await unpackImages(v)); return o; }
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = await unpackImages(x[k]); return o; }
  return x;
}
const BACKUP_EVERY = { '15': 15, '30': 30, '60': 60, '180': 180 };
async function makeBackup(reason = 'auto') {
  try {
    await saveNow();
    const state = await packImages(Hist.snap(), new Set());
    const ts = Date.now();
    const blocks = Object.values(S.pages).reduce((n, pg) => n + allBlocks(pg).length, 0);
    await DB.set('bk:' + ts, { ts, reason, pages: Object.keys(S.pages).length, blocks, state });
    S.lastBackup = ts; save();
    await pruneBackups();
    if (reason !== 'before-restore') fileBackupDaily();
    return ts;
  } catch (e) { console.warn('backup failed', e); if (reason === 'before-restore' || reason === 'manual') throw e; }
}
async function maybeBackup() {
  const every = (BACKUP_EVERY[S.settings.backupEvery] || 60) * 6e4;
  if ((S.editedAt || 0) > (S.lastBackup || 0) && Date.now() - (S.lastBackup || 0) >= every) await makeBackup('auto');
}
async function pruneBackups() {
  // Keep the newest 24, then one per day for 30 days.
  const keys = (await DB.keys('bk:')).sort().reverse();
  const keep = new Set(keys.slice(0, 24)), days = new Set();
  for (const k of keys.slice(24)) {
    const ts = +k.slice(3), day = new Date(ts).toDateString();
    if (Date.now() - ts < 30 * 864e5 && !days.has(day)) { days.add(day); keep.add(k); }
  }
  for (const k of keys) if (!keep.has(k)) await DB.del(k);
  // Remove stored images no backup uses any more.
  const used = new Set();
  for (const k of keep) JSON.stringify((await DB.get(k))?.state || {}).replace(/@(img:[a-z0-9]+)/g, (_, m) => used.add(m));
  for (const k of await DB.keys('img:')) if (!used.has(k)) await DB.del(k);
}
async function fileBackupDaily() {
  if (!platform.hasFileBackups) return;
  const day = new Date().toISOString().slice(0, 10);
  if (S.lastFileBackup === day) return;
  try {
    await platform.autoBackup(`aroga-auto-${day}.json`,backupJSON());
    S.lastFileBackup = day; save();
  } catch (e) { console.warn('file backup failed', e); }
}
async function listBackups() {
  const keys = (await DB.keys('bk:')).sort().reverse();
  const out = [];
  for (const k of keys) { const b = await DB.get(k); if (b) out.push(b); }
  return out;
}
async function restoreBackup(bk) {
  if (!await platform.confirm('Restore everything to ' + new Date(bk.ts).toLocaleString() + '?\nYour current version is saved first, so you can come back.')) return;
  try { await makeBackup('before-restore'); } catch (e) { return toast('Restore stopped: ' + e.message); }
  const st = await unpackImages(bk.state);
  S.pages = st.pages; S.order = st.order; S.daily = st.daily || {}; S.college = st.college;
  await saveNow(); Hist.flush(); Hist.dirty = true; Hist.flush();
  await rescheduleAll();
  go({ view: 'page', id: S.lastPage && S.pages[S.lastPage] ? S.lastPage : S.order[0] }, false);
  toast('Restored backup from ' + fmtWhen(bk.ts), [{ label: 'Undo', fn: undo }]);
}
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (m < 1440) return Math.round(m / 60) + ' h ago';
  return Math.round(m / 1440) + ' days ago';
}
const REASON = { auto: 'Automatic', manual: 'Manual', 'before-restore': 'Before a restore', 'sync-recovery':'Sync recovery copy' };
async function renderHistory() {
  Hist.flush();
  const v = settingsFrame('Version history','history','Your current version is backed up before a restore.',{
    label:'Backups & data',open:()=>{ if (stack.at(-1)?.section === 'backups') back(); else go({view:'settings',section:'backups'},false); }
  });
  const panel = settingsPanel('Saved backups','<div class="settings-form"><button class="btn primary" id="bkNow">Back up now</button></div><div id="bkList"><p class="panel-empty">Loading…</p></div>');
  v.append(panel);
  $('#bkNow').onclick = async () => { try { await makeBackup('manual'); toast('Backup saved'); if (route.view === 'history') renderHistory(); } catch (e) { toast('Backup failed: ' + e.message); } };
  const box = $('#bkList');
  let list;
  try { list = await listBackups(); }
  catch {
    if (!box.isConnected) return;
    box.replaceChildren(h('<p class="panel-empty">Could not load your backups.</p>'),settingsAction('repeat','Try again','Reload version history',renderHistory));
    return;
  }
  if (!box.isConnected) return;
  box.replaceChildren();
  if (!list.length) box.append(h(`<p class="empty-hint">No backups yet. The first one is made after you edit something.</p>`));
  let lastDay = '';
  list.forEach(bk => {
    const day = new Date(bk.ts).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    if (day !== lastDay) { lastDay = day; box.append(h(`<h3 class="settings-history-day">${esc(day)}</h3>`)); }
    const r = h(`<div class="item"><span style="font-size:20px">🕘</span><div class="grow">
      <div>${new Date(bk.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} <span class="meta">· ${ago(bk.ts)}</span></div>
      <div class="meta">${REASON[bk.reason] || bk.reason} · ${bk.pages} pages · ${bk.blocks} blocks</div></div>
      <button class="chip" data-a="r">Restore</button></div>`);
    r.querySelector('[data-a=r]').onclick = () => restoreBackup(bk);
    box.append(r);
  });
}
function historyContent(p) {
  return {title:p.title, icon:p.icon, iconImg:p.iconImg || null, cover:p.cover || null,
    blocks:p.blocks, archive:p.archive || [], archiveMode:p.archiveMode || 'ask'};
}
function historyKey(p) {
  return JSON.stringify(historyContent(p), (key,value) => {
    if (key === 'notifId') return undefined;
    if (typeof value === 'string' && value.length > 2000 && value.startsWith('data:image')) return '@img:' + hashStr(value);
    return value;
  });
}
async function pageHistory(p) {
  const list = await listBackups();
  const nowJson = historyKey(p);
  const versions = [];
  let prev = nowJson;
  for (const bk of list) {
    const old = bk.state.pages[p.id];
    if (!old) continue;
    const j = historyKey(old);
    if (j !== prev) { versions.push({ bk, old }); prev = j; }
  }
  const box = h(`<div><h3>🕘 History of “${esc(pageTitle(p))}”</h3></div>`);
  if (!versions.length) box.append(h(`<p class="empty-hint" style="padding:0 8px">No older versions of this page yet. Backups are made automatically while you work (Settings → Version history).</p>`));
  versions.forEach(({ bk, old }) => {
    const preview = allBlocks(old).map(b => b.text).filter(Boolean).slice(0, 2).join(' · ');
    const r = h(`<button class="mi"><span class="ic">🕘</span><span>${new Date(bk.ts).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' })}
      <small>${allBlocks(old).length} blocks · ${esc(preview.slice(0, 80))}</small></span></button>`);
    r.onclick = async () => {
      if (!await platform.confirm('Replace this page with the version from ' + new Date(bk.ts).toLocaleString() + '?')) return;
      const o = await unpackImages(old);
      Object.assign(p, historyContent(o));
      touch(p); closeSheet(); render(); rescheduleAll();
      toast('Page restored', [{ label: 'Undo', fn: undo }]);
    };
    box.append(r);
  });
  openSheet(box);
}

// ---------- Drag and drop (hold & move) ----------
// Blocks: hold a block (or drag its ⋮ button) and move it. Drop between blocks, inside a
// toggle, or onto a page link to move it into that page. Sidebar pages work the same way.
const Drag = {
  on: false,
  start(x, y, sourceEl, label) {
    this.on = true;
    platform.haptic();
    document.body.classList.add('dragging-now');
    this.ghost = h(`<div class="drag-ghost"></div>`); this.ghost.innerHTML = label;
    this.line = h(`<div class="drop-line"></div>`);
    document.body.append(this.ghost, this.line);
    this.src = sourceEl; sourceEl.classList.add('drag-src');
    this.move(x, y);
    const loop = () => {
      if (!this.on) return;
      const vh = innerHeight, edge = 70;
      if (this.y < edge) (this.scroller || window).scrollBy(0, -12);
      else if (this.y > vh - edge) (this.scroller || window).scrollBy(0, 12);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
  move(x, y) { this.x = x; this.y = y; this.ghost.style.transform = `translate(${x + 12}px, ${y - 18}px)`; },
  showLine(rect, where, indent = 0) {
    const l = this.line;
    document.querySelectorAll('.drop-into').forEach(e => e.classList.remove('drop-into'));
    if (!rect) { l.style.display = 'none'; return; }
    l.style.display = 'block';
    l.style.left = rect.left + indent + 'px'; l.style.width = rect.width - indent + 'px';
    l.style.top = (where === 'before' ? rect.top : rect.bottom) - 1 + 'px';
  },
  end() {
    this.on = false; this.endedAt = Date.now();
    document.body.classList.remove('dragging-now');
    this.ghost?.remove(); this.line?.remove();
    this.src?.classList.remove('drag-src');
    document.querySelectorAll('.drop-into').forEach(e => e.classList.remove('drop-into'));
  },
};
// Stop the page scrolling while dragging on a phone.
document.addEventListener('touchmove', e => { if (Drag.on) e.preventDefault(); }, { passive: false });

function holdToDrag(el, opts) {
  // opts: { canStart(e), label(), onMove(x,y), onDrop(), onTap() , handle }
  let timer = null, sx = 0, sy = 0, started = false, pressing = false, fromHandle = false;
  const point = e => e.touches ? e.touches[0] : e;
  const down = e => {
    if (e.button > 0 || !opts.canStart(e)) return;
    const pt = point(e); sx = pt.clientX; sy = pt.clientY; pressing = true; started = false;
    fromHandle = !!(opts.handle && opts.handle(e));
    clearTimeout(timer);
    timer = setTimeout(() => { if (pressing) { started = true; Drag.start(sx, sy, el, opts.label()); } }, fromHandle && !e.touches ? 120 : 380);
    if (!e.touches) { addEventListener('mousemove', move); addEventListener('mouseup', up, { once: true }); }
  };
  const move = e => {
    if (!pressing) return;
    const pt = point(e);
    if (!started) {
      if (Math.hypot(pt.clientX - sx, pt.clientY - sy) > 8) {
        if (!e.touches && fromHandle) { started = true; clearTimeout(timer); Drag.start(pt.clientX, pt.clientY, el, opts.label()); }
        else { pressing = false; clearTimeout(timer); }
      }
      return;
    }
    Drag.move(pt.clientX, pt.clientY); opts.onMove(pt.clientX, pt.clientY);
  };
  const up = () => {
    removeEventListener('mousemove', move);
    clearTimeout(timer);
    if (started) { started = false; pressing = false; opts.onDrop(); Drag.end(); return; }
    pressing = false;
  };
  el.addEventListener('touchstart', down, { passive: true });
  el.addEventListener('touchmove', move, { passive: true });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', () => { clearTimeout(timer); pressing = false; if (started) { started = false; Drag.end(); } });
  el.addEventListener('mousedown', down);
  // Long-press on Android also fires a context menu; use it as a fallback "hold" signal.
  el.addEventListener('contextmenu', e => { if (opts.canStart(e)) { e.preventDefault(); e.stopPropagation(); } });
}

function attachBlockDrag(el, p, b) {
  let target = null;
  const editing = e => { const t = e.target.closest?.('.txt'); return !!t; };
  holdToDrag(el, {
    handle: e => e.target.closest('.more') && e.target.closest('.block') === el,
    canStart: e => !Drag.on && e.target.closest('.block') === el && !editing(e) && !e.target.closest('input,a,.assign-chip,.remind'),
    label: () => { const t = b.type === 'page' ? '📄 ' + pageTitle(S.pages[b.pageId]) : (b.text || ({ image: '🖼 Image', link: '🔗 ' + (b.url || ''), divider: '— Divider' })[b.type] || 'Block'); return esc(t.slice(0, 60)); },
    onMove: (x, y) => {
      Drag.ghost.style.display = 'none';
      const under = document.elementFromPoint(x, y);
      Drag.ghost.style.display = '';
      let tb = under?.closest('#view .block');
      const emptyToggle = under?.closest('.toggle-empty');
      target = null;
      if (emptyToggle) {
        const tg = emptyToggle.closest('.block');
        const tgb = tg && findBlock(p, tg.dataset.id);
        if (tgb && tgb !== b && !containsBlock(b, tgb)) { target = { into: tgb }; emptyToggle.classList.add('drop-into'); Drag.showLine(null); return; }
      }
      if (!tb || tb === el || el.contains(tb)) return Drag.showLine(null);
      const tbBlock = findBlock(p, tb.dataset.id);
      if (!tbBlock) return Drag.showLine(null);
      const r = tb.getBoundingClientRect();
      const rel = (y - r.top) / r.height;
      if (tbBlock.type === 'page' && rel > .25 && rel < .75 && b.type !== 'page' || (tbBlock.type === 'page' && b.type === 'page' && rel > .3 && rel < .7)) {
        target = { page: S.pages[tbBlock.pageId] }; Drag.showLine(null); tb.classList.add('drop-into'); return;
      }
      if (isToggle(tbBlock.type) && !tbBlock.open && rel > .3 && rel < .7) {
        target = { into: tbBlock }; Drag.showLine(null); tb.classList.add('drop-into'); return;
      }
      // When hovering the open toggle's title row, use only that row's rectangle.
      const row = tb.querySelector(':scope > div > div') && isToggle(tbBlock.type) && tbBlock.open ? tb.querySelector(':scope > div > div') : tb;
      const rr = row.getBoundingClientRect();
      const where = y < rr.top + rr.height / 2 ? 'before' : 'after';
      if (isToggle(tbBlock.type) && tbBlock.open && where === 'after') { target = { into: tbBlock, first: true }; Drag.showLine(rr, 'after', 28); return; }
      target = { block: tbBlock, where };
      Drag.showLine(rr, where);
    },
    onDrop: () => {
      if (!target) return;
      if (target.page) {
        const dest = target.page;
        if (b.type === 'page') { if (S.pages[b.pageId]) movePage(S.pages[b.pageId], dest.id); }
        else { removeBlock(p, b); dest.blocks.push(b); touch(dest); }
        touch(p); renderPage(p); renderTree();
        return toast('Moved into ' + pageTitle(dest), [{ label: 'Open', fn: () => go({ view: 'page', id: dest.id }) }, { label: 'Undo', fn: undo }]);
      }
      removeBlock(p, b);
      if (target.into) { const c = (target.into.children = target.into.children || []); target.first ? c.unshift(b) : c.push(b); target.into.open = true; }
      else { const L = listOf(p, target.block); L.splice(L.indexOf(target.block) + (target.where === 'after' ? 1 : 0), 0, b); }
      touch(p); renderPage(p);
    },
  });
  el.querySelector(':scope > .more')?.addEventListener('click', e => { if (Drag.on || Date.now() - (Drag.endedAt || 0) < 350) e.stopImmediatePropagation(); }, true);
}
function findBlock(p, id) { let r = null; walk(p.blocks, x => { if (x.id === id) r = x; }); return r; }

function attachTreeDrag(row, pg) {
  let target = null;
  Drag.scroller = null;
  holdToDrag(row, {
    canStart: e => !Drag.on && !e.target.closest('.tog,.add'),
    label: () => `${ico(pg)} ${esc(pageTitle(pg))}`,
    onMove: (x, y) => {
      Drag.ghost.style.display = 'none';
      const under = document.elementFromPoint(x, y);
      Drag.ghost.style.display = '';
      const sb = $('.side-pages'), r0 = sb.getBoundingClientRect();
      if (y < r0.top + 60) sb.scrollBy(0, -10); else if (y > r0.bottom - 60) sb.scrollBy(0, 10);
      const tr = under?.closest('#tree .row');
      target = null;
      if (!tr || tr === row) return Drag.showLine(null);
      const t = S.pages[tr.dataset.id];
      if (!t || t.id === pg.id || descendants(pg.id).includes(t.id)) return Drag.showLine(null);
      const r = tr.getBoundingClientRect(), rel = (y - r.top) / r.height;
      if (rel > .28 && rel < .72) { target = { into: t }; Drag.showLine(null); tr.classList.add('drop-into'); return; }
      target = { sibling: t, where: rel <= .28 ? 'before' : 'after' };
      Drag.showLine(r, target.where, parseInt(tr.style.paddingLeft) || 0);
    },
    onDrop: () => {
      if (!target) return;
      if (target.into) { movePage(pg, target.into.id); toast('Moved into ' + pageTitle(target.into), [{ label: 'Undo', fn: undo }]); }
      else {
        const t = target.sibling;
        let beforeId = t.id;
        if (target.where === 'after') {
          const sibs = kids(t.parentId).filter(x => x.id !== pg.id);
          const nx = sibs[sibs.indexOf(t) + 1];
          beforeId = nx ? nx.id : '';
        }
        movePage(pg, t.parentId || null, beforeId);
      }
      render();
    },
  });
}

// ---------- Today / Reminders view ----------
function utilityHeading(ic, title, subtitle = '') {
  return h(`<header class="utility-heading"><span class="utility-mark">${icon(ic)}</span><div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div></header>`);
}
function allTodos() {
  const out = [];
  for (const id of S.order) {
    const p = S.pages[id]; if (!p || isInTrash(p)) continue;
    allBlocks(p).forEach(b => { if (isTask(b.type)) out.push({ p, b }); });
  }
  return out;
}
function todoRow({ p, b }) {
  const r = h(`<div class="item"><input type="checkbox" class="chk" ${b.checked ? 'checked' : ''}>
    <button class="grow" style="text-align:left"><div style="${b.checked ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(b.text || 'Untitled task')}</div>
    <div class="meta">${ico(p)} ${esc(pageTitle(p))}${b.remindAt ? ' · ⏰ ' + fmtWhen(b.repeat ? upcoming(b) : b.remindAt) + (b.repeat ? ' ↻' : '') : ''}</div></button></div>`);
  const check = $('input',r);
  check.setAttribute('aria-label',(b.checked ? 'Reopen ' : 'Complete ') + (b.text || 'task'));
  check.onchange = async e => {
    checkTask(p,b,e.target.checked);
    if (b.checked && !b.repeat) await cancelReminder(b); else if (!b.checked && b.remindAt) await scheduleReminder(p, b);
    renderToday();
  };
  r.querySelector('.grow').onclick = () => go({ view: 'page', id: p.id });
  return r;
}
function localDay(date = new Date()) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
const dayDate = key => new Date(key + 'T12:00:00');
function formatDay(key, options) {
  return dayDate(key).toLocaleDateString([], {month:'short', day:'numeric', ...options});
}
function dailyPage(key) {
  let p = Object.values(S.pages).find(pg => pg.dailyDate === key && !isInTrash(pg));
  if (!p) {
    p = newPage(null,key,'📅');
    p.dailyDate = key;
    p.blocks = [];
  }
  if (S.daily?.[key]) {
    p.blocks.push(...S.daily[key].map(task => blk('todo',task.text,{checked:task.checked})));
    delete S.daily[key];
    save();
  }
  return p;
}
function carryDailyTasks(today) {
  // Migrate unopened legacy checklists before collecting overdue work.
  Object.keys(S.daily || {}).filter(key => key < today).forEach(dailyPage);
  const past = Object.values(S.pages)
    .filter(p => p.dailyDate && p.dailyDate < today && !isInTrash(p))
    .sort((a,b) => a.dailyDate.localeCompare(b.dailyDate));
  const carried = [];
  for (const p of past) {
    function containsPin(b) {
      return !!(b.pinId || b.children?.some(containsPin));
    }
    function collect(list) {
      for (const b of [...list]) {
        if (isTask(b.type) && !b.checked && !containsPin(b) && (b.text.trim() || b.remindAt || b.children?.length)) {
          b.dailyOrigin ||= p.dailyDate;
          list.splice(list.indexOf(b),1);
          carried.push(b);
        } else if (b.children) collect(b.children);
      }
    }
    collect(p.blocks);
  }
  if (!carried.length) return;
  const target = dailyPage(today);
  target.blocks.unshift(...carried);
  target.updated = S.editedAt = Date.now();
  save();
}
let drawnDay, observedDay;
function renderDaily() {
  const today = localDay(), key = route.day || today;
  if (key === today) carryDailyTasks(today);
  drawnDay = key;
  const p = dailyPage(key);
  route.id = p.id;
  renderPage(p);
}
function pinEntries() {
  return Object.values(S.pages).filter(p => p.dailyPins?.length && !isInTrash(p))
    .flatMap(owner => owner.dailyPins.map(pin => ({owner,pin})));
}
function pinnedRows(p) {
  const box = h('<div class="pinned-rows"></div>');
  for (const {owner,pin} of pinEntries()) {
    const day = p.dailyDate;
    if (day < pin.start || (pin.end && day > pin.end) || allBlocks(p).some(b => b.pinId === pin.id)) continue;
    const row = h('<div class="pinned-row"><input class="chk" type="checkbox"><span></span></div>');
    const [check,label] = row.children;
    label.textContent = pin.title; check.setAttribute('aria-label',pin.title);
    check.checked = !!pin.done[day];
    check.onchange = () => { if (check.checked) pin.done[day] = true; else delete pin.done[day]; touch(owner); };
    row.append(pinOptions(owner,pin,day)); box.append(row);
  }
  return box;
}
function pinOptions(owner,pin,day) {
  const btn = h(`<button class="pin-options" aria-label="Pinned task options">${icon('pin')}</button>`);
  btn.onclick = () => managePin(owner,pin,day); return btn;
}
function managePin(owner,pin,day) {
  const box = h('<div class="pin-sheet"><h3></h3><form><label>Last day (included)<input type="date" required></label><button class="btn primary">Stop after this day</button></form><h4>History</h4><div class="pin-log"></div><button class="chip">Earlier days</button></div>');
  box.querySelector('h3').textContent = pin.title;
  const input = box.querySelector('input'); input.min = pin.start; input.value = pin.end || (day < pin.start ? pin.start : day);
  box.querySelector('form').onsubmit = e => {
    e.preventDefault(); if (!input.reportValidity()) return;
    pin.end = input.value; touch(owner); closeSheet(); render(); toast('Last day: '+pin.end);
  };
  const today = localDay(), last = pin.end && pin.end < today ? pin.end : today;
  const cursor = new Date(last+'T12:00:00'), log = box.querySelector('.pin-log'), earlier = box.lastChild;
  function appendDays() {
    for (let i=0; i<14 && localDay(cursor)>=pin.start; i++,cursor.setDate(cursor.getDate()-1)) {
      const date = localDay(cursor), row = h('<div><time></time><span></span></div>');
      row.firstChild.textContent = date;
      row.lastChild.textContent = pin.done[date] ? '✓ Done' : date === today ? 'Open' : 'Not done';
      log.append(row);
    }
    earlier.hidden = localDay(cursor)<pin.start;
  }
  earlier.onclick = appendDays; appendDays(); openSheet(box);
}
function dailyHeader(key) {
  const section = h(`<section class="daily utility-page">
    <div class="daily-nav"><button class="utility-icon" aria-label="Previous day">${icon('left')}</button><input type="date" aria-label="Task date"><button class="utility-icon" aria-label="Next day">${icon('right')}</button><button class="chip">Today</button></div></section>`);
  section.prepend(utilityHeading('daily','To-do Today',formatDay(key, {weekday:'long', year:'numeric'})));
  const [prev,pick,next,today] = section.querySelector('.daily-nav').children;
  function show(day) { closeSlash(); route.day = day === localDay() ? null : day; renderDaily(); if (day !== key) playEnter(day < key ? 'back' : 'fwd'); }
  function step(n) { const date = new Date(key+'T12:00:00'); date.setDate(date.getDate()+n); show(localDay(date)); }
  prev.onclick = () => step(-1); next.onclick = () => step(1); today.onclick = () => show(localDay());
  pick.value = key; pick.onchange = () => { if (pick.value) show(pick.value); };
  const entries = pinEntries();
  if (entries.length) {
    const pins = h(`<button class="chip pin-list">${icon('pin')} Pinned tasks</button>`);
    pins.onclick = () => menu('Pinned tasks',entries.map(({owner,pin}) => ({
      ic:'📌',label:pin.title+(pin.end ? ' · '+pin.end : ''),fn:()=>managePin(owner,pin,key)
    })));
    section.append(pins);
  }
  return section;
}
function dailyComposer(p) {
  const form = h('<form class="daily-compose"><button class="daily-command" type="button" aria-label="Add slash command">/</button><input dir="auto" aria-label="New task or slash command" placeholder="New task or /command"><button class="daily-add" type="submit">Add</button></form>');
  const [command,input] = form.children;
  function startCommand(query) {
    input.value = '';
    const b = addBlockAt(p,p.blocks.length,'text',query);
    renderPage(p); focusBlock(b.id,'end');
    const line = blockElOf(b.id).querySelector('.txt');
    openSlash(p,b,line,query.slice(1));
  }
  command.onclick = () => startCommand('/');
  input.oninput = () => { if (input.value.startsWith('/')) startCommand(input.value); };
  form.onsubmit = e => {
    e.preventDefault(); const value = input.value.trim(); if (!value) return;
    if (value.startsWith('/')) return startCommand(value);
    input.value = '';
    addBlockAt(p,p.blocks.length,'todo',value); renderPage(p);
    $('#view .daily-compose input').focus({preventScroll:true});
  };
  return form;
}
function refreshDailyDate() {
  if (!appReady || (!platform.desktop && document.hidden)) return;
  if (!document.hidden && (slashOpen() || !$('#sheetWrap').classList.contains('hidden'))) return;
  const today = localDay();
  if (route.view === 'daily') {
    if (route.day) {
      if (platform.desktop && observedDay !== today) { carryDailyTasks(today); renderDaily(); }
      observedDay = today;
      return;
    }
    if (drawnDay === today || (!platform.desktop && document.activeElement?.closest('#view .blocks'))) return;
    closeSlash();
    const input = $('.daily-compose input'), draft = input?.value, focused = input === document.activeElement;
    renderDaily();
    const nextInput = $('.daily-compose input');
    if (draft) nextInput.value = draft;
    if (focused) nextInput.focus({preventScroll:true});
  } else if (observedDay !== today) {
    carryDailyTasks(today);
    if (route.view === 'today') renderToday();
    if (route.view === 'college') renderCollege();
  }
  observedDay = today;
}
setInterval(refreshDailyDate,15000);

function movieSearch(p,b) {
  const box = h('<div><h3>Find a movie</h3><form class="daily-nav"><input type="search" placeholder="Movie title" required><button class="btn primary">Search</button></form><div class="movie-results" aria-live="polite"></div></div>');
  const input = box.querySelector('input'), results = box.lastChild;
  input.value = b.text || '';
  let serial = 0;
  box.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const title = input.value.trim(); if (!title) return;
    const request = ++serial; results.textContent = 'Searching…';
    try {
      const url = 'https://itunes.apple.com/search?country=us&media=movie&entity=movie&limit=12&term='+encodeURIComponent(title);
      const data = await platform.requestJson(url);
      if (request !== serial) return;
      results.textContent = data.results.length ? '' : 'No movies found. Try another title.';
      for (const movie of data.results) {
        const choice = h('<button class="movie-result"></button>');
        choice.textContent = movie.trackName + (movie.releaseDate ? ' ('+movie.releaseDate.slice(0,4)+')' : '');
        const src = (movie.artworkUrl100 || '').replace('100x100bb','600x600bb');
        if (src) { const img = document.createElement('img'); img.src = movie.artworkUrl100; img.alt = ''; choice.prepend(img); }
        choice.onclick = () => {
          const target = b.type === 'movie' || (b.type === 'text' && !b.text) ? b : addAfter(p,b);
          target.type = 'movie'; target.text = movie.trackName; target.src = src;
          touch(p); closeSheet(); renderPage(p);
        };
        results.append(choice);
      }
    } catch { if (request === serial) results.textContent = 'Search unavailable. Check your connection and try again.'; }
  };
  openSheet(box); input.focus();
}
function renderToday() {
  $('#crumbs').textContent = 'Reminders';
  const v = $('#view');
  const page = h('<div class="utility-page reminders-page"></div>');
  const heading = utilityHeading('bell','Reminders',formatDay(localDay(), {weekday:'long'}));
  page.append(heading); v.replaceChildren(page);
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const sod = +d; d.setDate(d.getDate()+1); const eod = +d;
  const todos = allTodos();
  const open = todos.filter(t => !t.b.checked);
  const due = b => b.repeat ? upcoming(b) : b.remindAt;
  const groups = [
    ['Overdue', open.filter(t => t.b.remindAt && !t.b.repeat && t.b.remindAt < sod).sort((a,b) => due(a.b) - due(b.b))],
    ['Today', open.filter(t => t.b.remindAt && (due(t.b) >= sod && due(t.b) < eod)).sort((a,b) => due(a.b) - due(b.b))],
    ['Upcoming', open.filter(t => t.b.remindAt && due(t.b) >= eod).sort((a, b) => due(a.b) - due(b.b))],
    ['Tasks without a date', open.filter(t => !t.b.remindAt)],
    ['Completed', todos.filter(t => t.b.checked).slice(-10).reverse()],
  ];
  const quick = h(`<div class="page-actions"><button class="btn primary">${icon('plus')} New reminder</button></div>`);
  quick.querySelector('button').onclick = () => {
    reminderSheet(null, blk('todo'), false, b => {
      const inbox = Object.values(S.pages).find(p => !isInTrash(p) && p.title === 'Inbox') || newPage(null,'Inbox','📥');
      inbox.blocks.push(b); return inbox;
    });

  };
  page.append(quick);
  groups.forEach(([name, list]) => {
    if (!list.length && name !== 'Today') return;
    const group = h(`<section class="utility-panel"><header class="panel-head"><h2>${name}</h2><span class="panel-count">${list.length}</span></header></section>`);
    if (name === 'Overdue') group.classList.add('overdue-panel');
    if (list.length) list.forEach(t => group.append(todoRow(t)));
    else group.append(h('<p class="panel-empty">No reminders scheduled for today.</p>'));
    page.append(group);
  });
}

// ---------- College ----------
const COLLEGE_DAYS = Array.from({length:7},(_,i) => new Date(2024,0,7+i,12));
const weekday = (i, width = 'long') => COLLEGE_DAYS[i].toLocaleDateString([], {weekday:width});
const collegeTime = value => new Date('2024-01-07T' + value).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
const collegeData = () => S.college || {classes:[], work:[]};
function saveCollege(data) {
  S.college = data;
  touch();
  Hist.flush();
  renderCollege();
}
function renderCollege() {
  $('#crumbs').textContent = 'College';
  const today = localDay(), weekdayToday = new Date().getDay();
  const selected = route.weekday ?? weekdayToday;
  const data = collegeData();
  const page = h('<div class="utility-page college-page"></div>');
  page.append(utilityHeading('college','College','Weekly classes, assignments and exams'));
  const schedule = h(`<section class="utility-panel"><header class="panel-head"><h2>Weekly schedule</h2>
    <button class="panel-action" aria-label="Add class">${icon('plus')} <span>Add class</span></button></header>
    <div class="week-days" role="group" aria-label="Day of the week"></div>
    <div class="college-day-heading"><h3>${esc(weekday(selected))}</h3>${selected === weekdayToday ? '<span>Today</span>' : ''}</div>
    <div class="college-list"></div></section>`);
  $('.panel-action',schedule).onclick = () => collegeForm('classes');
  const days = $('.week-days',schedule);
  COLLEGE_DAYS.forEach((_,day) => {
    const button = h(`<button aria-label="${esc(weekday(day))}" aria-pressed="${selected === day}">${esc(weekday(day,'short'))}</button>`);
    button.onclick = () => { route.weekday = day; renderCollege(); $('.week-days').children[day].focus({preventScroll:true}); };
    days.append(button);
  });
  const classes = data.classes.filter(row => row.day === selected).sort((a,b) => a.start.localeCompare(b.start));
  const classList = $('.college-list',schedule);
  for (const row of classes) {
    const item = h(`<button class="college-class">
      <span class="class-time">${esc(collegeTime(row.start))}<small>${esc(collegeTime(row.end))}</small></span>
      <span class="college-label"><strong>${esc(row.title)}</strong>${row.detail ? `<small>${esc(row.detail)}</small>` : ''}</span>
      <span class="college-edit">${icon('edit')}</span></button>`);
    item.setAttribute('aria-label','Edit class ' + row.title);
    item.onclick = () => collegeForm('classes',row);
    classList.append(item);
  }
  if (!classes.length) classList.append(h('<p class="panel-empty">No classes on this day.</p>'));
  page.append(schedule);

  const work = h(`<section class="utility-panel"><header class="panel-head"><h2>Assignments &amp; exams</h2>
    <button class="panel-action" aria-label="Add assignment or exam">${icon('plus')} <span>Add</span></button></header></section>`);
  $('.panel-action',work).onclick = () => collegeForm('work');
  const ordered = data.work.slice().sort((a,b) => a.date.localeCompare(b.date));
  const open = ordered.filter(row => !row.done), done = ordered.filter(row => row.done);
  function workRow(row) {
    const item = h(`<div class="college-work ${row.done ? 'is-done' : ''}">
      <label class="college-check"><input type="checkbox" class="chk" ${row.done ? 'checked' : ''}><span class="visually-hidden">${esc(row.done ? 'Reopen ' + row.title : 'Complete ' + row.title)}</span></label>
      <button class="college-work-edit"><span class="college-label"><strong>${esc(row.title)}</strong>
      <small>${row.kind === 'exam' ? 'Exam' : 'Assignment'}${row.detail ? ' · ' + esc(row.detail) : ''} · ${esc(formatDay(row.date,{year:'numeric'}))}</small></span>
      <span class="college-edit">${!row.done && row.date < today ? '<span class="due-label">Overdue</span>' : icon('edit')}</span></button></div>`);
    $('input',item).onchange = e => {
      row.done = e.target.checked;
      const keepCompletedOpen = row.done || $('.college-completed',work)?.open;
      saveCollege(data);
      const completed = $('.college-completed');
      if (completed && keepCompletedOpen) completed.open = true;
      $(`[data-college-id="${row.id}"] input`)?.focus({preventScroll:true});
    };
    item.dataset.collegeId = row.id;
    $('button',item).setAttribute('aria-label','Edit ' + row.title);
    $('button',item).onclick = () => collegeForm('work',row);
    return item;
  }
  if (open.length) work.append(...open.map(workRow));
  else work.append(h('<p class="panel-empty">No open assignments or exams.</p>'));
  if (done.length) {
    const completed = h(`<details class="college-completed"><summary>Completed <span class="panel-count">${done.length}</span></summary></details>`);
    completed.append(...done.map(workRow)); work.append(completed);
  }
  page.append(work); $('#view').replaceChildren(page);
}
function collegeForm(section, row = null) {
  const isClass = section === 'classes';
  const label = isClass ? 'class' : 'assignment or exam';
  const box = h(`<form class="college-form"><header class="action-head"><h3>${row ? 'Edit ' : 'Add '}${label}</h3>
    <button class="icon-btn" type="button" aria-label="Close form">${icon('close')}</button></header>
    <label class="field"><span>${isClass ? 'Class name' : 'Title'}</span><input name="title" required maxlength="140"></label>
    ${isClass ? `<label class="field"><span>Day</span><select name="day">${COLLEGE_DAYS.map((_,i) => `<option value="${i}">${esc(weekday(i))}</option>`).join('')}</select></label>
      <div class="college-time-fields"><label class="field"><span>Starts at</span><input name="start" type="time" required></label>
      <label class="field"><span>Ends at</span><input name="end" type="time" required></label></div>`
      : '<label class="field"><span>Type</span><select name="kind"><option value="assignment">Assignment</option><option value="exam">Exam</option></select></label><label class="field"><span>Date</span><input type="date" name="date" required></label>'}
    <label class="field"><span>${isClass ? 'Room or location' : 'Course or details'} (optional)</span><input name="detail" maxlength="180"></label>
    <div class="btns">${row ? '<button class="btn college-delete" type="button">Delete</button>' : ''}
    <button type="button" class="btn college-cancel">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
  const field = name => box.elements.namedItem(name);
  field('title').value = row?.title || '';
  field('detail').value = row?.detail || '';
  if (isClass) {
    field('day').value = row?.day ?? route.weekday ?? new Date().getDay();
    field('start').value = row?.start || '';
    field('end').value = row?.end || '';
    for (const name of ['start','end']) field(name).oninput = () => field('end').setCustomValidity('');
  } else {
    field('kind').value = row?.kind || 'assignment';
    field('date').value = row?.date || localDay();
  }
  field('title').oninput = () => field('title').setCustomValidity('');
  $('.icon-btn',box).onclick = $('.college-cancel',box).onclick = closeSheet;
  const finish = (data, focus) => {
    closeSheet(); saveCollege(data);
    $(focus)?.focus({preventScroll:true});
  };
  box.onsubmit = e => {
    e.preventDefault();
    const title = field('title').value.trim();
    if (!title) { field('title').setCustomValidity('Enter a title.'); return field('title').reportValidity(); }
    if (isClass && field('end').value <= field('start').value) {
      field('end').setCustomValidity('The end time must be after the start time.');
      return field('end').reportValidity();
    }
    const values = {id:row?.id || uid(), title, detail:field('detail').value.trim()};
    if (isClass) {
      Object.assign(values,{day:+field('day').value, start:field('start').value, end:field('end').value});
      route.weekday = values.day;
    } else Object.assign(values,{kind:field('kind').value, date:field('date').value, done:row?.done || false});
    const data = collegeData();
    data[section] = row ? data[section].map(entry => entry === row ? values : entry) : [...data[section],values];
    finish(data,isClass ? '.college-page .panel-action' : '.college-page [aria-label="Add assignment or exam"]');
  };
  if (row) $('.college-delete',box).onclick = async () => {
    if (!await platform.confirm('Delete "' + row.title + '"?')) return;
    const data = collegeData();
    data[section] = data[section].filter(entry => entry !== row);
    finish(data,isClass ? '.college-page .panel-action' : '.college-page [aria-label="Add assignment or exam"]');
  };
  openSheet(box);
}

// ---------- Search ----------
function renderSearch() {
  $('#crumbs').textContent = 'Search';
  const v = $('#view');
  const page = h('<div class="utility-page search-page"></div>');
  const field = h(`<label class="workspace-search">${icon('search')}<input type="search" aria-label="Search pages, notes and tasks" placeholder="Search pages, notes and tasks" autocomplete="off"></label>`);
  const box = $('input',field);
  const summary = h('<p class="search-summary" aria-live="polite"></p>');
  const res = h('<div class="search-results"></div>');
  const run = () => {
    const q = box.value.trim().toLowerCase();
    res.replaceChildren();
    const pages = S.order.map(id => S.pages[id]).filter(p => p && !isInTrash(p));
    const hits = [];
    for (const p of pages) {
      const inTitle = pageTitle(p).toLowerCase().includes(q);
      const blockHit = q && allBlocks(p).find(b => (b.course || b.scoreTitle || '').toLowerCase().includes(q) || (b.text || '').toLowerCase().includes(q) || (b.url || '').toLowerCase().includes(q) || (b.body || '').toLowerCase().includes(q));
      if (!q || inTitle || blockHit) hits.push({ p, snip: blockHit ? (blockHit.text || blockHit.url || blockHit.body) : '' });
    }
    hits.sort((a, b) => b.p.updated - a.p.updated);
    const shown = hits.slice(0, q ? 100 : 8);
    summary.textContent = !q ? 'Recently edited' : hits.length > shown.length ? `Showing ${shown.length} of ${hits.length} results` :
      `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`;
    shown.forEach(({ p, snip }) => {
      const title = p.dailyDate ? 'To-do · ' + formatDay(p.dailyDate,{year:'numeric'}) : pageTitle(p);
      const r = h(`<button class="search-result"><span class="nav-icon">${ico(p)}</span>
        <span class="college-label"><strong>${esc(title)}</strong><small>${esc(snip || 'Edited ' + fmtWhen(p.updated))}</small></span>
        <span class="menu-next">${icon('right')}</span></button>`);
      r.onclick = () => go({ view: 'page', id: p.id });
      res.append(r);
    });
    if (!hits.length) res.append(h(`<p class="panel-empty">${q ? 'Try another word or a shorter phrase.' : 'Pages will appear here after you edit them.'}</p>`));
  };
  box.oninput = run;
  page.append(utilityHeading('search','Search'), field, summary, res);
  v.replaceChildren(page); run();
  setTimeout(() => box.focus(), 50);
}

// ---------- Trash ----------
function renderTrash() {
  $('#crumbs').textContent = '🗑️ Trash';
  const v = $('#view'); v.replaceChildren(h(`<div class="h">🗑️ Trash</div>`));
  const list = S.order.map(id => S.pages[id]).filter(p => p && p.trashed);
  if (!list.length) v.append(h(`<p class="empty-hint">Trash is empty.</p>`));
  list.forEach(p => {
    const r = h(`<div class="item"><span style="font-size:20px">${ico(p)}</span><div class="grow"><div>${esc(pageTitle(p))}</div>
      <div class="meta">${descendants(p.id).length} pages inside</div></div>
      <button class="chip" data-a="r">Restore</button><button class="chip" data-a="d" style="color:var(--danger)">Delete</button></div>`);
    r.querySelector('[data-a=r]').onclick = async () => {
      p.trashed = false; if (p.parentId && !S.pages[p.parentId]) p.parentId = null; touch(p);
      for (const id of [p.id, ...descendants(p.id)]) for (const b of allBlocks(S.pages[id])) if (b.remindAt && !b.checked) await scheduleReminder(S.pages[id], b);
      renderTrash(); renderTree(); toast('Restored');
    };
    r.querySelector('[data-a=d]').onclick = async () => {
      if (!await platform.confirm(`Delete "${pageTitle(p)}" and everything inside forever?`)) return;
      for (const id of [p.id, ...descendants(p.id)]) { delete S.pages[id]; }
      S.order = S.order.filter(id => S.pages[id]); save(); renderTrash();
    };
    v.append(r);
  });
}

// ---------- Settings ----------
function applyTheme() {
  const t = S.settings.theme;
  try { localStorage.setItem('aroga.theme',t); } catch {}
  platform.saveTheme(t)?.catch(console.warn);
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.style.backgroundColor = dark ? '#191919' : '#ffffff';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#191919' : '#ffffff';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

const appUpdates=platform.updates && window.createArogaUpdates(platform.updates,saveNow);

const AROGA_VERSION = '1.10.10';
const SETTINGS_SECTIONS = [
  { id:'appearance', name:'Appearance & sidebar', icon:'appearance', detail:'Theme and shortcuts', group:'workspace', render:renderAppearanceSettings },
  { id:'inbox', name:'Inbox', icon:'archive', detail:'Connection, pairing and downloads', group:'workspace', render:body=>inbox.renderSettings(body) },
  { id:'sync', name:'Page sync', icon:'repeat', detail:'Keep your pages up to date across devices', group:'workspace', render:renderWorkspaceSync },
  { id:'backups', name:'Backups & data', icon:'history', detail:'Version history, export and import', group:'workspace', render:renderBackupSettings },
  { id:'reminders', name:'Reminders & sound', icon:'bell', detail:'Test notifications and manage alarms', group:'device', render:renderReminderSettings },
  { id:'updates', name:'App updates', icon:'down', detail:'Check for a new version', group:'device', render:renderUpdateSettings, available:()=>!!appUpdates },
  { id:'windows', name:'Windows', icon:'monitor', detail:'System tray and startup', group:'device', render:renderWindowsSettings, available:()=>platform.desktop },
  { id:'help', name:'Help & about', icon:'info', detail:'Keyboard shortcuts and app information', group:'device', render:renderHelpSettings },
];

function isSettingsView() { return route?.view === 'settings' || route?.view === 'history'; }
function openSettings(section) { go({view:'settings',section}); }
function settingsHome() {
  const prior = stack.at(-1);
  if (prior?.view === 'settings' && !prior.section) back();
  else go({view:'settings'},false);
}
function settingsFrame(title, ic, subtitle, parent) {
  const page = h('<div class="utility-page settings-page"></div>');
  const crumbs = $('#crumbs');
  if (parent) {
    crumbs.replaceChildren(h(`<button class="settings-crumb" type="button">${esc(parent.label)}</button>`),h('<span aria-hidden="true"> / </span>'),document.createTextNode(title));
    $('.settings-crumb',crumbs).onclick = parent.open;
    const link = h(`<button class="settings-back" type="button">${icon('back')} <span>${esc(parent.label)}</span></button>`);
    link.onclick = parent.open;
    page.append(link);
  } else crumbs.textContent = 'Settings';
  const heading = utilityHeading(ic,title,subtitle);
  $('h1',heading).tabIndex = -1;
  page.append(heading);
  $('#view').replaceChildren(page);
  return page;
}
function settingsPanel(title, content = '') {
  return h(`<section class="utility-panel settings-panel"><header class="panel-head"><h2>${esc(title)}</h2></header>${content}</section>`);
}
function settingsAction(ic, label, detail, run) {
  const button = h(`<button class="settings-row" type="button"><span class="nav-icon">${icon(ic)}</span><span class="settings-row-copy"><strong>${esc(label)}</strong><small>${esc(detail)}</small></span><span class="settings-row-arrow">${icon('right')}</span></button>`);
  button.onclick = run;
  return button;
}
function renderSettings() {
  const sections = SETTINGS_SECTIONS.filter(section=>!section.available || section.available());
  const section = sections.find(item=>item.id === route.section);
  if (section) {
    const body = settingsFrame(section.name,section.icon,section.detail,{label:'Settings',open:settingsHome});
    section.render(body);
    return;
  }
  const page = settingsFrame('Settings','settings','Manage your workspace and this device.');
  for (const [group,title] of [['workspace','Workspace'],['device','Device & app']]) {
    const panel = settingsPanel(title);
    for (const item of sections.filter(section=>section.group === group)) {
      const row = settingsAction(item.icon,item.name,item.detail,()=>openSettings(item.id));
      row.dataset.section = item.id;
      panel.append(row);
    }
    page.append(panel);
  }
}
function workspaceSnapshot() {
  const workspace=Hist.snap();
  for(const page of Object.values(workspace.pages)) {
    walk(page.blocks,block=>{delete block.alarmSound;delete block.notifId;});
    for(const entry of page.archive || []) walk([entry.block],block=>{delete block.alarmSound;delete block.notifId;});
  }
  return workspace;
}
function validateWorkspace({pages,order,daily,college}) {
  const data=readBackup({app:'aroga',version:1,state:{pages,order,daily,college,settings:{}}});
  return {pages:data.pages,order:data.order,daily:data.daily || {},college:data.college || {classes:[],work:[]}};
}
function applyWorkspace(workspace,key,baseline,recovery) {
  const entries=[[key,baseline]];
  if(recovery) {
    const ts=Date.now();
    const pages=Object.values(recovery.pages);
    entries.push(['bk:'+ts,{ts,reason:'sync-recovery',state:recovery,pages:pages.length,
      blocks:pages.reduce((count,page)=>count+allBlocks(page).length,0)}]);
  }
  if(!workspace) return DB.setMany(entries);
  const sounds=new Map();
  for(const page of Object.values(S.pages)) walk(page.blocks,block=>{
    if(block.alarmSound) sounds.set(block.id,block.alarmSound);
  });
  const next=cloneData(workspace);
  for(const page of Object.values(next.pages)) walk(page.blocks,block=>{
    if(block.alarm && sounds.has(block.id)) block.alarmSound=sounds.get(block.id);
  });
  const previous=S;
  const updated={...S,...next};
  S=updated;
  clearTimeout(saveTimer);
  const saved=DB.setMany([['state',updated],...entries]);
  Hist.reset();
  queueAlertSync();
  if(['inbox','settings','history'].includes(route.view)) {renderShortcuts();renderTree();}
  else render();
  return saved.catch(err=>{
    if(S===updated) {S=previous;render();}
    throw err;
  });
}
function syncTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
}
function paintSyncStatus(status) {
  const button=$('#pageSyncStatus');
  button.hidden=status.kind==='disabled';
  const title={synced:'Synced',syncing:'Syncing…',pending:'Pending sync',offline:"You're offline",upgrade:'Update sync',error:'Sync needs attention'};
  button.dataset.status=status.kind;
  button.textContent=status.kind==='synced'&&status.last ? 'Synced · '+syncTime(status.last) : title[status.kind] || '';
  button.title=status.message;
  button.onclick=()=>openSettings('sync');
  const panel=$('#workspaceSyncPanel');
  if(!panel) return;
  $('[role=status]',panel).textContent=status.message;
  $('[data-last-sync]',panel).textContent=status.last?'Last synced '+new Date(status.last).toLocaleString():'';
  const settings=pageSync.settings();
  const enabled=!!settings?.enabled, connected=!!inbox.connection();
  $('[data-sync-connect]',panel).hidden=connected;
  $('[data-sync-start]',panel).hidden=!connected || enabled || !!settings?.base;
  $('[data-sync-join]',panel).hidden=!connected || enabled || !!settings?.base;
  $('[data-sync-resume]',panel).hidden=!connected || enabled || !settings?.base;
  $('[data-sync-now]',panel).hidden=!enabled || !connected;
  $('[data-sync-share]',panel).hidden=!enabled || !connected || settings?.mode==='join';
  $('[data-sync-backup]',panel).hidden=!status.conflict;
  $('[data-sync-off]',panel).hidden=!enabled;
  $('[data-sync-upgrade]',panel).hidden=!connected || status.kind!=='upgrade';
}
function renderWorkspaceSync(body) {
  const panel=settingsPanel('Sync between devices','<p class="settings-note"><strong role="status"></strong><small data-last-sync></small></p>');
  panel.id='workspaceSyncPanel';
  const add=(id,ic,title,detail,action)=>{
    const row=settingsAction(ic,title,detail,()=>Promise.resolve().then(action).catch(err=>toast(err.message)));
    row.setAttribute('data-sync-'+id,'');
    panel.append(row);
  };
  add('connect','link','Connect Inbox','Connect both devices to your private Worker',()=>openSettings('inbox'));
  add('start','repeat','Start with this device','Use this device’s pages to start the shared workspace',()=>syncSetup(false));
  add('join','link','Join an existing workspace','Enter the sync key from your other device',()=>syncSetup(true));
  add('resume','repeat','Resume sync','Reconnect to your shared workspace',()=>pageSync.resume());
  add('now','repeat','Sync now','Check for changes and send pending edits',()=>pageSync.refresh());
  add('share','copy','Show sync key','Use this key to join from your other device',showSyncKey);
  add('upgrade','up','Update Inbox Worker','Enable page sync and instant Inbox refresh',upgradeInboxWorker);
  add('backup','down','Export recovery copy','Save the version kept when changes overlapped or a device joined',()=>{
    const state=pageSync.settings()?.conflict;
    if(state) return platform.exportBackup('aroga-sync-recovery.json',JSON.stringify({app:'aroga',version:1,state:{...state,settings:{}}}));
  });
  add('off','close','Turn off sync here','Keep this device’s pages and stop sending changes',()=>pageSync.disable());
  body.append(panel);
  paintSyncStatus(pageSync.status());
}
function syncSetup(join) {
  const label=join?'Join shared pages':'Start page sync';
  const box=h(`<form class="action-menu inbox-wizard"><h3>${label}</h3><p class="menu-note">${join
    ? 'On the first device, open Settings → Page sync → Show sync key. Paste the key here.'
    : 'Start on the device that has the pages you want to share. Aroga encrypts the workspace on this device before sending it to your connected Worker.'}</p>
    ${join?'<label class="field"><span>Sync key</span><input type="password" required autocomplete="off" spellcheck="false" maxlength="64"></label><label class="shortcut-choice"><span>Keep pages already on this device</span><input type="checkbox" checked></label><p class="menu-note">Turn this off to use the shared pages. Aroga keeps a recovery copy of your current pages.</p>':''}
    <p class="menu-note wizard-status" role="status"></p><div class="btns"><button class="btn" type="button">Cancel</button><button class="btn primary">${label}</button></div></form>`);
  $('button[type=button]',box).onclick=closeSheet;
  box.onsubmit=async event=>{
    event.preventDefault();
    const button=$('.primary',box);
    if(button.disabled) return;
    button.disabled=true;
    try {
      const key=join?$('input[type=password]',box).value.trim().toLowerCase():pageSync.newKey();
      await pageSync.configure(key,join?'join':'start',join&&$('input[type=checkbox]',box).checked);
      if(join) closeSheet();
      else showSyncKey();
    } catch(err) { $('[role=status]',box).textContent=err.message; }
    finally {button.disabled=false;}
  };
  openSheet(box);
}
function showSyncKey() {
  const box=h('<div class="action-menu inbox-wizard"><h3>Sync key</h3><p class="menu-note">Keep this key private. On your other device, open Settings → Page sync → Join an existing workspace.</p><label class="field"><span>Sync key</span><input type="password" readonly></label><div class="btns wizard-actions"><button class="btn">Done</button><button class="btn">Show key</button><button class="btn primary">Copy key</button></div></div>');
  const [done,reveal,copy]=$('.btns',box).querySelectorAll('button');
  const field=$('input',box);
  done.onclick=closeSheet;
  reveal.onclick=()=>{
    const show=field.type==='password';
    field.type=show?'text':'password';
    field.value=show?pageSync.settings()?.key || '':'';
    reveal.textContent=show?'Hide key':'Show key';
  };
  copy.onclick=()=>navigator.clipboard.writeText(pageSync.settings()?.key || '').then(()=>toast('Sync key copied')).catch(err=>toast(err.message));
  openSheet(box);
  const observer=new MutationObserver(()=>{
    if(box.isConnected&&!box.closest('#sheetWrap.hidden,#sheetWrap.closing')) return;
    field.value='';observer.disconnect();
  });
  observer.observe($('#sheetWrap'),{attributes:true,attributeFilter:['class']});
  observer.observe($('#sheet'),{childList:true});
}
function upgradeInboxWorker() {
  const using=inbox.connection();
  if(!using) return toast('Connect Inbox first.');
  const {upgradeTokenTemplate,requestWith,upgrade}=window.arogaCloudflareSetup;
  const box=h('<form class="action-menu inbox-wizard"><h3>Update your Inbox Worker</h3><p class="menu-note">This enables live Inbox updates and page sync on your existing connection.</p><ol class="wizard-instructions"><li>Click <strong>Open Cloudflare</strong> and sign in.</li><li>Select the account that owns your Inbox and set the token to expire in seven days.</li><li>Create the token and paste it here once.</li></ol><label class="field"><span>Temporary Cloudflare token</span><input required type="password" autocomplete="off" spellcheck="false"></label><p class="menu-note wizard-status" role="status"></p><div class="btns wizard-actions"><button type="button" class="btn">Cancel</button><button type="button" class="btn">Open Cloudflare</button><button class="btn primary">Update Worker</button></div></form>');
  const [cancel,link,submit]=box.querySelectorAll('button');
  cancel.onclick=closeSheet;
  link.onclick=()=>platform.openCloudflare(upgradeTokenTemplate);
  box.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled) return;
    const field=$('input',box), status=$('[role=status]',box), token=field.value.trim();
    field.value='';
    if(!/^[!-~]{20,4096}$/.test(token)) {status.textContent='Enter the full temporary token from Cloudflare.';return;}
    submit.disabled=true;
    status.textContent='Updating the Worker…';
    try {
      const response=await fetch('./inbox-worker.json');
      if(!response.ok) throw new Error('The Worker package is unavailable.');
      const bundle=await response.json();
      if(typeof bundle.source!=='string'||!bundle.source) throw new Error('The Worker package is unavailable.');
      if(inbox.connection()!==using) throw new Error('The Inbox connection changed. Try again.');
      await upgrade(requestWith(platform.inboxNative,token),using.url,bundle.source);
      inbox.reconnectEvents();pageSync.refresh();
      if(box.isConnected) closeSheet();
      toast('Inbox Worker updated');
    } catch(err) {status.textContent=err.message;}
    finally {submit.disabled=false;}
  };
  openSheet(box);
}
function renderAppearanceSettings(body) {
  const theme = settingsPanel('Theme',`<div class="settings-form">
    <label class="field"><span>Color mode</span><select id="th"><option value="system">Follow system</option><option value="light">Light</option><option value="dark">Dark</option></select></label></div>`);
  const select = $('#th',theme);
  select.value = S.settings.theme;
  select.onchange = () => { S.settings.theme=select.value; save(); applyTheme(); };
  const shortcuts = settingsPanel('Sidebar shortcuts','<p class="settings-note">Choose which shortcuts appear above your pages on this device.</p>');
  shortcuts.append(...SHORTCUTS.map(shortcutChoice));
  body.append(theme,shortcuts);
}
function renderBackupSettings(body) {
  const automatic = settingsPanel('Automatic backups',`<p class="settings-note">Last automatic backup <strong>${S.lastBackup ? esc(ago(S.lastBackup)) : 'Not yet'}</strong></p>
    <div class="settings-form"><label class="field"><span>Minimum time between backups</span><select id="bkEvery">
      <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 hour</option><option value="180">3 hours</option>
    </select></label></div>`);
  const frequency = $('#bkEvery',automatic);
  frequency.value = S.settings.backupEvery || '60';
  frequency.onchange = () => { S.settings.backupEvery=frequency.value; save(); };
  automatic.append(settingsAction('history','Version history','Make a backup now or restore an earlier version',()=>go({view:'history'})));
  const transfer = settingsPanel('Move or restore your data');
  const importFile = async () => {
    if (!platform.desktop) return $('#importInput').click();
    try {
      const data = await platform.openBackup();
      if (data != null) await importBackup(data);
    } catch (err) { toast('Import failed: '+(err.message || err)); }
  };
  transfer.append(
    settingsAction('down','Export backup','Save a JSON copy before moving to another device',exportBackup),
    settingsAction('up','Import backup','Restore your workspace from a JSON backup',importFile)
  );
  body.append(automatic,transfer);
}
function renderReminderSettings(body) {
  const notifications = settingsPanel('Notifications');
  notifications.append(settingsAction('bell','Test reminder','Send a notification in 10 seconds',async () => {
    try {
      if (!await ensureNotifPermission()) return toast('Notifications are unavailable');
      await platform.testReminder();
      toast('Test reminder in 10 seconds');
    } catch (err) { toast('Reminder setup: '+(err.message || err)); }
  }));
  body.append(notifications);
  if (platform.desktop) {
    const alarms = settingsPanel('Alarm sound');
    alarms.append(
      settingsAction('folder','Choose alarm sound','Select a WAV file for Windows alarms',async () => {
        try { const name=await platform.pickDesktopAlarm(); if (name) toast(name); }
        catch (err) { toast(err.message || err); }
      }),
      settingsAction('close','Stop alarm','Silence any alarm currently ringing',async () => {
        try { await platform.stopAlarm(); toast('Alarm stopped'); }
        catch (err) { toast(err.message || err); }
      })
    );
    body.append(alarms);
  }
}
function renderUpdateSettings(body) {
  const panel = settingsPanel('Installed version',`<div class="app-updates settings-form">
    <p class="settings-version">Aroga v${AROGA_VERSION}</p>
    <div class="page-actions"><button class="btn" data-check-update>Check for updates</button>
      <button class="btn primary" data-install-update hidden>Install update</button></div>
    <p class="empty-hint" role="status" aria-live="polite"></p>
    <progress aria-label="Update download progress" hidden></progress>
    <p class="empty-hint" data-update-notes hidden></p></div>`);
  body.append(panel);
  appUpdates.mount($('.app-updates',panel));
}
function renderWindowsSettings(body) {
  const panel = settingsPanel('Startup & system tray',`
    <label class="shortcut-choice settings-switch"><span><strong>Close to system tray</strong><small>Keep reminders running when the window closes</small></span><input id="trayMode" type="checkbox" disabled></label>
    <label class="shortcut-choice settings-switch"><span><strong>Start with Windows</strong><small>Open Aroga when you sign in</small></span><input id="autoStart" type="checkbox" disabled></label>
    <p class="settings-note" role="status">Loading Windows preferences…</p><button class="panel-action" type="button" hidden>Try again</button>`);
  body.append(panel);
  const tray=$('#trayMode',panel), start=$('#autoStart',panel), status=$('[role="status"]',panel), retry=$('.panel-action',panel);
  async function refresh() {
    tray.disabled=start.disabled=retry.disabled=true;
    status.textContent='Loading Windows preferences…';
    try {
      const settings=await platform.desktopSettings();
      tray.checked=settings.closeToTray;
      start.checked=settings.autoStart;
      status.textContent='';
      retry.hidden=true;
      tray.disabled=start.disabled=false;
    } catch {
      status.textContent='Could not read Windows preferences.';
      retry.hidden=retry.disabled=false;
    }
  }
  const set = input => async () => {
    input.disabled=true;
    try { await platform.setDesktopSetting(input.id,input.checked); }
    catch (err) { toast(err.message || err); await refresh(); return; }
    input.disabled=false;
  };
  tray.onchange=set(tray);
  start.onchange=set(start);
  retry.onclick=refresh;
  refresh();
}
function renderHelpSettings(body) {
  const shortcuts = settingsPanel('Writing shortcuts',`<dl class="settings-shortcuts">
    <div><dt><kbd>/</kbd></dt><dd>Open the block commands.</dd></div>
    <div><dt><kbd>#</kbd> then Space</dt><dd>Start a heading.</dd></div>
    <div><dt><kbd>[]</kbd> then Space</dt><dd>Start a to-do.</dd></div>
    <div><dt><kbd>-</kbd> or <kbd>1.</kbd> then Space</dt><dd>Start a list.</dd></div>
    <div><dt><kbd>&gt;</kbd> then Space</dt><dd>Start a quote.</dd></div>
    <div><dt><kbd>---</kbd> then Space</dt><dd>Insert a divider.</dd></div>
    <div><dt><kbd>Ctrl / Cmd</kbd> + <kbd>K</kbd></dt><dd>Search your workspace.</dd></div>
  </dl><p class="settings-note">Paste a link to save it. Open a block’s ⋮ menu for more options, or hold the block to move it. Use the undo and redo buttons at the top of a page to step through edits.</p>`);
  const about = settingsPanel('About Aroga',`<div class="settings-form">
    <p class="settings-version">Aroga v${AROGA_VERSION}</p>
    <p class="settings-note">Pages and backups are stored on this device. Inbox transfers use your connected Worker.</p>
    <p class="settings-note">Open-source software used: Capacitor (MIT), Emojibase emoji data (MIT), and Project Nayuki’s QR Code generator (MIT). Website logos use public icons from Google’s favicon service to label your pages.</p>
  </div>`);
  body.append(shortcuts,about);
}
function backupJSON() {
  const {theme,backupEvery,recentEmoji} = S.settings;
  const {pages,order,lastPage,nextNotif,daily,college} = S;
  return JSON.stringify({app:'aroga',version:1,exported:Date.now(),state:{
    pages,order,lastPage,nextNotif,daily,college,settings:{theme,backupEvery,recentEmoji}
  }});
}
async function exportBackup() {
  try {
    await saveNow();
    const name = `aroga-backup-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
    if ((await platform.exportBackup(name,backupJSON())).saved) toast('Backup exported');
  } catch (err) { toast('Export failed: ' + err.message); }
}
function readBackup(j) {
  const fail = () => { throw new Error('Invalid or incomplete Aroga backup'); };
  const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]+$/.test(x) && !(x in Object.prototype);
  const validDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && localDay(dayDate(x)) === x;
  const validTime = x => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  if (j?.app !== 'aroga' || j.version !== 1 || !obj(j.state)) fail();
  const state = j.state;
  if (!obj(state.pages) || !Array.isArray(state.order) || !obj(state.settings)) fail();
  if (state.settings.shortcuts != null && (!obj(state.settings.shortcuts) ||
    SHORTCUTS.some(({view}) => Object.hasOwn(state.settings.shortcuts,view) && typeof state.settings.shortcuts[view] !== 'boolean'))) fail();
  if (state.college != null) {
    const {classes,work} = state.college;
    if (!obj(state.college) || !Array.isArray(classes) || !Array.isArray(work)) fail();
    const entries = [...classes,...work];
    if (entries.some(row => !obj(row) || !id(row.id) || typeof row.title !== 'string' || !row.title.trim() || typeof row.detail !== 'string') ||
      new Set(entries.map(row => row.id)).size !== entries.length) fail();
    if (classes.some(row => !Number.isInteger(row.day) || row.day < 0 || row.day > 6 || !validTime(row.start) || !validTime(row.end) || row.start >= row.end) ||
      work.some(row => !['assignment','exam'].includes(row.kind) || !validDay(row.date) || typeof row.done !== 'boolean')) fail();
  }
  if (state.daily != null && (!obj(state.daily) || Object.entries(state.daily).some(([day,rows]) =>
    !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(rows) ||
    rows.some(r => !obj(r) || typeof r.text !== 'string' || typeof r.checked !== 'boolean')))) fail();
  const ids = Object.keys(state.pages), ordered = new Set(state.order);
  if (state.order.length !== ids.length || ordered.size !== ids.length || ids.some(k => !ordered.has(k))) fail();
  const blocks = new Set();
  function imageSource(x) {
    return !x || (typeof x === 'string' && (/^data:image\/[\w.+-]+;base64,[a-z0-9+/=\s]+$/i.test(x) || /^https?:\/\/[^\s"'<>\\]+$/i.test(x)));
  }
  function checkBlock(b, depth) {
    if (depth > 100 || !obj(b) || !id(b.id) || blocks.has(b.id) || !id(b.type) || typeof b.text !== 'string') fail();
    blocks.add(b.id);
    for (const key of ['course','scoreTitle','body','scale','emoji','url']) if (b[key] != null && typeof b[key] !== 'string') fail();
    if (b.url && !/^https?:\/\//i.test(b.url)) fail();
    if (!imageSource(b.src)) fail();
    if (b.remindAt != null && (!Number.isFinite(b.remindAt) || !Number.isFinite(+new Date(b.remindAt)))) fail();
    if (b.dailyOrigin != null && !validDay(b.dailyOrigin)) fail();
    if (b.repeat && !['daily','weekly'].includes(b.repeat)) fail();
    if (b.alarmSound && (!obj(b.alarmSound) || typeof b.alarmSound.name !== 'string' || !/^content:\/\//.test(b.alarmSound.uri))) fail();
    if (b.type === 'grades' && (!Array.isArray(b.items) || b.items.some(it => !obj(it) || typeof it.name !== 'string' || !Number.isFinite(it.max) || (it.score != null && !Number.isFinite(it.score))))) fail();
    if (b.type === 'score' && ((b.score != null && !Number.isFinite(b.score)) || !Number.isFinite(b.max))) fail();
    if (b.rating && (!obj(b.rating) || !Number.isFinite(b.rating.v) || ![5,10,100].includes(b.rating.max))) fail();
    if (b.opts && !obj(b.opts)) fail();
    if (b.children != null) { if (!Array.isArray(b.children)) fail(); b.children.forEach(c => checkBlock(c, depth+1)); }
    if (isToggle(b.type) && typeof b.body === 'string') {
      b.children = b.body ? [blk('text',b.body)] : []; delete b.body;
    }
  }
  const checked = new Set();
  for (const k of ids) {
    const p = state.pages[k];
    if (!id(k) || !obj(p) || p.id !== k || typeof p.title !== 'string' || !Array.isArray(p.blocks) ||
      !imageSource(p.cover) || !imageSource(p.iconImg) || (p.icon != null && typeof p.icon !== 'string')) fail();
    if (p.dailyDate != null && (typeof p.dailyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.dailyDate))) fail();
    if (p.dailyPins != null && (!Array.isArray(p.dailyPins) || p.dailyPins.some(pin =>
      !obj(pin) || !id(pin.id) || typeof pin.title !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(pin.start) ||
      (pin.end != null && (!/^\d{4}-\d{2}-\d{2}$/.test(pin.end) || pin.end < pin.start)) || !obj(pin.done)))) fail();
    const path = new Set(); let parent = k;
    while (parent != null && !checked.has(parent)) {
      if (!id(parent) || !Object.hasOwn(state.pages,parent) || path.has(parent)) fail();
      path.add(parent); parent = state.pages[parent]?.parentId;
    }
    path.forEach(x => checked.add(x));
    p.blocks.forEach(b => checkBlock(b,0));
    if (p.archive != null) {
      if (!Array.isArray(p.archive)) fail();
      for (const e of p.archive) {
        if (!obj(e) || !Array.isArray(e.path) || e.path.some(s => typeof s !== 'string')) fail();
        checkBlock(e.block,0);
      }
    }
  }
  if (state.settings.recentEmoji != null && (!Array.isArray(state.settings.recentEmoji) || state.settings.recentEmoji.some(e => typeof e !== 'string'))) fail();
  return state;
}

async function importBackup(data) {
  try {
    const j = JSON.parse(data);
    const restored = readBackup(j);
    if (!await platform.confirm('Replace everything in the app with this backup?')) return;
    await makeBackup('before-restore');
    clearTimeout(saveTimer);
    const {theme,backupEvery,recentEmoji} = restored.settings;
    restored.settings = {theme:theme || 'system',backupEvery,recentEmoji,migratedTaskAlerts:S.settings.migratedTaskAlerts};
    restored.lastBackup = 0; restored.lastFileBackup = null; restored.editedAt = Date.now();
    await DB.set('state', restored);
    S = restored; stack.length = 0; Hist.reset(); applyTheme(); queueAlertSync(); pageSync.changed();
    go({ view: 'page', id: S.lastPage && S.pages[S.lastPage] ? S.lastPage : S.order[0] }, false);
    toast('Backup restored');
  } catch (err) { toast('Import failed: ' + err.message); }
}
$('#importInput').onchange = async e => {
  const file = e.target.files[0];
  if (file) {
    try { await importBackup(await file.text()); } catch (err) { toast('Import failed: ' + err.message); }
  }
};

// ---------- Welcome content ----------
function seed() {
  const w = newPage(null, 'Welcome to Aroga', '👋');
  w.blocks = [
    blk('callout', 'This is your space to organize your day. Everything is saved on your phone.', { emoji: '💡' }),
    blk('h2', 'Quick start'),
    blk('todo', 'Tap here and type / to see all commands'),
    blk('todo', 'Type [] then space to make a to-do'),
    blk('todo', 'Type /remind to get a notification for a task'),
    blk('todo', 'Type /image to add a photo, or /link to save a website'),
    blk('todo', 'Type /page to make a page inside this page (like a folder)'),
    blk('h2', 'Shortcuts'),
    blk('bullet', '# + space → big heading'),
    blk('bullet', '- + space → bullet list'),
    blk('bullet', '1. + space → numbered list'),
    blk('bullet', '> + space → quote'),
    blk('bullet', '--- → divider line'),
    blk('bullet', 'Tap ⋮ next to a block to move, duplicate or delete it'),
    blk('toggle', 'Tip: tap the arrow to open a toggle', { children: [blk('text', 'Toggles hide details until you need them.'), blk('todo', 'You can put to-dos and any / command in here')] }),
    blk('bullet', 'Hold any block and drag it to move it'),
    blk('text'),
  ];
  const daily = newPage(null, 'My Day', '☀️');
  daily.blocks = [blk('h2', 'Today'), blk('todo', ''), blk('h2', 'Notes'), blk('text')];
  const work = newPage(null, 'Work', '💼');
  const proj = newPage(work.id, 'Projects', '🚀');
  work.blocks = [blk('text', 'Put work pages inside this page, like a folder.'), blk('page', '', { pageId: proj.id }), blk('text')];
  newPage(null, 'Inbox', '📥');
  return w;
}

// ---------- Wiring ----------
$('#openSide').onclick = openSide;
$('#closeSide').onclick = closeSide;
$('#scrim').onclick = closeSide;
function closeViewer() { const v = $('#viewer'); if (v.classList.contains('closing')) return; v.classList.add('closing'); closeViewer.timer = setTimeout(() => v.classList.add('hidden'), reduceMotion.matches ? 0 : 160); }
$('#viewer').onclick = closeViewer;
$('#pageMenuBtn').onclick = () => {
  const p = S.pages[route.id];
  if (!p) return;
  if (route.view === 'page') pageMenu(p);
  else if (route.view === 'daily') menu('Daily list options', [
    {ic:'📌',label:'Manage pinned tasks',next:true,fn:() => $('.pin-list')?.click()},
    {ic:'🗄',label:'Open task archive',fn:() => go({view:'archive', id:p.id})},
    {ic:'🕘',label:'List history',detail:'View saved versions of this list',next:true,fn:() => pageHistory(p)},
    {ic:'⚙️',label:'Customize sidebar shortcuts',next:true,fn:shortcutSettings},
  ].filter(item => item.ic !== '📌' || $('.pin-list')), {hint:formatDay(p.dailyDate,{weekday:'long',year:'numeric'})});
};
navButton($('.nav-search'),'Search','search','<kbd>Ctrl K</kbd>');
navButton($('.side-utilities [data-view=settings]'),'Settings','settings');
navButton($('.side-utilities [data-view=trash]'),'Trash','trash');
$('#editShortcuts').innerHTML = icon('sliders');
$('#editShortcuts').onclick = shortcutSettings;
$('#pageMenuBtn').innerHTML = icon('more');
syncSidebar();
const addRoot = () => { const p = newPage(null); go({ view: 'page', id: p.id }); focusTitle(); };
$('#addRoot').onclick = addRoot; $('#addRoot2').onclick = addRoot;
$('#fab').onclick = () => menu('Create', [
  { ic: '📄', label: 'New page', fn: addRoot },
  ...(route.view === 'page' ? [{ ic: '📑', label: 'New page inside this one', fn: () => { const p = S.pages[route.id]; const c = newPage(p.id); expanded.add(p.id); saveExpanded(); p.blocks.push(blk('page', '', { pageId: c.id })); touch(p); go({ view: 'page', id: c.id }); focusTitle(); } }] : []),
  { ic: '⏰', label: 'New reminder', fn: () => { go({ view: 'today' }); $('#view .btn.primary').click(); } },
  { ic: '🔍', label: 'Search', fn: () => go({ view: 'search' }) },
]);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { back(); return; }
  if (!$('#sheetWrap').classList.contains('hidden')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); go({ view: 'search' }); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  if (platform.desktop && e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); addRoot(); }
});
// Swipe from left edge opens the sidebar.
let tx = null;
document.addEventListener('touchstart', e => { tx = e.touches[0].clientX < 24 ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener('touchmove', e => { if (tx !== null && e.touches[0].clientX - tx > 60) { openSide(); tx = null; } }, { passive: true });
platform.onLifecycle(active => {
  if (!appReady) return;
  pageSync.lifecycle(active);
  if (active) { refreshDailyDate(); queueAlertSync(); }
  else { Hist.flush(); saveNow().catch(console.warn); rescheduleAll().catch(console.warn); maybeBackup(); }
});
$('#undoBtn').onclick = undo;
$('#redoBtn').onclick = redo;
// Back up after a few quiet minutes too (in case the app is never sent to the background).
setInterval(() => { if (Date.now() - (S.editedAt || 0) > 4 * 6e4) maybeBackup(); }, 6e4);

platform.back(() => { if (!back()) platform.minimize(); });

// ---------- Boot ----------
(async () => {
  try { await DB.open(); const saved = await DB.get('state'); if (saved) S = { ...S, ...saved }; }
  catch (e) { toast('Storage unavailable: ' + e.message); }
  if (!shortcutPrefs && S.settings.shortcuts) {
    shortcutPrefs = S.settings.shortcuts;
    platform.localWrite('aroga.shortcuts',shortcutPrefs);
  }
  delete S.settings.shortcuts;
  applyTheme();
  // v1.2: toggles hold blocks instead of plain text.
  Object.values(S.pages).forEach(pg => walk(pg.blocks, b => {
    if (isToggle(b.type) && typeof b.body === 'string') { b.children = b.body ? [blk('text', b.body)] : []; delete b.body; }
  }));
  observedDay = localDay();
  carryDailyTasks(observedDay);
  Hist.reset();
  setTimeout(() => maybeBackup(), 1000);
  let start;
  if (!S.order.length) start = seed().id;
  else start = S.lastPage && S.pages[S.lastPage] && !isInTrash(S.pages[S.lastPage]) ? S.lastPage : S.order.find(id => !isInTrash(S.pages[id]));
  go(start ? { view: 'page', id: start } : { view: 'today' }, false);
  appReady = true;
  pageSync.init();
  inbox.init().catch(e => console.warn('Inbox startup',e.message));
  if (pendingTask) { revealTask(pendingTask); pendingTask = null; }
  if (platform.android && !S.settings.migratedTaskAlerts) {
    try {
      if (await platform.migrateReminders()) { S.settings.migratedTaskAlerts = true; save(); }
    } catch (e) { console.warn('Legacy reminders', e); }
  }
  queueAlertSync();
})();
})();
