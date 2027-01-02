// Local-only white fiducial tracking. Coordinates are pixels, never video uploads.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const d = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const mix = (a,b,t) => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const mean = pts => ({x:pts.reduce((s,p)=>s+p.x,0)/pts.length,y:pts.reduce((s,p)=>s+p.y,0)/pts.length});
export const HOLD_MS = 240;
export const CALIBRATION_MS = 900;

// Bright, nearly neutral, compact islands with a dark border (black glove).
export function detectMarkers(rgba,w,h) {
  const n=w*h, mask=new Uint8Array(n), queue=new Int32Array(n), out=[];
  for(let i=0;i<n;i++){
    const r=rgba[4*i], g=rgba[4*i+1], b=rgba[4*i+2];
    if(Math.min(r,g,b)>=130 && Math.max(r,g,b)-Math.min(r,g,b)<=75 && (r+g+b)/3>=160) mask[i]=1;
  }
  for(let i=0;i<n;i++){
    if(!mask[i]) continue;
    let end=1, sx=0, sy=0, x0=w,x1=0,y0=h,y1=0;
    mask[i]=0; queue[0]=i;
    for(let j=0;j<end;j++){
      const k=queue[j], x=k%w,y=Math.floor(k/w);
      sx+=x;sy+=y;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(const v of [x>0?k-1:-1,x<w-1?k+1:-1,y>0?k-w:-1,y<h-1?k+w:-1]){
        if(v>=0 && mask[v]){mask[v]=0;queue[end++]=v;}
      }
    }
    const bw=x1-x0+1,bh=y1-y0+1;
    if(end<9 || end>n*0.009 || Math.max(bw,bh)>Math.min(bw,bh)*2.0 || end/(bw*bh)<0.48) continue;
    const x=sx/end,y=sy/end, radius=Math.max(bw,bh)*0.78;
    let dark=0,samples=0;
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6, px=Math.round(x+Math.cos(a)*radius),py=Math.round(y+Math.sin(a)*radius);
      if(px<0||px>=w||py<0||py>=h) continue;
      const k=4*(py*w+px);samples++;
      if((rgba[k]+rgba[k+1]+rgba[k+2])/3<115)dark++;
    }
    if(samples>=8 && dark/samples>=0.55)out.push({x,y,area:end});
  }
  return out;
}

// Explicit open-hand pose: wrist below two large knuckle anchors, five smaller
// tips ordered from thumb to pinky. Thumb is the lower of the two outer tips.
export function labelOpenHand(points) {
  if(points.length!==8)return null;
  const bySize=[...points].sort((a,b)=>b.area-a.area);
  if(bySize[2].area<bySize[3].area*1.65)return null;
  const palm=bySize.slice(0,3).sort((a,b)=>a.y-b.y), wrist=palm[2];
  const [left,right]=palm.slice(0,2).sort((a,b)=>a.x-b.x);
  const width=d(left,right), top=mean([left,right]);
  if(width<22 || right.x-left.x<width*.85 || wrist.y-top.y<width*.35 ||
     wrist.y-top.y>width*1.5 || Math.abs(wrist.x-top.x)>width*.5)return null;
  const tips=bySize.slice(3).sort((a,b)=>a.x-b.x);
  const delta=tips[0].y-tips[4].y;
  if(Math.abs(delta)<width*.15)return null;
  if(delta<0)tips.reverse();
  if(tips.some((p,i)=>i>0 && Math.abs(p.x-tips[i-1].x)<width*.10) ||
     tips.some((p,i)=>i>0 && (p.y>top.y-width*.12 || d(p,top)>width*3)) ||
     d(tips[0],top)>width*2.4 || tips[0].y>wrist.y+width*.2)return null;
  return [wrist,delta>0?left:right,delta>0?right:left,...tips];
}

function basePoints(palm) {
  const [w,i,p]=palm;
  return [mix(w,i,.47),i,mix(i,p,.33),mix(i,p,.67),p];
}
// One-to-one minimum-cost matching, including a miss option. Avoid accepting
// a near tie between similarly sized dots (more important than a false lock).
function assign(pred, candidates, gates) {
  const opts=pred.map((p,i)=>candidates.map((q,j)=>({j,c:d(p,q)/gates[i]+Math.abs(Math.log(q.area/p.area))*.20}))
    .filter(o=>o.c<1 && candidates[o.j].area/p.area>.38 && candidates[o.j].area/p.area<2.6)
    .sort((a,b)=>a.c-b.c).slice(0,4));
  let best=Infinity, result=[];
  function visit(i,used,cost,path){
    if(cost>=best)return;
    if(i===pred.length){best=cost;result=path.slice();return;}
    for(const o of opts[i])if(!used.has(o.j)){
      used.add(o.j);path.push(o.j);visit(i+1,used,cost+o.c,path);path.pop();used.delete(o.j);
    }
    path.push(-1);visit(i+1,used,cost+.94,path);path.pop();
  }
  visit(0,new Set(),0,[]);
  return result.map((j,i)=>{
    if(j<0)return null;
    const own=opts[i].find(o=>o.j===j);
    if(opts[i].some(o=>o.j!==j && !result.includes(o.j) && Math.abs(o.c-own.c)<.11) ||
       opts.some((list,k)=>k!==i && result[k]<0 && list.some(o=>o.j===j && Math.abs(o.c-own.c)<.10)))return null;
    return candidates[j];
  });
}
function transform(from,to,p){
  const a=from[0],b=from[1],c=to[0],e=to[1];
  const u={x:b.x-a.x,y:b.y-a.y},v={x:e.x-c.x,y:e.y-c.y};
  const den=u.x*u.x+u.y*u.y;
  if(den<1)return p;
  const re=(u.x*v.x+u.y*v.y)/den, im=(u.x*v.y-u.y*v.x)/den;
  const x=p.x-a.x,y=p.y-a.y;
  return {...p,x:c.x+re*x-im*y,y:c.y+im*x+re*y};
}
function smooth(prev,p,dt,width){
  const speed=d(prev,p)/Math.max(dt,.01)/width;
  const alpha=1-Math.exp(-dt*(7+Math.min(40,speed*8)));
  return {...mix(prev,p,alpha),area:p.area};
}
export class GloveTracker {
  constructor(){this.reset();}
  reset(){this.points=null;this.raw=null;this.cal=null;this.seen=[];this.lengths=[];this.status='calibrating';this.progress=0;this.last=0;}
  update(candidates,now,w,h){
    if(!this.points){
      const labeled=labelOpenHand(candidates);
      if(!labeled){this.cal=null;this.progress=0;return null;}
      const width=d(labeled[1],labeled[2]);
      if(!this.cal || this.cal.last+200<now || labeled.some((p,i)=>d(p,this.cal.points[i])>width*.15)){
        this.cal={points:labeled,start:now,last:now};this.progress=0;return null;
      }
      this.cal.last=now;
      this.progress=clamp((now-this.cal.start)/CALIBRATION_MS,0,1);
      if(this.progress<1)return null;
      this.points=labeled;this.raw=labeled;this.seen=labeled.map(()=>now);this.last=now;
      this.lengths=basePoints(labeled.slice(0,3)).map((p,i)=>d(p,labeled[3+i])/width);
      this.status='locked';return this.landmarks(w,h);
    }
    const old=this.raw,width=d(old[1],old[2]),dt=clamp((now-this.last)/1000,.01,.1);this.last=now;
    const palmPred=old.slice(0,3);
    // Bootstrap a common translation from all three distinct anchor locations.
    // The coherent hypothesis prevents a fast lateral move being mistaken for a swap.
    let shift={x:0,y:0}, best=Infinity;
    for(const a of palmPred)for(const b of candidates){
      if(b.area/a.area<.55 || b.area/a.area>1.9 || d(a,b)>width*1.1)continue;
      const dx=b.x-a.x,dy=b.y-a.y;
      const cost=palmPred.reduce((sum,p)=>{
        const q={...p,x:p.x+dx,y:p.y+dy};
        return sum+Math.min(width*.65,...candidates.filter(c=>c.area/p.area>.55 && c.area/p.area<1.9).map(c=>d(q,c)));
      },0)+Math.hypot(dx,dy)*.08;
      if(cost<best){best=cost;shift={x:dx,y:dy};}
    }
    const palm=assign(palmPred.map(p=>({...p,x:p.x+shift.x,y:p.y+shift.y})),candidates,Array(3).fill(width*.65));
    const ids=[0,1,2].filter(i=>palm[i]);
    if(ids.length<2){this.status=now-Math.min(...this.seen)>HOLD_MS?'lost':'occluded';return this.status==='lost'?null:this.landmarks(w,h);}
    const pair=ids.length===3?[1,2]:ids;
    const from=pair.map(i=>old[i]),to=pair.map(i=>palm[i]);
    const ratio=d(...to)/d(...from);
    if(ratio<.65 || ratio>1.5){this.status='lost';return null;}
    const predicted=old.map(p=>transform(from,to,p));
    // Large anchors are excluded from finger assignments; prevent cross-group stealing.
    const rest=candidates.filter(p=>!palm.includes(p));
    const fingers=assign(predicted.slice(3),rest,Array(5).fill(width*.78));
    const matches=[...palm,...fingers];
    this.raw=predicted.map((p,i)=>matches[i]||p);
    this.points=this.raw.map((p,i)=>{
      if(matches[i])this.seen[i]=now;
      // Missing tips follow the moving palm, rather than freezing on screen.
      const previous=this.points[i];
      return matches[i]?smooth(previous,p,dt,width):transform(from,to,previous);
    });
    if(this.seen.some(t=>now-t>HOLD_MS)){this.status='lost';return null;}
    this.status=matches.every(Boolean)?'locked':'occluded';
    return this.landmarks(w,h);
  }
  landmarks(w,h){
    const b=basePoints(this.points),tips=this.points.slice(3),width=d(this.points[1],this.points[2]);
    const result=[this.points[0]];
    result.markerCurl={};
    for(let i=0;i<5;i++){
      const base=b[i],tip=tips[i],extension=d(base,tip)/Math.max(1,width);
      const curl=clamp((1-extension/Math.max(.1,this.lengths[i]))/.65,0,1);
      result.push(i===0?mix(this.points[0],base,.5):base,i===0?base:mix(base,tip,.38),mix(base,tip,.72),tip);
      result.markerCurl[4+4*i]=curl;
    }
    const normalized=result.map(p=>({x:p.x/w,y:p.y/h,z:0}));
    normalized.markerCurl=result.markerCurl;
    return normalized;
  }
}
