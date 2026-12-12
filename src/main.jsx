import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import { W, H, paint, render, downloadBoard } from './canvas';
const tools = [['pen', '✎', 'Pen'], ['rectangle', '▭', 'Rectangle'], ['circle', '○', 'Circle'], ['text', 'T', 'Text'], ['erase', '◇', 'Eraser']];
const colors = ['#173f35', '#e96541', '#405fce', '#9a51a6', '#23292b'];
const id = location.pathname.split('/')[2];
const roomUrl = (id, key) => location.origin + '/r/' + id + (key ? '#' + key : '');
function identity() {
  let value = localStorage.getItem('chalk.identity');
  if (!value) {
    value = Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
    localStorage.setItem('chalk.identity', value);
  }
  return value;
}
function Brand() {
  return <a className="brand" href="/"><b>〽</b> Chalkline</a>;
}
function Home() {
  const [rooms, setRooms] = useState([]),
    [error, err] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/rooms').then(r => r.json()).then(setRooms).catch(() => err('Room directory unavailable.'));
  }, []);
  async function create(e) {
    e.preventDefault();
    setBusy(true);
    err('');
    const form = new FormData(e.target);
    try {
      const r = await fetch('/api/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: form.get('title'),
          visible: form.get('privacy') === 'public'
        })
      });
      if (!r.ok) throw Error('Could not create board.');
      const {
        id,
        keys
      } = await r.json();
      localStorage.setItem('chalk.keys.' + id, JSON.stringify(keys));
      sessionStorage.setItem('chalk.name', form.get('name').trim());
      location.assign(roomUrl(id, keys.owner));
    } catch (e) {
      err(e.message);
      setBusy(false);
    }
  }
  return <><header><Brand /><span className="muted">Collaborative whiteboard</span></header><main className="lobby"><section className="cover"><div className="sketch" aria-hidden="true"><i /><i /><i /></div><h1>A shared<br /><em>drawing board.</em></h1><p>Sketch together, map an idea, or invite someone to watch it take shape.</p></section><section className="panel"><h2>Create a board</h2><form onSubmit={create}><label>Board title<input required maxLength="64" name="title" placeholder="Campus fest layout" /></label><label>Your name<input required maxLength="32" name="name" defaultValue={sessionStorage.getItem('chalk.name') || ''} placeholder="Display name" /></label><label>Room access<select name="privacy"><option value="private">Private · invitation required</option><option value="public">Public · anyone can view</option></select></label><button className="primary" disabled={busy}>Create board ↗</button></form><p role="alert">{error}</p></section><section className="directory"><h2>Public boards</h2>{rooms.length ? rooms.map(r => <a key={r._id} href={roomUrl(r._id)}>{r.name}<span>View board ↗</span></a>) : <p>No public boards yet.</p>}</section></main></>;
}
function Board({
  name
}) {
  const [meta, M] = useState(null),
    [state, S] = useState({
      objects: []
    }),
    [people, P] = useState([]),
    [status, U] = useState('Connecting'),
    [notice, N] = useState(''),
    [tool, T] = useState('pen'),
    [color, C] = useState(colors[0]),
    [width, B] = useState(6),
    [dialog, D] = useState(''),
    [invite, I] = useState('viewer'),
    [textAt, A] = useState(null);
  const canvas = useRef(),
    socket = useRef(),
    draft = useRef(null),
    previews = useRef(new Map()),
    pointer = useRef(null),
    last = useRef(0),
    current = useRef(state),
    pending = useRef(null);
  current.current = state;
  function redraw() {
    if (canvas.current) render(canvas.current, [...current.current.objects, ...previews.current.values(), pending.current, draft.current]);
  }
  useLayoutEffect(redraw, [state, meta]);
  useEffect(() => {
    const s = io({
      transports: ['websocket'],
      auth: {
        id,
        key: location.hash.slice(1),
        identity: identity(),
        name
      }
    });
    socket.current = s;
    s.on('joined', m => {
      M(m);
      U('Syncing');
      N('');
    });
    s.on('state', v => {
      current.current = v;
      S(v);
      U('Live');
    });
    s.on('presence', P);
    s.on('preview', ({
      peer,
      shape
    }) => {
      if (shape) previews.current.set(peer, shape);else previews.current.delete(peer);
      redraw();
    });
    s.on('connect_error', e => {
      U('Connection failed');
      N(e.message);
    });
    s.on('disconnect', () => {
      U('Reconnecting');
      pointer.current = null;
      draft.current = pending.current = null;
      previews.current.clear();
      redraw();
    });
    return () => s.disconnect();
  }, [name]);
  const writable = meta && meta.role !== 'viewer' && status === 'Live';
  function action(msg) {
    if (!writable || !socket.current.connected) return;
    socket.current.timeout(8000).emit('action', msg, (err, res) => {
      pending.current = null;
      redraw();
      if (err || res?.error) N(res?.error || 'Confirmation timed out. Reopen the board to check the saved state.');
    });
  }
  function point(e) {
    const r = canvas.current.getBoundingClientRect();
    return [Math.min(W, Math.max(0, Math.round((e.clientX - r.left) * W / r.width))), Math.min(H, Math.max(0, Math.round((e.clientY - r.top) * H / r.height)))];
  }
  function down(e) {
    if (!writable || e.button !== 0 || pointer.current !== null) return;
    const p = point(e);
    if (tool === 'erase') {
      const ctx = canvas.current.getContext('2d');
      const hit = state.objects.findLast(s => paint(ctx, s, p));
      if (hit) action({
        type: 'erase',
        id: hit.id
      });
      return;
    }
    if (tool === 'text') {
      A(p);
      D('text');
      return;
    }
    pointer.current = e.pointerId;
    e.target.setPointerCapture(e.pointerId);
    draft.current = {
      tool,
      color,
      width,
      points: tool === 'pen' ? [p] : [p, p]
    };
    redraw();
  }
  function move(e) {
    if (pointer.current !== e.pointerId || !draft.current) return;
    const shape = draft.current,
      p = point(e);
    if (shape.tool === 'pen') {
      if (shape.points.length >= 1600) shape.points = shape.points.filter((_, i) => i % 2 === 0);
      shape.points.push(p);
    } else shape.points[1] = p;
    redraw();
    if (performance.now() - last.current > 32) {
      socket.current.volatile.emit('preview', shape);
      last.current = performance.now();
    }
  }
  function up(e) {
    if (pointer.current !== e.pointerId) return;
    move(e);
    const shape = draft.current;
    draft.current = null;
    pointer.current = null;
    pending.current = shape;
    action({
      type: 'add',
      shape
    });
  }
  const keys = JSON.parse(localStorage.getItem('chalk.keys.' + id) || 'null') || meta?.invites || {},
    host = meta?.role === 'owner' && keys.editor;
  const share = roomUrl(id, host ? keys[invite] : location.hash.slice(1));
  return <><header><Brand /><span className="muted">{status}</span><div className="push" /><button onClick={() => D('people')}>{people.length} online</button><button disabled={!meta} onClick={() => D('share')} className="primary">Share board ↗</button></header>
  <main className="studio"><div className="titlebar"><div><small>{meta?.public ? 'PUBLIC BOARD' : 'PRIVATE BOARD'} · {meta?.role || 'GUEST'}</small><h2>{meta?.title || 'Opening board…'}</h2></div><button disabled={!meta} onClick={() => D('export')}>Export ↓</button></div>
  <div className="toolbar">{tools.map(([key, icon, label]) => <button key={key} disabled={!writable} aria-pressed={tool === key} onClick={() => T(key)}><strong>{icon}</strong> {label}</button>)}<span className="rule" /><button disabled={!writable || !state.undo} onClick={() => action({
          type: 'undo'
        })}>↶ Undo</button><button disabled={!writable || !state.redo} onClick={() => action({
          type: 'redo'
        })}>↷ Redo</button><button disabled={!writable || !state.objects.length} onClick={() => D('clear')}>Clear</button></div>
  <div className="stage"><canvas aria-label="Shared drawing canvas" ref={canvas} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => {
          draft.current = null;
          pointer.current = null;
          socket.current?.emit('preview', null);
          redraw();
        }} /></div>
  <div className="footer"><div className="palette">{colors.map(c => <button key={c} aria-label={'Ink ' + c} aria-pressed={c === color} disabled={!writable} style={{
            background: c
          }} onClick={() => C(c)} />)}<input aria-label="Custom color" type="color" disabled={!writable} value={color} onChange={e => C(e.target.value)} /><select aria-label="Stroke width" disabled={!writable} value={width} onChange={e => B(+e.target.value)}>{[3, 6, 12].map(w => <option key={w} value={w}>{w} px</option>)}</select></div><span>{state.objects.length} objects · 1600 × 900</span></div>
  {notice && <p role="alert">{notice} <button onClick={() => N('')}>Dismiss</button></p>}</main>
  {dialog && <div className="overlay"><section role="dialog" aria-modal="true" className="panel modal"><button className="close" aria-label="Close" onClick={() => D('')}>×</button>
  {dialog === 'share' && <><h2>Share board</h2>{host && <label>Invitation role<select value={invite} onChange={e => I(e.target.value)}><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>}<label>Invitation link<input readOnly value={share} onFocus={e => e.target.select()} /></label><button onClick={async () => {
            try {
              await navigator.clipboard.writeText(share);
              N('Invitation copied.');
              D('');
            } catch {
              N('Select the invitation link and copy it.');
            }
          }}>Copy link</button></>}
  {dialog === 'people' && <><h2>People online</h2>{people.map((p, i) => <p key={i}>{p}</p>)}</>}
  {dialog === 'export' && <><h2>Export board</h2>{['PNG', 'PDF'].map(k => <button key={k} onClick={async () => {
            try {
              await downloadBoard(k, state.objects, meta.title);
              D('');
            } catch {
              N('Export failed. Please retry.');
            }
          }}>Download {k}</button>)}</>}
  {dialog === 'clear' && <><h2>Clear this board?</h2><p>Everyone will see an empty board. You can undo this action.</p><button className="primary" onClick={() => {
            action({
              type: 'clear'
            });
            D('');
          }}>Clear board</button></>}
  {dialog === 'text' && <form onSubmit={e => {
          e.preventDefault();
          const text = new FormData(e.target).get('text').trim();
          if (text) action({
            type: 'add',
            shape: {
              tool: 'text',
              color,
              width,
              points: [textAt],
              text
            }
          });
          D('');
        }}><h2>Add text</h2><label>Label<input autoFocus required maxLength="160" name="text" /></label><button className="primary">Place text</button></form>}
  </section></div>}</>;
}
function App() {
  const [name, setName] = useState(sessionStorage.getItem('chalk.name') || '');
  if (!id) return <Home />;
  if (name) return <Board name={name} />;
  return <><header><Brand /></header><main className="join panel"><h1>Join board</h1><form onSubmit={e => {
        e.preventDefault();
        const n = new FormData(e.target).get('name').trim();
        if (n) {
          sessionStorage.setItem('chalk.name', n);
          setName(n);
        }
      }}><label>Your name<input name="name" autoFocus required maxLength="32" /></label><button className="primary">Enter board ↗</button></form></main></>;
}
createRoot(document.getElementById('root')).render(<App />);
