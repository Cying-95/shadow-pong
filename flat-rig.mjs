// Five independent points in the screen plane. The torso is a palm anchor;
// there is no foot-to-ground constraint or standing/walking IK in this rig.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const POINTS=['head','back','paddle','footA','footB'];
export const HEAD_R=40;
const REST={head:[12,-208],back:[-156,-56],paddle:[170,-56],footA:[-123,161],footB:[120,152]};
const GAINS={head:205,back:145,paddle:170,footA:175,footB:175};
export function flatTargets(center, offsets, neutral, facing, zone){
  const result={};
  for(const name of POINTS){
    const [rx,ry]=REST[name], o=offsets?.[name], n=neutral?.[name], g=GAINS[name];
    const dx=o&&n?clamp((o.x-n.x)*g,-260,260):0;
    const dy=o&&n?clamp((o.y-n.y)*g*(name.startsWith('foot')?-1:1),-335,335):0;
    result[name]={
      x:clamp(center.x+rx*facing+dx,zone.x0,zone.x1),
      y:clamp(center.y+ry+dy,name==='head'?120:145,zone.y1)
    };
  }
  return result;
}
// Elbow/knee hinge is a visual midpoint with a perpendicular bend. Both ends
// remain in the plane exactly where the input puts them, even overhead.
export function planeJoint(a,b,bend){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  const amount=Math.min(Math.abs(bend),d*.35)*Math.sign(bend);
  return {x:(a.x+b.x)*.5-(d>1?dy/d*amount:0),y:(a.y+b.y)*.5+(d>1?dx/d*amount:0)};
}
// Use the same face-center hit volume as the renderer and a swept substep.
export function contactPart(ball,paddle,head,paddleR,ballR,previous=null,t=1){
  const sample=(a,b)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const pd=previous?sample(previous.paddle,paddle):paddle;
  const hd=head && (previous?sample(previous.head,head):head);
  const hits=[['paddle',Math.hypot(ball.x-pd.x,ball.y-pd.y)/(paddleR+ballR)],
    ['head',hd?Math.hypot(ball.x-hd.x,ball.y-hd.y)/(HEAD_R+ballR):Infinity]];
  hits.sort((a,b)=>a[1]-b[1]);return hits[0][1]<=1?hits[0][0]:null;
}
