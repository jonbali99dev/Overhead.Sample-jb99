import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {aircraftShapes,aircraftLabelAnchors} from '../public/aircraft-shapes.js';
import {aircraftShapeAliases,aircraftShapeCode} from '../public/flight.js';

test('aircraft assets match the app and have one solid contour without internal subpaths',async()=>{
 for(const [code,d] of Object.entries(aircraftShapes)){
  assert.ok(Number.isFinite(aircraftLabelAnchors[code])&&aircraftLabelAnchors[code]>420&&aircraftLabelAnchors[code]<650,code);
  const svg=await readFile(new URL(`../public/aircraft/${code}.svg`,import.meta.url),'utf8');
  assert.ok(svg.includes(`d="${d}"`),code);
  assert.ok(svg.includes('fill="currentColor"'),code);
  assert.equal((d.match(/M /g)||[]).length,1,code);
  assert.ok(!/NaN|Infinity/.test(d),code);
 }
 for(const [alias,code] of Object.entries(aircraftShapeAliases)){
  assert.ok(Object.hasOwn(aircraftShapes,code),alias);
  assert.equal(aircraftShapeCode(alias.toLowerCase()),code);
 }
});
