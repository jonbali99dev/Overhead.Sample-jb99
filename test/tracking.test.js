import {test} from 'node:test';import assert from 'node:assert/strict';import {closestApproach,candidates} from '../public/tracking.js';
const s={lat:0,lon:0,radius:1.5,altitudeMeters:1524,lead:15};const a={hex:'test',lat:0,lon:-.005,gs:180,track:90,alt_baro:2000,seen_pos:0};
test('approaching aircraft has positive closest approach time',()=>{const p=closestApproach(a,s);assert.ok(p.seconds>0&&p.seconds<15);assert.ok(p.distance<.001);assert.equal(candidates([a],s).length,1);});
test('ground, high, stale and departing aircraft do not trigger',()=>{for(const override of [{alt_baro:'ground'},{alt_baro:15000},{seen_pos:40},{track:270,lon:-.05},{observedAt:Date.now()-60000},{gs:null}])assert.equal(candidates([{...a,...override}],s).length,0);});
test('distant parallel pass does not trigger',()=>assert.equal(candidates([{...a,lat:.04}],s).length,0));
test('old observation advances aircraft to present position',()=>assert.equal(candidates([{...a,lon:-.02,observedAt:Date.now()-15000}],s).length,1));

test('metric altitude limit matches the corresponding feed reading',()=>{
 assert.equal(candidates([{...a,alt_baro:5000}],s).length,1);
 assert.equal(candidates([{...a,alt_baro:5001}],s).length,0);
});

test('trigger offset shifts eligibility while distance and direction stay relative to the venue',()=>{
 const site={...s,radius:.9};
 const flight={...a,lat:.01};
 assert.equal(candidates([flight],site).length,0);
 const [match]=candidates([flight],{...site,offsetKm:.5,offsetBearing:0});
 assert.ok(match.closestDistance>1);
 assert.equal(match.closestDirection,'north');
 assert.equal(candidates([flight],{...site,offsetKm:.5,offsetBearing:180}).length,0);
 assert.equal(closestApproach({...a,lat:-.005},site).closestDirection,'south');
 assert.equal(closestApproach({...a,lat:-.005,lon:.005,track:0},site).closestDirection,'east');
 assert.equal(closestApproach({...a,lat:-.005,lon:-.005,track:0},site).closestDirection,'west');
 assert.equal(closestApproach(a,site).closestDirection,'overhead');
});



test('diagnostics explain exclusion without changing eligible candidates',()=>{
 const reports=[];
 const aircraft=[a,{...a,hex:'high',alt_baro:10000},{...a,hex:'stale',seen_pos:21},{...a,hex:'far',lat:.04}];
 const result=candidates(aircraft,s,Date.now(),(plane,reason)=>reports.push([plane.hex,reason]));
 assert.deepEqual(result,candidates(aircraft,s));
 assert.deepEqual(reports,[['high','above-altitude-limit'],['stale','stale-position'],['far','outside-pass-radius']]);
});
test('live animation meets predicted pass at centre, including late observations',async()=>{
 const {liveAnimationTime}=await import('../public/tracking.js');
 for(const seconds of [10,5,0,-5]){
  const elapsed=liveAnimationTime(seconds,20);
  assert.equal(elapsed+seconds*1000,10000);
 }
 assert.equal(liveAnimationTime(30,20),0);
 assert.equal(liveAnimationTime(-30,20),20000);
});
test('consecutive flights can start after centre without a 45 second cooldown',async()=>{
 const {canStartLiveFlight}=await import('../public/tracking.js');
 assert.equal(canStartLiveFlight(null,0,20),true);
 assert.equal(canStartLiveFlight({demo:false},9000,20),false);
 assert.equal(canStartLiveFlight({demo:false},10000,20),true);
 assert.equal(canStartLiveFlight({demo:true},20000,20),false);
});

test('unverified position ages cannot trigger or make an older position appear fresh', () => {
 const now = Date.now();
 const aircraft = [
  { ...a, hex: 'missing', seen_pos: undefined },
  { ...a, hex: 'bad', seen_pos: 'old' },
  { ...a, hex: 'negative', seen_pos: -60, observedAt: now - 60000 },
  a
 ];
 assert.deepEqual(candidates(aircraft, s, now).map(plane => plane.hex), ['test']);
});
