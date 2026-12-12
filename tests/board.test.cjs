const test = require('node:test');
const assert = require('node:assert/strict');
const {
  apply,
  scene,
  validateShape
} = require('../board.cjs');
const mark = (color = '#123456') => ({
  type: 'add',
  shape: {
    tool: 'pen',
    points: [[10, 20]],
    color,
    width: 6
  }
});
test('undo, redo and branching are scoped to one author', () => {
  const h = [];
  apply(h, 'A', mark());
  apply(h, 'B', mark('#abcdef'));
  apply(h, 'A', {
    type: 'undo'
  });
  assert.deepEqual(scene(h).map(s => s.color), ['#abcdef']);
  apply(h, 'A', {
    type: 'redo'
  });
  assert.equal(scene(h).length, 2);
  apply(h, 'A', {
    type: 'undo'
  });
  apply(h, 'A', mark('#654321'));
  apply(h, 'A', {
    type: 'redo'
  });
  assert.equal(scene(h).length, 2);
});
test('undo clear preserves subsequent work and respects previous erasures', () => {
  const h = [];
  apply(h, 'A', mark());
  apply(h, 'B', mark());
  const first = scene(h)[0];
  apply(h, 'B', {
    type: 'erase',
    id: first.id
  });
  apply(h, 'A', {
    type: 'clear'
  });
  apply(h, 'B', mark());
  apply(h, 'A', {
    type: 'undo'
  });
  assert.equal(scene(h).length, 2);
  assert.ok(!scene(h).includes(first));
});
test('reject malformed or out-of-bounds geometry', () => {
  assert.throws(() => validateShape({
    ...mark().shape,
    points: [[NaN, 0]]
  }));
  assert.throws(() => validateShape({
    ...mark().shape,
    tool: 'rectangle'
  }));
  assert.throws(() => validateShape({
    ...mark().shape,
    tool: 'text',
    text: '  '
  }));
});
