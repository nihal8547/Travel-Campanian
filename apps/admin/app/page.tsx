'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { fmt, fn, supabase } from '@/lib';

type Tab = 'dashboard' | 'places' | 'events' | 'offers' | 'reports' | 'media';
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default function Admin() {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) { setIsAdmin(null); return; }
    supabase.from('admins').select('user_id').eq('user_id', session.user.id).maybeSingle().then(({ data }) => setIsAdmin(!!data));
  }, [session]);

  const say = (text: string, err = false) => { setNote({ text, err }); setTimeout(() => setNote(null), 5000); };

  if (!session) return <Login />;
  if (isAdmin === false) return <div className="wrap"><div className="card">This account is not an admin. Ask the owner to add your user id to the admins table.<br /><span className="sub">{session.user.id}</span><br /><button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button></div></div>;
  if (isAdmin === null) return <div className="wrap">Loading…</div>;

  return (
    <div className="wrap">
      <div className="top"><h1>⭐ Wayla Admin</h1><span className="sub">{session.user.email}</span><button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
      <div className="tabs">
        {(['dashboard', 'places', 'events', 'offers', 'reports', 'media'] as Tab[]).map((t) => <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {note ? <div className={`msg ${note.err ? 'err' : ''}`}>{note.text}</div> : null}
      {tab === 'dashboard' && <Dashboard say={say} go={setTab} />}
      {tab === 'places' && <Places say={say} />}
      {tab === 'events' && <Items kind="events" say={say} />}
      {tab === 'offers' && <Items kind="offers" say={say} />}
      {tab === 'reports' && <Reports say={say} />}
      {tab === 'media' && <Media say={say} />}
    </div>
  );
}

function Login() {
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
          <button onClick={async () => { const { error } = await supabase.auth.signInWithPassword({ email, password }); setErr(error?.message ?? ''); }}>Sign in</button>
          {err ? <div className="msg err">{err}</div> : null}
        </div>
      </div>
    </div>
  );
}

function Dashboard({ say, go }: { say: (t: string, e?: boolean) => void; go: (t: Tab) => void }) {
  const [k, setK] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const c = async (table: string, f?: (q: any) => any) => { let q = supabase.from(table).select('*', { count: 'exact', head: true }); if (f) q = f(q); return (await q).count ?? 0; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    setK({
      places: await c('places', (q) => q.eq('status', 'active')),
      draftEvents: await c('events', (q) => q.eq('status', 'draft')),
      liveEvents: await c('events', (q) => q.eq('status', 'published').gte('starts_at', new Date().toISOString())),
      draftOffers: await c('offers', (q) => q.eq('status', 'draft')),
      liveOffers: await c('offers', (q) => q.eq('status', 'published').gt('ends_at', new Date().toISOString())),
      reports: await c('content_reports', (q) => q.eq('status', 'open')),
      users: await c('profiles'),
    });
  }, []);
  useEffect(() => { load(); }, [load]);
  const discover = async () => { setBusy(true); try { const r = await fn<{ draftEvents: number; draftOffers: number }>('discover', {}); say(`Found ${r.draftEvents} new events and ${r.draftOffers} offers from Google Search. Review them as drafts.`); load(); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  const items: [string, string, Tab][] = [['Active places (from Google)', 'places', 'places'], ['Events to approve', 'draftEvents', 'events'], ['Upcoming live events', 'liveEvents', 'events'], ['Offers to approve', 'draftOffers', 'offers'], ['Live offers', 'liveOffers', 'offers'], ['Open reports', 'reports', 'reports'], ['Users', 'users', 'dashboard']];
  return (
    <>
      <div className="kpis">{items.map(([label, key, t]) => <div key={key} className="card kpi" onClick={() => go(t)} style={{ cursor: 'pointer' }}><b>{k[key] ?? '…'}</b><span className="sub">{label}</span></div>)}</div>
      <div className="card row"><div className="grow"><b>Auto-discover</b><div className="sub">Runs daily by itself. Uses Google Search to find upcoming events and offers; they arrive as drafts for you to approve.</div></div><button disabled={busy} onClick={discover}>{busy ? 'Searching…' : 'Run now'}</button></div>
    </>
  );
}

function Places({ say }: { say: (t: string, e?: boolean) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const { data } = await supabase.from('places').select('id,google_place_id,name_en,category,indoor,shaded,family_friendly,avg_cost_qar,tags,status,location_refreshed_at').order('created_at', { ascending: false }).limit(200); setRows(data ?? []); }, []);
  useEffect(() => { load(); }, [load]);
  const run = async (body: unknown) => { setBusy(true); try { const r = await fn<{ imported: number }>('places-sync', body); say(`Imported ${r.imported} places from Google.`); load(); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  const patch = async (id: string, p: Row) => { const { error } = await supabase.from('places').update(p).eq('id', id); if (error) say(error.message, true); else load(); };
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
  const load = useCallback(async () => {
    let q = supabase.from(kind).select('*').order(kind === 'events' ? 'starts_at' : 'ends_at', { ascending: true }).limit(200);
    if (filter !== 'all') q = q.eq('status', filter);
    const { data } = await q; setRows(data ?? []);
  }, [kind, filter]);
  useEffect(() => { load(); }, [load]);
  const set = async (id: string, p: Row) => {
    const { data: u } = await supabase.auth.getUser();
    const extra = p.status === 'published' ? (kind === 'events' ? { verified_by: u.user?.id, verified_at: new Date().toISOString() } : { verified_at: new Date().toISOString(), source_type: 'verified' }) : {};
    const { error } = await supabase.from(kind).update({ ...p, ...extra }).eq('id', id);
    if (error) say(error.message, true); else { say('Saved'); load(); }
  };
  return (
    <>
      <div className="tabs">{(['draft', 'published', 'all'] as const).map((f) => <button key={f} className={`tab ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <NewItem kind={kind} onSaved={load} say={say} />
      {rows.length === 0 ? <div className="sub">Nothing here.</div> : null}
      {rows.map((r) => (
        <div key={r.id} className="card">
          <div className="row">
            <div className="grow">
              <b>{kind === 'events' ? r.title_en : `${r.merchant_name}: ${r.title}`}</b> <span className={`badge ${r.status === 'published' ? 'ok' : 'warn'}`}>{r.status}</span> {r.discovered_by === 'ai_search' ? <span className="badge">found by Google Search</span> : null}
              <div className="sub">{kind === 'events' ? `${fmt(r.starts_at)} · ${r.venue_name} · ${r.is_free ? 'Free' : r.price_min_qar ? `from QAR ${r.price_min_qar}` : 'price ?'}` : `${r.discount_text ?? ''} · ends ${fmt(r.ends_at)}`}</div>
              {(r.source_url || r.url) ? <a className="sub" href={r.source_url ?? r.url} target="_blank" rel="noreferrer">Check source ↗</a> : null}
            </div>
            {r.status !== 'published' ? <button onClick={() => set(r.id, { status: 'published' })}>Approve & publish</button> : <button className="soft" onClick={() => set(r.id, { status: kind === 'events' ? 'cancelled' : 'expired' })}>Unpublish</button>}
            {r.status === 'draft' ? <button className="ghost" onClick={async () => { await supabase.from(kind).delete().eq('id', r.id); load(); }}>Reject</button> : null}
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
    let row: Row;
    if (kind === 'events') {
      const { data: venue } = await supabase.from('places').select('location').eq('google_place_id', f.venue_place_id ?? '').maybeSingle();
      if (!venue && !(f.lat && f.lng)) { say('Give the venue Google place ID (import it in Places first) or lat/lng', true); return; }
      row = { title_en: f.title, category: f.category ?? 'other', venue_name: f.venue, location: venue?.location ?? `POINT(${f.lng} ${f.lat})`, starts_at: new Date(`${f.start}:00+03:00`).toISOString(), is_free: !!f.free, price_min_qar: f.price ? Number(f.price) : null, ticket_url: f.ticket || null, source_name: f.source_name ?? 'Admin', source_url: f.source_url, status: 'draft' };
    } else {
      row = { title: f.title, merchant_name: f.merchant, category: f.category ?? 'other', discount_text: f.discount, ends_at: new Date(`${f.ends}T23:59:00+03:00`).toISOString(), url: f.url || null, source_type: 'verified', status: 'draft' };
    }
    const { error } = await supabase.from(kind).insert(row);
    if (error) say(error.message, true); else { setOpen(false); setF({}); onSaved(); }
  };
  const inp = (k: string, ph: string, type = 'text') => <input placeholder={ph} type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  if (!open) return <button className="soft" style={{ marginBottom: 12 }} onClick={() => setOpen(true)}>+ Add {kind === 'events' ? 'event' : 'offer'} manually</button>;
  return (
    <div className="card"><div className="row">
      {kind === 'events' ? <>{inp('title', 'Title')}{inp('venue', 'Venue name')}{inp('venue_place_id', 'Venue Google place ID')}{inp('start', 'Start', 'datetime-local')}{inp('price', 'Min price QAR')}{inp('ticket', 'Ticket URL')}{inp('source_name', 'Source name')}{inp('source_url', 'Source URL')}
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
  const load = useCallback(async () => { const { data } = await supabase.from('content_reports').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(100); setRows(data ?? []); }, []);
  useEffect(() => { load(); }, [load]);
  const set = async (id: string, status: string) => { const { error } = await supabase.from('content_reports').update({ status }).eq('id', id); if (error) say(error.message, true); else load(); };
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
  const gen = async () => { setBusy(true); try { const r = await fn<{ url: string }>('media-generate', { targetType: type, targetId: id, prompt }); setUrl(r.url); say('Illustration saved. It shows with an "AI illustration" label in the app.'); } catch (e) { say(String(e), true); } finally { setBusy(false); } };
  return (
    <div className="card">
      <b>AI illustrations (Gemini image)</b>
      <div className="sub">For categories, events or offers without a real photo. Real places use live Google photos. Each image is a paid API call, so generate once and reuse.</div>
      <div className="row" style={{ marginTop: 10 }}>
        <select value={type} onChange={(e) => setType(e.target.value)}>{['category', 'event', 'offer', 'area'].map((c) => <option key={c}>{c}</option>)}</select>
        <input placeholder="Target id (e.g. beach, or an event id)" value={id} onChange={(e) => setId(e.target.value)} />
        <input className="grow" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button disabled={busy} onClick={gen}>{busy ? 'Generating…' : 'Generate'}</button>
      </div>
      {url ? <img src={url} alt="Generated illustration" style={{ marginTop: 12, width: 240, borderRadius: 16 }} /> : null}
    </div>
  );
}
