const {
  randomUUID
} = require('node:crypto');
function validateShape(s) {
  if (!s || !['pen', 'rectangle', 'circle', 'text'].includes(s.tool) || !/^#[0-9a-f]{6}$/i.test(s.color) || ![3, 6, 12].includes(s.width) || !Array.isArray(s.points) || s.points.length < 1 || s.points.length > 1600 || s.points.some(p => !Array.isArray(p) || p.length !== 2 || p.some((v, i) => !Number.isFinite(v) || v < 0 || v > [1600, 900][i]))) throw Error('Invalid drawing');
  if (['rectangle', 'circle'].includes(s.tool) && s.points.length !== 2) throw Error('Shape needs two points');
  if (s.tool === 'text' && (typeof s.text !== 'string' || !s.text.trim() || s.text.length > 160)) throw Error('Enter up to 160 characters');
  return {
    tool: s.tool,
    color: s.color,
    width: s.width,
    points: s.points,
    ...(s.tool === 'text' ? {
      text: s.text.trim()
    } : {})
  };
}
function scene(events) {
  const visible = new Map();
  for (const e of events) {
    if (e.status !== 'active') continue;
    if (e.shape) visible.set(e.shape.id, e.shape);else for (const id of e.targets) visible.delete(id);
  }
  return [...visible.values()];
}
function apply(events, actor, msg) {
  if (['undo', 'redo'].includes(msg.type)) {
    const undo = msg.type === 'undo';
    const target = undo ? events.findLast(e => e.actor === actor && e.status === 'active') : events.find(e => e.actor === actor && e.status === 'undone');
    if (target) target.status = undo ? 'undone' : 'active';
    return;
  }
  const e = {
    actor,
    status: 'active'
  };
  if (msg.type === 'add') e.shape = {
    ...validateShape(msg.shape),
    id: randomUUID()
  };else if (['clear', 'erase'].includes(msg.type)) {
    const visible = scene(events);
    e.targets = visible.filter(s => msg.type === 'clear' || s.id === msg.id).map(s => s.id);
    if (!e.targets.length) return;
  } else throw Error('Unknown action');
  for (const old of events) if (old.actor === actor && old.status === 'undone') old.status = 'discarded';
  events.push(e);
}
module.exports = {
  scene,
  apply,
  validateShape
};
