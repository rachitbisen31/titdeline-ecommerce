import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const iso = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const late = t => t.status !== 'done' && t.due_date && t.due_date < iso();
const names = { todo: 'To do', doing: 'In progress', done: 'Done' };
let user, channel, tasks = [], activity = [], editing, loading = true, month = new Date();

function toast(msg) {
  const p = Object.assign(document.createElement('p'), { className: 'glass', textContent: msg });
  $('toasts').append(p);
  setTimeout(() => p.remove(), 4000);
}
async function run(query) {
  const { data, error } = await query;
  if (error) { toast(error.message); return null; }
  return data ?? true;
}
async function load() {
  const [t, a] = await Promise.all([
    run(db.from('tasks').select('*').order('created_at')),
    run(db.from('activity').select('*').order('id', { ascending: false }).limit(8))
  ]);
  if (t) tasks = t;
  if (a) activity = a;
  loading = false;
  render();
}

const row = t => `<div class="task ${t.status === 'done' ? 'done' : ''} ${late(t) ? 'late' : ''}" data-id="${t.id}" draggable="true" tabindex="0">
  <button class="check" data-toggle aria-label="Toggle completion">✓</button>
  <div><b>${esc(t.title)}</b><small>${['', 'Low', 'Medium', 'High'][t.priority]} priority${t.category ? ', ' + esc(t.category) : ''}${t.due_date ? ', due ' + t.due_date : ''}${late(t) ? ' (overdue)' : ''}</small></div></div>`;
const list = (items, empty) => items.map(row).join('') || `<p>${empty}</p>`;
const card = (title, body) => `<div class="glass card"><h3>${title}</h3>${body}</div>`;

function filtered() {
  const q = $('q').value.toLowerCase(), s = $('fs').value, p = $('fp').value, by = $('sort').value;
  const order = { todo: 0, doing: 1, done: 2 };
  return tasks.filter(t => `${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q) && (!s || t.status === s) && (!p || t.priority == p))
    .sort((a, b) => by === 'priority' ? b.priority - a.priority : by === 'status' ? order[a.status] - order[b.status]
      : (a.due_date || '9999').localeCompare(b.due_date || '9999'));
}

const views = {
  dashboard() {
    const done = tasks.filter(t => t.status === 'done').length, pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
    const stats = [['Total tasks', tasks.length], ['Completed', done], ['Pending', tasks.length - done], ['Overdue', tasks.filter(late).length]];
    const upcoming = tasks.filter(t => t.status !== 'done' && t.due_date >= iso()).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 5);
    const bars = Object.entries(names).map(([k, n]) => { const c = tasks.filter(t => t.status === k).length; return `<p>${n}: ${c}<progress value="${c}" max="${tasks.length || 1}"></progress></p>`; }).join('');
    return `<div class="grid">${stats.map(([n, v]) => `<div class="glass card stat">${n}<strong>${v}</strong></div>`).join('')}</div>
    <div class="grid">${card('Completion', `<div class="ring" style="--p:${pct}"><span>${pct}%</span></div>`)}${card('By status', bars)}
    ${card('Upcoming deadlines', list(upcoming, 'Nothing due. Add a due date to a task to see it here.'))}
    ${card('Recent activity', activity.map(a => `<p>${esc(a.action)}: ${esc(a.title)}<br><small>${new Date(a.created_at).toLocaleString()}</small></p>`).join('') || '<p>No activity yet.</p>')}</div>`;
  },
  tasks: () => list(filtered(), 'No matching tasks. Create one or clear your filters.'),
  board: () => `<div class="board">${Object.entries(names).map(([k, n]) => `<div class="glass col" data-col="${k}"><h3>${n}</h3>${list(filtered().filter(t => t.status === k), 'Drop a task here.')}</div>`).join('')}</div>`,
  calendar() {
    const y = month.getFullYear(), m = month.getMonth(), shown = filtered();
    let cells = '<div></div>'.repeat(new Date(y, m, 1).getDay());
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
      const day = iso(new Date(y, m, d));
      cells += `<div class="day">${d}${shown.filter(t => t.due_date === day).map(t => `<p data-id="${t.id}">${esc(t.title)}</p>`).join('')}</div>`;
    }
    return `<header><button data-month="-1">Previous</button><b>${month.toLocaleString([], { month: 'long', year: 'numeric' })}</b><button data-month="1">Next</button></header>
    <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<b>${d}</b>`).join('')}${cells}</div>`;
  },
  settings: () => card('Profile', `<p>${esc(user.email)}</p><form id="profile"><input name="name" placeholder="Display name" maxlength="60" value="${esc(user.user_metadata.name)}"><input name="password" type="password" minlength="8" placeholder="New password (optional)"><button class="primary">Save profile</button><button type="button" data-out>Sign out</button></form>`)
};

function render() {
  if (!user) return;
  const page = views[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  // keep unsaved profile input when a remote change arrives
  if (page === 'settings' && $('profile')) return;
  $('heading').textContent = page[0].toUpperCase() + page.slice(1);
  $('tools').hidden = !['tasks', 'board', 'calendar'].includes(page);
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + page));
  $('view').innerHTML = loading ? '<p>Loading your tasks…</p>' : views[page]();
}

function openEditor(task) {
  editing = task?.id;
  const f = $('taskForm');
  f.reset();
  for (const el of f.elements) if (el.name) el.value = task?.[el.name] ?? (el.name === 'priority' ? 2 : el.name === 'status' ? 'todo' : '');
  $('del').hidden = !task;
  $('editor').showModal();
}
async function update(id, patch) {
  if (await run(db.from('tasks').update(patch).eq('id', id).select().single())) await load();
}

$('add').onclick = () => openEditor();
$('cancel').onclick = () => $('editor').close();
$('taskForm').onsubmit = async e => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  v.title = v.title.trim();
  if (!v.title) return toast('Enter a task title.');
  v.due_date ||= null;
  v.priority = Number(v.priority);
  e.submitter.disabled = true;
  const ok = await run(editing ? db.from('tasks').update(v).eq('id', editing).select().single() : db.from('tasks').insert(v));
  e.submitter.disabled = false;
  if (ok) { $('editor').close(); await load(); }
};
$('del').onclick = async () => {
  if ($('del').textContent !== 'Confirm delete') return $('del').textContent = 'Confirm delete';
  if (await run(db.from('tasks').delete().eq('id', editing))) { $('editor').close(); await load(); }
};
$('editor').onclose = () => $('del').textContent = 'Delete task';

$('view').onclick = e => {
  if (e.target.dataset.month) { month = new Date(month.getFullYear(), month.getMonth() + Number(e.target.dataset.month), 1); return render(); }
  if ('out' in e.target.dataset) return db.auth.signOut();
  const task = tasks.find(t => t.id === e.target.closest('[data-id]')?.dataset.id);
  if (!task) return;
  if ('toggle' in e.target.dataset) update(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
  else openEditor(task);
};
$('view').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.task')) e.target.click(); };
$('view').ondragstart = e => e.dataTransfer.setData('text', e.target.dataset.id);
$('view').ondragover = e => { if (e.target.closest('[data-col]')) e.preventDefault(); };
$('view').ondrop = e => {
  const col = e.target.closest('[data-col]');
  if (col) { e.preventDefault(); update(e.dataTransfer.getData('text'), { status: col.dataset.col }); }
};
$('view').onsubmit = async e => {
  e.preventDefault();
  const { name, password } = Object.fromEntries(new FormData(e.target));
  const { data, error } = await db.auth.updateUser({ data: { name }, ...(password && { password }) });
  if (error) return toast(error.message);
  user = data.user;
  toast('Profile saved');
};
$('authForm').onsubmit = async e => {
  e.preventDefault();
  const creds = Object.fromEntries(new FormData(e.target)), up = e.submitter.value === 'up';
  const { data, error } = up ? await db.auth.signUp(creds) : await db.auth.signInWithPassword(creds);
  if (error) toast(error.message);
  else if (up && !data.session) toast('Check your email to confirm your account.');
};
$('tools').oninput = render;
window.onhashchange = render;
const dark = on => document.documentElement.classList.toggle('dark', on);
dark((localStorage.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark');
$('theme').onclick = () => { localStorage.theme = dark() ? 'dark' : 'light'; };

db.auth.onAuthStateChange((_event, session) => setTimeout(() => {
  const next = session?.user;
  const changed = next?.id !== user?.id;
  user = next;
  $('auth').hidden = !!user;
  $('app').hidden = !user;
  if (!changed) return;
  if (channel) db.removeChannel(channel);
  tasks = []; activity = []; loading = true;
  $('view').innerHTML = ''; $('editor').close(); $('authForm').reset();
  if (!user) return;
  render();
  channel = db.channel('activity')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity', filter: `user_id=eq.${user.id}` },
      ({ new: a }) => { toast(`${a.action}: ${a.title}`); load(); })
    .subscribe(status => { if (status === 'SUBSCRIBED') load(); });
  load();
}));
