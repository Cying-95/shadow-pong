import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectMarkers,GloveTracker,labelOpenHand} from '../glove-tracker.mjs';
const pts=[
  [160,190,100],[130,150,100],[190,150,100],
  [96,153,35],[126,81,35],[151,65,35],[177,78,35],[207,103,35]
].map(([x,y,area])=>({x,y,area}));
const move=(p,dx=0,dy=0)=>p.map(q=>({...q,x:q.x+dx,y:q.y+dy}));
function calibrated(points=pts){
  const t=new GloveTracker();
  for(let n=0;n<=1000;n+=50)t.update(points,n,320,240);
  assert.equal(t.status,'locked');return t;
}
test('detects white islands on black, rejects broad white regions and bright-colored objects',()=>{
  const w=320,h=240,rgba=new Uint8ClampedArray(w*h*4);
  for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
  for(const p of pts)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(Math.hypot(x-p.x,y-p.y)<=Math.sqrt(p.area/Math.PI)){
      const j=(y*w+x)*4;rgba[j]=rgba[j+1]=rgba[j+2]=235;
    }
  }
  for(let y=0;y<60;y++)for(let x=0;x<50;x++){const j=(y*w+x)*4;rgba[j]=rgba[j+1]=rgba[j+2]=230;}
  for(let y=20;y<32;y++)for(let x=240;x<252;x++){const j=(y*w+x)*4;rgba[j]=255;rgba[j+1]=200;}
  const detected=detectMarkers(rgba,w,h);assert.equal(detected.length,8);assert.ok(labelOpenHand(detected));
});
test('calibrates both thumb orientations; rejects incomplete and ambiguous layouts',()=>{
  assert.equal(labelOpenHand(pts.slice(0,7)),null);
  const reversed=pts.map(p=>({...p,x:320-p.x}));
  assert.equal(labelOpenHand(reversed)[3].x,224);
  const t=calibrated(reversed), lm=t.update(reversed,1050,320,240);
  assert.equal(lm.length,21);assert.equal(lm[4].x,224/320);
});
test('calibration restarts on movement and resets explicitly',()=>{
  const t=new GloveTracker();
  t.update(pts,0,320,240);t.update(pts,150,320,240);
  t.update(move(pts,30),300,320,240);assert.equal(t.progress,0);
  t.reset();assert.equal(t.status,'calibrating');
});
test('individual ring finger flex changes only its calibrated curl',()=>{
  const t=calibrated();
  const altered=pts.map((p,i)=>i===6?{...p,y:p.y+27}:p);
  let lm;for(let n=1050;n<=1250;n+=50)lm=t.update(altered,n,320,240);
  assert.equal(t.status,'locked');assert.ok(lm.markerCurl[16]>.35);assert.ok(lm.markerCurl[20]<.05);
});
test('adaptive filter suppresses small jitter but follows a fast translation',()=>{
  const t=calibrated();
  let lm=t.update(move(pts,1),1033,320,240);
  assert.ok(lm[12].x*320-151<.8);
  lm=t.update(move(pts,30),1066,320,240);
  assert.ok(lm[12].x*320-151>15);
});
test('missing fingertip follows palm, then expires and reacquires',()=>{
  const t=calibrated();
  const missing=move(pts,12,4).filter((_,i)=>i!==5);
  let lm=t.update(missing,1050,320,240);
  assert.equal(t.status,'occluded');assert.ok(lm[12].x*320>160);
  for(let n=1100;n<=1300;n+=50)lm=t.update(missing,n,320,240);
  assert.equal(lm,null);assert.equal(t.status,'lost');
  lm=t.update(move(pts,12,4),1350,320,240);
  assert.ok(lm);assert.equal(t.status,'locked');
});
test('whole hand occlusion expires; independent trackers do not share state',()=>{
  const a=calibrated(), b=calibrated(move(pts,20));
  assert.ok(a.update([],1050,320,240));assert.equal(a.status,'occluded');
  assert.equal(a.update([],1300,320,240),null);assert.equal(a.status,'lost');
  assert.equal(b.status,'locked');
});
