import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flatTargets,planeJoint,contactPart,POINTS,HEAD_R} from '../flat-rig.mjs';
const zone={x0:60,x1:640,y0:250,y1:840};const center={x:350,y:480};
const neutral=Object.fromEntries(POINTS.map(k=>[k,{x:0,y:0}]));
test('each finger controls exactly its corresponding endpoint',()=>{
  const base=flatTargets(center,neutral,neutral,1,zone);
  for(const name of POINTS){
    const offsets=structuredClone(neutral);offsets[name]={x:.25,y:-.3};
    const moved=flatTargets(center,offsets,neutral,1,zone);
    for(const k of POINTS)if(k!==name)assert.deepEqual(moved[k],base[k]);else assert.notDeepEqual(moved[k],base[k]);
  }
});
test('both feet can lift above torso and move independently',()=>{
  const offsets=structuredClone(neutral);offsets.footA.y=2;offsets.footB.y=1.8;
  const result=flatTargets(center,offsets,neutral,1,zone);assert.ok(result.footA.y<center.y);assert.ok(result.footB.y<center.y);
});
test('palm movement translates all points without changing individual offsets',()=>{
  const a=flatTargets(center,neutral,neutral,1,zone),b=flatTargets({x:360,y:490},neutral,neutral,1,zone);
  for(const k of POINTS)assert.deepEqual(b[k],{x:a[k].x+10,y:a[k].y+10});
});
test('mirror neutral spread and bounds',()=>{
  const other={x0:960,x1:1540,y0:250,y1:840};
  const a=flatTargets(center,null,null,1,zone),b=flatTargets({x:1600-center.x,y:center.y},null,null,-1,other);
  for(const k of POINTS)assert.equal(a[k].x+b[k].x,1600);
  const c=flatTargets({x:10000,y:-10000},null,null,1,zone);
  for(const k of POINTS)assert.equal(c[k].x,640);
});
test('head and paddle can return ball without double-contact',()=>{
  const p={x:250,y:300},h={x:100,y:200};
  assert.equal(contactPart(h,p,h,34,11),'head');
  assert.equal(contactPart(p,p,h,34,11),'paddle');
  assert.equal(contactPart({x:100,y:200+HEAD_R+12},p,h,34,11),null);
  assert.equal(contactPart(p,p,p,34,11),'paddle');
  assert.equal(contactPart(p,p,null,34,11),'paddle');
});
test('swept head intersection and free plane joints',()=>{
  assert.equal(contactPart({x:150,y:100},{x:600,y:600},{x:200,y:100},34,11,{head:{x:100,y:100},paddle:{x:600,y:600}},.5),'head');
  assert.deepEqual(planeJoint({x:10,y:10},{x:10,y:10},50),{x:10,y:10});
  const j=planeJoint({x:100,y:500},{x:300,y:200},35);assert.ok(Number.isFinite(j.x)&&Number.isFinite(j.y));
});
