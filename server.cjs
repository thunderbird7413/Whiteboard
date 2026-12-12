const express = require('express');
const http = require('node:http');
const path = require('node:path');
const {
  randomUUID,
  randomBytes,
  createHash,
  createHmac
} = require('node:crypto');
const {
  MongoClient,
  BSON
} = require('mongodb');
const {
  Server
} = require('socket.io');
const {
  scene,
  apply,
  validateShape
} = require('./board.cjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(24).toString('base64url');
function invites(owner) {
  const derive = role => createHmac('sha256', owner).update('chalkline:' + role).digest('base64url');
  return {
    editor: derive('editor'),
    viewer: derive('viewer')
  };
}
async function start() {
  const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/chalkline', {
    serverSelectionTimeoutMS: 6000
  });
  await client.connect();
  const rooms = client.db().collection('rooms');
  await rooms.createIndex({
    public: 1,
    created: -1
  });
  const app = express(),
    server = http.createServer(app),
    io = new Server(server, {
      maxHttpBufferSize: 100000
    });
  app.use(express.json({
    limit: '8kb'
  }));
  app.get('/health', async (req, res) => {
    await client.db().command({
      ping: 1
    });
    res.json({
      ok: true
    });
  });
  app.get('/api/rooms', async (req, res) => res.json(await rooms.find({
    public: true
  }, {
    projection: {
      name: 1,
      created: 1
    }
  }).sort({
    created: -1
  }).limit(30).toArray()));
  app.post('/api/rooms', async (req, res) => {
    const {
      name,
      visible
    } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 64 || typeof visible !== 'boolean') return res.status(400).json({
      error: 'Enter a room title (1–64 characters).'
    });
    const owner = token(),
      keys = {
        owner,
        ...invites(owner)
      },
      id = randomUUID();
    await rooms.insertOne({
      _id: id,
      name: name.trim(),
      public: visible,
      created: new Date(),
      version: 0,
      keys: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, hash(v)])),
      events: []
    });
    res.set('Cache-Control', 'no-store').status(201).json({
      id,
      keys
    });
  });
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('/r/:id', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
  app.use((err, req, res, next) => res.status(err.status || 503).json({
    error: 'Request could not be completed.'
  }));
  const queues = new Map();
  function serial(id, task) {
    const run = (queues.get(id) || Promise.resolve()).then(task);
    const end = run.catch(() => {});
    queues.set(id, end);
    end.then(() => {
      if (queues.get(id) === end) queues.delete(id);
    });
    return run;
  }
  function members(id) {
    return [...(io.sockets.adapter.rooms.get(id) || [])].map(s => io.sockets.sockets.get(s)).filter(Boolean);
  }
  function presence(id) {
    io.to(id).emit('presence', members(id).map(p => p.data.name));
  }
  function snapshot(room, s, objects) {
    const mine = room.events.filter(e => e.actor === s.data.actor);
    s.emit('state', {
      version: room.version,
      objects,
      undo: mine.some(e => e.status === 'active'),
      redo: mine.some(e => e.status === 'undone')
    });
  }
  io.use(async (s, next) => {
    try {
      const {
        id,
        key = '',
        identity,
        name
      } = s.handshake.auth;
      if (typeof id !== 'string' || typeof key !== 'string' || typeof identity !== 'string' || !/^[0-9a-f-]{36}$/i.test(identity)) return next(Error('Invalid invitation'));
      const room = await rooms.findOne({
        _id: id
      }, {
        projection: {
          events: 0
        }
      });
      const role = room && (Object.keys(room.keys).find(r => room.keys[r] === hash(key)) || room.public && !key && 'viewer');
      if (!role) return next(Error('This board requires a valid invitation.'));
      s.data = {
        id,
        role,
        invites: role === 'owner' ? invites(key) : undefined,
        actor: hash(identity),
        name: String(name || 'Guest').trim().slice(0, 32) || 'Guest'
      };
      next();
    } catch {
      next(Error('Room service unavailable'));
    }
  });
  io.on('connection', s => {
    const {
      id,
      role,
      actor
    } = s.data;
    const fail = err => s.emit('notice', err.message);
    serial(id, async () => {
      const room = await rooms.findOne({
        _id: id
      });
      if (!s.connected) return;
      await s.join(id);
      s.emit('joined', {
        title: room.name,
        role,
        public: room.public,
        invites: s.data.invites
      });
      snapshot(room, s, scene(room.events));
      presence(id);
    }).catch(() => fail(Error('Could not load room')));
    s.on('preview', shape => {
      if (role === 'viewer' || !s.rooms.has(id)) return;
      try {
        s.to(id).volatile.emit('preview', {
          peer: s.id,
          shape: shape ? validateShape(shape) : null
        });
      } catch {}
    });
    s.on('action', (msg, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (role === 'viewer' || !s.rooms.has(id)) return reply({
        error: 'View-only access'
      });
      serial(id, async () => {
        const room = await rooms.findOne({
          _id: id
        });
        apply(room.events, actor, msg);
        if (BSON.calculateObjectSize(room) > 12 * 1024 * 1024) throw Error('Board history is full. Create another board.');
        const result = await rooms.updateOne({
          _id: id,
          version: room.version
        }, {
          $set: {
            events: room.events
          },
          $inc: {
            version: 1
          }
        });
        if (!result.modifiedCount) throw Error('Board changed. Please retry.');
        room.version++;
        io.to(id).emit('preview', {
          peer: s.id,
          shape: null
        });
        const objects = scene(room.events);
        for (const peer of members(id)) snapshot(room, peer, objects);
        reply({
          ok: true
        });
      }).catch(e => {
        io.to(id).emit('preview', {
          peer: s.id,
          shape: null
        });
        reply({
          error: e.name === 'Error' ? e.message : 'Save failed. Please retry.'
        });
      });
    });
    s.on('disconnect', () => {
      io.to(id).emit('preview', {
        peer: s.id,
        shape: null
      });
      presence(id);
    });
  });
  server.listen(Number(process.env.PORT || 8765), process.env.HOST || '0.0.0.0', () => console.log('Chalkline listening on ' + server.address().port));
}
start().catch(e => {
  console.error('Startup failed:', e.name);
  process.exitCode = 1;
});
