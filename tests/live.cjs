// Run against an already running instance. Creates one private test room.
const assert = require('node:assert/strict');
const {
  io
} = require('socket.io-client');
const {
  randomUUID
} = require('node:crypto');
const base = process.env.TEST_URL || 'http://127.0.0.1:8765';
const sockets = [];
async function main() {
  const response = await fetch(base + '/api/rooms', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: 'Integration test',
      visible: false
    })
  });
  assert.equal(response.status, 201);
  const {
    id,
    keys
  } = await response.json();
  assert.ok(!(await (await fetch(base + '/api/rooms')).json()).some(r => r._id === id));
  function join(key, identity = randomUUID()) {
    const s = io(base, {
      auth: {
        id,
        key,
        identity,
        name: 'Tester'
      },
      transports: ['websocket'],
      reconnection: false
    });
    sockets.push(s);
    s.on('state', v => s.lastState = v);
    return new Promise((resolve, reject) => {
      s.once('state', () => resolve(s));
      s.once('connect_error', reject);
    });
  }
  await assert.rejects(join(''), /invitation/);
  const [a, b, v] = await Promise.all([join(keys.owner), join(keys.editor), join(keys.viewer)]);
  const action = (s, msg) => s.timeout(4000).emitWithAck('action', msg);
  const mark = {
    tool: 'pen',
    width: 3,
    color: '#123abc',
    points: [[20, 20], [70, 60]]
  };
  assert.match((await action(v, {
    type: 'clear'
  })).error, /View-only/);
  const preview = new Promise(resolve => v.once('preview', resolve));
  a.emit('preview', mark);
  assert.equal((await preview).shape.tool, 'pen');
  const results = await Promise.all([a, b].map(s => action(s, {
    type: 'add',
    shape: mark
  })));
  assert.ok(results.every(r => r.ok));
  await action(a, {
    type: 'undo'
  });
  await action(a, {
    type: 'redo'
  });
  await action(b, {
    type: 'clear'
  });
  await action(b, {
    type: 'undo'
  });
  const reopened = await join(keys.viewer);
  assert.equal(reopened.lastState.objects.length, 2);
  assert.deepEqual(reopened.lastState.objects, v.lastState.objects);
  console.log('PASS: private access, viewer enforcement, live previews, concurrent edits, undo/redo, clear and rejoin');
}
const timeout = setTimeout(() => {
  console.error('Integration test timed out');
  process.exit(1);
}, 20000);
main().catch(e => {
  console.error(e);
  process.exitCode = 1;
}).finally(() => {
  clearTimeout(timeout);
  for (const s of sockets) s.close();
});
