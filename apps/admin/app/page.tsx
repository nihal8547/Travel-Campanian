'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, fmt, getSession, login, logout, type AdminSession } from '@/lib';

type Tab = 'dashboard' | 'users' | 'places' | 'events' | 'offers' | 'reports' | 'media';
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default function Admin() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  useEffect(() => { setSession(getSession()); }, []);
  const say = useCallback((text: string, err = false) => { setNote({ text, err }); setTimeout(() => setNote(null), 5000); }, []);

  if (!session) return <Login onIn={setSession} />;
  if (session.user.role !== 'admin') return <div className="wrap"><div className="card">This account is not an admin. On the server run: <code>docker compose exec api npm run create-admin -- email password</code><br /><button className="ghost" onClick={async () => { await logout(); setSession(null); }}>Sign out</button></div></div>;

  return (
    <div className="wrap">
      <div className="top"><h1>⭐ Wayla Admin</h1><span className="sub">{session.user.email}</span><button className="ghost" onClick={async () => { await logout(); setSession(null); }}>Sign out</button></div>
      <div className="tabs">
        {(['dashboard', 'users', 'places', 'events', 'offers', 'reports', 'media'] as Tab[]).map((t) => <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {note ? <div className={`msg ${note.err ? 'err' : ''}`}>{note.text}</div> : null}
      {tab === 'dashboard' && <Dashboard say={say} go={setTab} />}
      {tab === 'users' && <Users say={say} />}
      {tab === 'places' && <Places say={say} />}
      {tab === 'events' && <Items kind="events" say={say} />}
      {tab === 'offers' && <Items kind="offers" say={say} />}
      {tab === 'reports' && <Reports say={say} />}
      {tab === 'media' && <Media say={say} />}
    </div>
  );
}

function Login({ onIn }: { onIn: (s: AdminSession) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="wrap" style={{ maxWidth: 420 }}>
      <div className="card">
        <h2>Wayla Admin</h2>
        <div style={{ display: 'grid', gap: 10 }}>
          <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button onClick={async () => { try { onIn(await login(email, password)); } catch (e) { setErr((e as Error).message); } }}>Sign in</button>
          {err ? <div className="msg err">{err}</div> : null}
        </div>
      </div>
    </div>
  );
}

function Dashboard({ say, go }: { say: (t: string, e?: boolean) => void; go: (t: Tab) => void }) {
  const [k, setK] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setK(await api<Record<string, number>>('/admin/stats')); } catch (e) { say(String(e), true); } }, [say]);
  useEffect(() => { load(); }, [load]);
  const discover = async () => { setBusy(true); try { const r = await api<{ draftEvents: number; draftOffers: number }>('/admin/discover', 'POST', {}); say(`Found ${r.draftEvents} new events and ${r.draftOffers} offers online. They show in the app as "Found online"; approve to verify.`); load(); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  const items: [string, string, Tab][] = [['Active places (from Google)', 'places', 'places'], ['Found events (shown, not verified)', 'draftEvents', 'events'], ['Upcoming live events', 'liveEvents', 'events'], ['Found offers (shown, not verified)', 'draftOffers', 'offers'], ['Live offers', 'liveOffers', 'offers'], ['Open reports', 'reports', 'reports'], ['All users', 'users', 'users'], ['Registered users', 'registeredUsers', 'users'], ['New users (24 h)', 'newUsers24h', 'users'], ['Active users (24 h)', 'activeUsers24h', 'users'], ['Active users (7 days)', 'activeUsers7d', 'users'], ['Wayla questions (24 h)', 'chats24h', 'users'], ['Plans made', 'plans', 'users'], ['Devices with push', 'pushDevices', 'users']];
  return (
    <>
      <div className="kpis">{items.map(([label, key, t]) => <div key={key} className="card kpi" onClick={() => go(t)} style={{ cursor: 'pointer' }}><b>{k[key] ?? '…'}</b><span className="sub">{label}</span></div>)}</div>
      <div className="card row"><div className="grow"><b>Auto-discover</b><div className="sub">Runs twice a day by itself (web search). Found events and offers show in the app straight away with a "Found online" label and source link. Approve to mark them Verified, or remove them.</div></div><button disabled={busy} onClick={discover}>{busy ? 'Searching…' : 'Run now'}</button></div>
    </>
  );
}

function Places({ say }: { say: (t: string, e?: boolean) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setRows(await api<Row[]>('/admin/places').catch(() => [])); }, []);
  useEffect(() => { load(); }, [load]);
  const run = async (body: unknown) => { setBusy(true); try { const r = await api<{ imported: number }>('/admin/places-sync', 'POST', body); say(`Imported ${r.imported} places from Google.`); load(); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  const patch = async (id: string, p: Row) => { try { await api(`/admin/places/${id}`, 'PATCH', p); load(); } catch (e) { say(String(e), true); } };
  return (
    <>
      <div className="card">
        <b>Import from Google Places</b>
        <div className="sub">Google names, ratings, hours and photos are shown live in the app and never stored (Google terms). We keep the place ID and our own tags.</div>
        <div className="row" style={{ marginTop: 10 }}>
          <input className="grow" placeholder='e.g. "family beach Al Wakrah" or "Kerala restaurant"' value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Auto category</option>{['beach', 'park', 'museum', 'mall', 'souq', 'food', 'cafe', 'attraction', 'desert', 'mosque', 'sport', 'kids', 'nightlife', 'other'].map((c) => <option key={c}>{c}</option>)}</select>
          <button disabled={busy || !q} onClick={() => run({ mode: 'import', query: q, category: cat || undefined })}>Import</button>
          <button className="soft" disabled={busy} onClick={() => run({ mode: 'seed' })}>Seed Qatar basics</button>
        </div>
      </div>
      <div className="card">
        <table><thead><tr><th>Place</th><th>Category</th><th>Indoor</th><th>Shaded</th><th>Avg QAR</th><th>Status</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td><input defaultValue={r.name_en ?? ''} placeholder="(Google name shown live)" onBlur={(e) => e.target.value !== (r.name_en ?? '') && patch(r.id, { name_en: e.target.value || null })} /><div className="sub">{r.google_place_id}</div></td>
              <td>{r.category}</td>
              <td><input type="checkbox" checked={r.indoor} onChange={(e) => patch(r.id, { indoor: e.target.checked })} /></td>
              <td><input type="checkbox" checked={r.shaded} onChange={(e) => patch(r.id, { shaded: e.target.checked })} /></td>
              <td><input style={{ width: 80 }} defaultValue={r.avg_cost_qar ?? ''} onBlur={(e) => patch(r.id, { avg_cost_qar: e.target.value ? Number(e.target.value) : null })} /></td>
              <td><select value={r.status} onChange={(e) => patch(r.id, { status: e.target.value })}><option>active</option><option>hidden</option><option>closed</option></select></td>
            </tr>))}</tbody></table>
      </div>
    </>
  );
}

function Items({ kind, say }: { kind: 'events' | 'offers'; say: (t: string, e?: boolean) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState<'draft' | 'published' | 'all'>('draft');
  const load = useCallback(async () => { setRows(await api<Row[]>(`/admin/${kind}?status=${filter}`).catch(() => [])); }, [kind, filter]);
  useEffect(() => { load(); }, [load]);
  const set = async (id: string, p: Row) => { try { await api(`/admin/${kind}/${id}`, 'PATCH', p); say('Saved'); load(); } catch (e) { say(String(e), true); } };
  return (
    <>
      <div className="tabs">{(['draft', 'published', 'all'] as const).map((f) => <button key={f} className={`tab ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <NewItem kind={kind} onSaved={load} say={say} />
      {rows.length === 0 ? <div className="sub">Nothing here.</div> : null}
      {rows.map((r) => (
        <div key={r.id} className="card">
          <div className="row">
            <div className="grow">
              <b>{kind === 'events' ? r.title_en : `${r.merchant_name}: ${r.title}`}</b> <span className={`badge ${r.status === 'published' ? 'ok' : 'warn'}`}>{r.status}</span> {r.discovered_by === 'ai_search' ? <span className="badge">found online · already shown in app</span> : null}
              <div className="sub">{kind === 'events' ? `${fmt(r.starts_at)} · ${r.venue_name} · ${r.is_free ? 'Free' : r.price_min_qar ? `from QAR ${r.price_min_qar}` : 'price ?'}` : `${r.discount_text ?? ''} · ends ${fmt(r.ends_at)}`}</div>
              {(r.source_url || r.url) ? <a className="sub" href={r.source_url ?? r.url} target="_blank" rel="noreferrer">Check source ↗</a> : null}
            </div>
            {r.status !== 'published' ? <button onClick={() => set(r.id, { status: 'published' })}>Approve & publish</button> : <button className="soft" onClick={() => set(r.id, { status: kind === 'events' ? 'cancelled' : 'expired' })}>Unpublish</button>}
            {r.status === 'draft' ? <button className="ghost" onClick={async () => { await api(`/admin/${kind}/${r.id}`, 'DELETE').catch(() => {}); load(); }}>Reject</button> : null}
          </div>
          {kind === 'events' ? (
            <div className="row" style={{ marginTop: 8 }}>
              <input placeholder="Nearest metro" defaultValue={r.nearest_metro ?? ''} onBlur={(e) => set(r.id, { nearest_metro: e.target.value || null })} />
              <input placeholder="Parking note" defaultValue={r.parking_note ?? ''} onBlur={(e) => set(r.id, { parking_note: e.target.value || null })} />
              <input placeholder="Ticket URL" defaultValue={r.ticket_url ?? ''} onBlur={(e) => set(r.id, { ticket_url: e.target.value || null })} />
            </div>
          ) : null}
        </div>
      ))}
    </>
  );
}

function NewItem({ kind, onSaved, say }: { kind: 'events' | 'offers'; onSaved: () => void; say: (t: string, e?: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Row>({});
  const save = async () => {
    const row: Row = kind === 'events'
      ? { title_en: f.title, category: f.category ?? 'other', venue_name: f.venue, venue_place_id: f.venue_place_id || undefined, lat: f.lat ? Number(f.lat) : undefined, lng: f.lng ? Number(f.lng) : undefined,
          starts_at: f.start ? new Date(`${f.start}:00+03:00`).toISOString() : undefined, is_free: !!f.free, price_min_qar: f.price ? Number(f.price) : null, ticket_url: f.ticket || null, source_name: f.source_name || 'Admin', source_url: f.source_url }
      : { title: f.title, merchant_name: f.merchant, category: f.category ?? 'other', discount_text: f.discount, ends_at: f.ends ? new Date(`${f.ends}T23:59:00+03:00`).toISOString() : undefined, url: f.url || null, source_type: 'verified' };
    try { await api(`/admin/${kind}`, 'POST', row); setOpen(false); setF({}); onSaved(); } catch (e) { say(String(e), true); }
  };
  const inp = (k: string, ph: string, type = 'text') => <input placeholder={ph} type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  if (!open) return <button className="soft" style={{ marginBottom: 12 }} onClick={() => setOpen(true)}>+ Add {kind === 'events' ? 'event' : 'offer'} manually</button>;
  return (
    <div className="card"><div className="row">
      {kind === 'events' ? <>{inp('title', 'Title')}{inp('venue', 'Venue name')}{inp('venue_place_id', 'Venue Google place ID')}{inp('lat', 'or Lat')}{inp('lng', 'Lng')}{inp('start', 'Start', 'datetime-local')}{inp('price', 'Min price QAR')}{inp('ticket', 'Ticket URL')}{inp('source_name', 'Source name')}{inp('source_url', 'Source URL')}
        <select value={f.category ?? 'other'} onChange={(e) => setF({ ...f, category: e.target.value })}>{['fireworks', 'concert', 'festival', 'sport', 'family', 'exhibition', 'food', 'religious', 'other'].map((c) => <option key={c}>{c}</option>)}</select>
        <label><input type="checkbox" checked={!!f.free} onChange={(e) => setF({ ...f, free: e.target.checked })} /> Free</label></>
        : <>{inp('merchant', 'Merchant')}{inp('title', 'Title')}{inp('discount', 'Discount text')}{inp('ends', 'Ends', 'date')}{inp('url', 'URL')}
        <select value={f.category ?? 'other'} onChange={(e) => setF({ ...f, category: e.target.value })}>{['food', 'brunch', 'shopping', 'attraction', 'family', 'travel', 'other'].map((c) => <option key={c}>{c}</option>)}</select></>}
      <button onClick={save}>Save draft</button><button className="ghost" onClick={() => setOpen(false)}>Cancel</button>
    </div></div>
  );
}

function Reports({ say }: { say: (t: string, e?: boolean) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(async () => { setRows(await api<Row[]>('/admin/reports').catch(() => [])); }, []);
  useEffect(() => { load(); }, [load]);
  const set = async (id: string, status: string) => { try { await api(`/admin/reports/${id}`, 'PATCH', { status }); load(); } catch (e) { say(String(e), true); } };
  return (
    <div className="card">
      <div className="sub">User reports on AI replies, places, events and offers (Play AI-generated content policy: review and act).</div>
      <table><tbody>{rows.map((r) => (
        <tr key={r.id}><td><span className="badge warn">{r.reason}</span> {r.target_type}</td><td>{r.details}</td><td className="sub">{fmt(r.created_at)}</td>
          <td className="row"><button className="soft" onClick={() => set(r.id, 'actioned')}>Fixed</button><button className="ghost" onClick={() => set(r.id, 'dismissed')}>Dismiss</button></td></tr>))}</tbody></table>
      {!rows.length ? <div className="sub">No open reports 🎉</div> : null}
    </div>
  );
}

function Media({ say }: { say: (t: string, e?: boolean) => void }) {
  const [type, setType] = useState('category');
  const [id, setId] = useState('beach');
  const [prompt, setPrompt] = useState('A calm Qatar beach at sunset with a dhow boat');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const gen = async () => { setBusy(true); try { const r = await api<{ url: string }>('/admin/media', 'POST', { targetType: type, targetId: id, prompt }); setUrl(r.url); say('Illustration saved. It shows with an "AI illustration" label in the app.'); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  return (
    <div className="card">
      <b>Images for categories, events and offers</b>
      <div className="sub">For categories, events or offers without a real photo. Real places use live Google photos. Each image is a paid API call, so generate once and reuse.</div>
      <div className="row" style={{ marginTop: 10 }}>
        <select value={type} onChange={(e) => setType(e.target.value)}>{['category', 'event', 'offer', 'area'].map((c) => <option key={c}>{c}</option>)}</select>
        <input placeholder="Target id (e.g. beach, or an event id)" value={id} onChange={(e) => setId(e.target.value)} />
        <input className="grow" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button disabled={busy} onClick={gen}>{busy ? 'Generating…' : 'Generate'}</button>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="sub">Or upload your own image (PNG/JPG/WEBP, under 5 MB, you must own the rights):</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          setBusy(true);
          try {
            const base64 = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = bad; r.readAsDataURL(f); });
            const r = await api<{ url: string }>('/admin/media/upload', 'POST', { targetType: type, targetId: id, base64, mimeType: f.type });
            setUrl(r.url); say('Image saved.');
          } catch (err) { say(String(err), true); } finally { setBusy(false); e.target.value = ''; }
        }} />
      </div>
      {url ? <img src={url} alt="Saved image" style={{ marginTop: 12, width: 240, borderRadius: 16 }} /> : null}
    </div>
  );
}

function ago(iso?: string | null) {
  if (!iso) return '—';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

function Users({ say }: { say: (t: string, e?: boolean) => void }) {
  const [data, setData] = useState<{ total: number; page: number; rows: Row[] }>({ total: 0, page: 0, rows: [] });
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('registered');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Row | null>(null);
  const load = useCallback(async () => {
    try { setData(await api(`/admin/users?filter=${filter}&page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`)); } catch (e) { say(String(e), true); }
  }, [filter, page, q, say]);
  useEffect(() => { load(); }, [load]);
  const show = async (id: string) => { try { setOpen(await api(`/admin/users/${id}`)); } catch (e) { say(String(e), true); } };
  const block = async (id: string, disabled: boolean) => {
    if (disabled && !confirm('Block this user? They are signed out on all devices.')) return;
    try { await api(`/admin/users/${id}`, 'PATCH', { disabled }); say(disabled ? 'User blocked' : 'User unblocked'); load(); if (open) show(id); } catch (e) { say(String(e), true); }
  };
  const csv = () => {
    const head = ['name', 'mobile', 'email', 'type', 'joined', 'last_active', 'questions', 'plans', 'device'];
    const lines = data.rows.map((r) => [r.display_name, r.phone, r.email, r.is_anonymous ? 'guest' : 'registered', r.created_at, r.last_active_at, r.questions, r.plans, r.device].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    const url = URL.createObjectURL(new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `wayla-users-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <>
      <div className="card row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <input className="grow" placeholder="Search name, mobile or email" value={q} onChange={(e) => { setPage(0); setQ(e.target.value); }} style={{ minWidth: 220 }} />
        {['registered', 'guests', 'admins', 'all'].map((f) => <button key={f} className={`tab ${filter === f ? 'on' : ''}`} onClick={() => { setPage(0); setFilter(f); }}>{f[0].toUpperCase() + f.slice(1)}</button>)}
        <button className="ghost" onClick={csv}>Export CSV</button>
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <div className="sub" style={{ marginBottom: 8 }}>{data.total} users · page {page + 1}</div>
        <table>
          <thead><tr><th>Name</th><th>Mobile</th><th>Email</th><th>Type</th><th>Joined</th><th>Last active</th><th>Questions</th><th>Plans</th><th></th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id} style={{ opacity: r.disabled_at ? 0.5 : 1, cursor: 'pointer' }} onClick={() => show(r.id)}>
                <td><b>{r.display_name ?? (r.is_anonymous ? 'Guest' : '—')}</b>{r.area ? <div className="sub">{r.area}</div> : null}</td>
                <td>{r.phone ? <a href={`tel:${r.phone}`} onClick={(e) => e.stopPropagation()}>{r.phone}</a> : '—'}</td>
                <td>{r.email ? <a href={`mailto:${r.email}`} onClick={(e) => e.stopPropagation()}>{r.email}</a> : '—'}</td>
                <td><span className={`badge ${r.role === 'admin' ? 'warn' : r.is_anonymous ? '' : 'ok'}`}>{r.role === 'admin' ? 'admin' : r.is_anonymous ? 'guest' : 'registered'}</span>{r.disabled_at ? <span className="badge warn"> blocked</span> : null}</td>
                <td title={fmt(r.created_at)}>{fmt(r.created_at)}</td>
                <td title={fmt(r.last_active_at)}>{ago(r.last_active_at)}<div className="sub">{r.device ?? ''}</div></td>
                <td>{r.questions}</td>
                <td>{r.plans}</td>
                <td>{r.role !== 'admin' ? <button className="ghost" onClick={(e) => { e.stopPropagation(); block(r.id, !r.disabled_at); }}>{r.disabled_at ? 'Unblock' : 'Block'}</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <button className="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
          <button className="ghost" disabled={(page + 1) * 50 >= data.total} onClick={() => setPage(page + 1)}>Next →</button>
        </div>
      </div>
      {open ? (
        <div className="card">
          <div className="row"><h2 className="grow">{open.user.display_name ?? 'Guest user'}</h2><button className="ghost" onClick={() => setOpen(null)}>Close</button></div>
          <div className="sub">📱 {open.user.phone ?? '—'} · ✉️ {open.user.email ?? '—'} · joined {fmt(open.user.created_at)} · last login {fmt(open.user.last_login_at) || '—'} · language {open.user.locale} · {open.user.user_type}</div>
          <h3>Devices</h3>
          <table><tbody>{open.sessions.map((x: Row, i: number) => <tr key={i}><td>{x.device ?? '—'}</td><td>signed in {fmt(x.created_at)}</td><td>last used {ago(x.last_used_at)}</td><td>{x.revoked_at ? 'signed out' : 'active'}</td></tr>)}</tbody></table>
          <h3>Plans</h3>
          <table><tbody>{open.plans.length ? open.plans.map((x: Row) => <tr key={x.id}><td>{x.title}</td><td>{x.plan_date}</td><td><span className="badge">{x.status}</span></td></tr>) : <tr><td className="sub">No plans yet</td></tr>}</tbody></table>
          <h3>Recent questions to Wayla</h3>
          <table><tbody>{open.questions.length ? open.questions.map((x: Row, i: number) => <tr key={i}><td>{x.text}</td><td className="sub">{ago(x.created_at)}</td></tr>) : <tr><td className="sub">No questions yet</td></tr>}</tbody></table>
        </div>
      ) : null}
    </>
  );
}
