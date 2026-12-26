'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {boundary, direction, adjust, readGroup} = require('./angles.js');

const names = ['左','左上','上','右上','右','右下','下','左下'];
const defaults = [22.5,67.5,112.5,157.5,202.5,247.5,292.5,337.5];

test('browser API returns a fresh copy of absolute angles', () => {
  const env = {window:{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('./angles.js'), 'utf8'), env);
  const api = env.window.GazeAngles;
  assert.equal(api.active(), -1);
  assert.equal(api.isActive(0), false);
  api.values().fill(0);
  assert.deepEqual([...api.values()], defaults);
  assert.equal(api.label(22.5), '左上');
});

test('defaults match the previous 45 degree sectors', () => {
  for (let i = 0; i < 3600; i++) {
    const a = i / 10;
    assert.equal(direction(a), names[Math.floor((a + 22.5) / 45) % 8]);
  }
});

test('every boundary belongs to the next direction, including the return to left', () => {
  for (const limits of [defaults, [1,89,105,165,181,247.5,314,359]]) {
    limits.forEach((a, i) => {
      assert.equal(direction(a - 1e-8, limits), names[i]);
      assert.equal(direction(a, limits), names[(i+1) % 8]);
      assert.equal(direction(a + 1e-8, limits), names[(i+1) % 8]);
    });
  }
});

test('all 87 slider positions preserve the eight reference directions', () => {
  for (let i = 0; i < 8; i++) {
    for (let offset = 1; offset <= 44; offset += 0.5) {
      const limits = defaults.slice();
      limits[i] = boundary(i, offset);
      assert.equal(limits[i], 45 * i + offset);
      assert.equal(direction(limits[i] - 0.1, limits), names[i]);
      assert.equal(direction(limits[i], limits), names[(i+1) % 8]);
      for (let j = 0; j < 8; j++) assert.equal(direction(45 * j, limits), names[j]);
    }
  }
});

test('numeric entry rounds to a half degree and stays in the selected sector', () => {
  assert.equal(boundary(3, 0), 136);
  assert.equal(boundary(7, 45), 359);
  assert.equal(boundary(1, 14.74), 59.5);
  assert.equal(boundary(1, 14.75), 60);
  for (const i of [-1, 8, 0.5]) assert.throws(() => boundary(i, 22.5), RangeError);
  for (const a of [null, '', NaN, Infinity]) assert.throws(() => boundary(0, a), RangeError);
});

test('wrap around zero and reject missing angles', () => {
  for (const a of [-360,-22.5,0,337.5,359.99,360,720]) assert.equal(direction(a), '左');
  assert.equal(direction(-22.51), '左下');
  assert.equal(direction(382.5), '左上');
  for (const a of [null, undefined, '', NaN, Infinity]) assert.equal(direction(a), '保留');
});

test('one half-angle adjusts both sides of every axis and preserves the diagonal centres', () => {
  for (let a = 1; a <= 44; a += .5) {
    const limits = adjust(defaults, 'all', 0, a);
    assert.deepEqual(limits, [a, 90-a, 90+a, 180-a, 180+a, 270-a, 270+a, 360-a]);
    assert.equal(readGroup(limits, 'all', 0), a);
    for (let i = 0; i < 8; i++) assert.equal(direction(45*i, limits), names[i]);
  }
});

test('horizontal and vertical half-angles can vary independently', () => {
  for (const h of [1, 15, 22.5, 44]) {
    for (const v of [1, 22.5, 30, 44]) {
      const limits = adjust(adjust(defaults, 'pair', 1, v), 'pair', 0, h);
      assert.deepEqual(limits, [h, 90-v, 90+v, 180-h, 180+h, 270-v, 270+v, 360-h]);
      assert.equal(readGroup(limits, 'pair', 0), h);
      assert.equal(readGroup(limits, 'pair', 1), v);
      assert.equal(readGroup(limits, 'all', 0), h === v ? h : null);
    }
  }
});

test('reading a mixed group preserves individual edits, and edits affect only the selected group', () => {
  const asymmetric = Object.freeze([6, 50, 106, 141, 199, 230, 301, 332]);
  assert.equal(readGroup(asymmetric, 'all', 0), null);
  for (const row of [0, 1]) assert.equal(readGroup(asymmetric, 'pair', row), null);
  assert.deepEqual(adjust(asymmetric, 'pair', 0, 15), [15, 50, 106, 165, 195, 230, 301, 345]);
  assert.deepEqual(adjust(asymmetric, 'pair', 1, 15), [6, 75, 105, 141, 199, 255, 285, 332]);
  assert.deepEqual(adjust(asymmetric, 'all', 0, 22.5), defaults);
  for (let i = 0; i < 8; i++) {
    assert.equal(readGroup(asymmetric, 'single', i), asymmetric[i] - 45*i);
    const expected = asymmetric.slice();
    expected[i] = 45*i + 15;
    assert.deepEqual(adjust(asymmetric, 'single', i, 15), expected);
  }
});

test('round and clamp the half-angle before mirroring it', () => {
  for (const [value, a] of [[0, 1], [14.75, 15], [44.8, 44]]) {
    assert.deepEqual(adjust(defaults, 'all', 0, value), [a, 90-a, 90+a, 180-a, 180+a, 270-a, 270+a, 360-a]);
  }
});
