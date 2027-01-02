import { planeJoint, HEAD_R } from './flat-rig.mjs';
// Original articulated shadow theatre artwork. The game continues to own all
// kinematics, tracking and collisions; this module only paints them.
const dark = '#32281f', edge = '#2a2118', gold = '#a68b5d', pale = '#c1a575';
const TAU = Math.PI * 2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const xy=(x,y)=>({x,y});
function path(c,s){const p=new Path2D(s);return p;}
function ellipse(c,x,y,rx,ry,fill,stroke=null,w=1){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fillStyle=fill;c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke();}
}
function line(c,pts,stroke=edge,w=2){
  c.beginPath();pts.forEach((v,i)=>i?c.lineTo(v.x,v.y):c.moveTo(v.x,v.y));
  c.strokeStyle=stroke;c.lineWidth=w;c.lineJoin='round';c.lineCap='round';c.stroke();
}
let grain;
function texture(c){
  if(grain)return grain;
  const tile=document.createElement('canvas');tile.width=128;tile.height=128;
  const t=tile.getContext('2d');let seed=37;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<5400;i++){
    t.fillStyle=rnd()<.54?'rgba(25,14,8,.17)':'rgba(224,192,135,.12)';
    t.fillRect(rnd()*128,rnd()*128,1+rnd()*2,1+rnd()*1.4);
  }
  for(let i=0;i<25;i++){
    const x=rnd()*128,y=rnd()*128,r=3+rnd()*9,g=t.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(26,15,9,.21)');g.addColorStop(1,'rgba(26,15,9,0)');
    t.fillStyle=g;t.fillRect(x-r,y-r,2*r,2*r);
  }
  grain=c.createPattern(tile,'repeat');return grain;
}
function leather(c,p,box,base='#6b5940',detail){
  c.save();c.fillStyle=base;c.fill(p);c.clip(p);
  const [x,y,w,h]=box;const g=c.createLinearGradient(x,y,x+w,y+h*.65);
  g.addColorStop(0,'rgba(18,12,8,.54)');g.addColorStop(.45,'rgba(230,192,116,.12)');g.addColorStop(1,'rgba(22,16,10,.57)');
  c.fillStyle=g;c.fillRect(x,y,w,h);c.fillStyle=texture(c);c.fillRect(x,y,w,h);
  if(detail)detail();c.restore();c.strokeStyle=edge;c.lineWidth=2.6;c.stroke(p);
}
function rosette(c,x,y,r,col=gold){
  c.save();c.translate(x,y);c.strokeStyle=col;c.lineWidth=1.2;
  for(let i=0;i<8;i++){
    const a=i*TAU/8;c.save();c.rotate(a);
    c.beginPath();c.ellipse(0,-r*.48,r*.24,r*.47,0,0,TAU);c.stroke();
    ellipse(c,0,-r*.93,1.25,1.25,pale);c.restore();
  }
  ellipse(c,0,0,r*.19,r*.19,dark,col,1);c.restore();
}
function scallop(c,x,y,w,step=9){
  c.strokeStyle=gold;c.lineWidth=1.2;c.beginPath();
  for(let i=0;i<w;i+=step){c.moveTo(x+i,y);c.quadraticCurveTo(x+i+step/2,y+step*.7,x+i+step,y);}
  c.stroke();
}
function scroll(c,x,y,r,flip=1){
  c.save();c.translate(x,y);c.scale(flip,1);c.strokeStyle=gold;c.lineWidth=1.6;c.beginPath();
  for(let i=0;i<=40;i++){const a=i/40*TAU*1.3,d=r*(1-i/45);const px=Math.cos(a)*d,py=Math.sin(a)*d;i?c.lineTo(px,py):c.moveTo(px,py);}
  c.stroke();c.restore();
}
function pin(c,x,y,r=4.5){ellipse(c,x,y,r,r,'#9f8964',edge,1.2);ellipse(c,x,y,1.45,1.45,'#3a2c20');}
// Elongated, individually cut leather joint segments (local y follows the bone).
function segment(c,a,b,width,kind,base){
  const len=Math.hypot(b.x-a.x,b.y-a.y);if(len<1)return;
  c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x)-Math.PI/2);
  const r=width/2, end=r*(kind==='trouser'? .78:.69);
  const p=path(c,`M ${-r*.55} -5 Q ${-r*1.12} ${len*.1} ${-r} ${len*.46} L ${-end*1.17} ${len*.91} Q ${-end} ${len+6} 0 ${len+6} Q ${end} ${len+5} ${end*1.12} ${len*.88} L ${r} ${len*.20} Q ${r*.74} -9 0 -9 Z`);
  leather(c,p,[-r-5,-10,2*r+10,len+22],base,()=>{
    c.strokeStyle='rgba(203,176,119,.58)';c.lineWidth=1.5;
    c.beginPath();c.moveTo(-r*.64,1);c.quadraticCurveTo(-r*.8,len*.32,-end*.68,len-1);c.moveTo(r*.64,1);c.quadraticCurveTo(r*.8,len*.32,end*.68,len-1);c.stroke();
    if(kind==='trouser'){
      scroll(c,-r*.18,len*.28,r*.70);scroll(c,r*.16,len*.56,r*.62,-1);rosette(c,0,len*.76,r*.50);
      for(let j=0;j<3;j++)scallop(c,-end,len-5-j*6,end*2,8);
    }else{
      rosette(c,0,len*.37,Math.max(3,r*.54));scroll(c,0,len*.66,r*.55);
      scallop(c,-end,len*.80,end*2,6);
    }
    for(let y=3;y<len;y+=7){ellipse(c,-r*.70,y,1,1,pale);ellipse(c,r*.70,y,1,1,pale);}
  });
  c.restore();
}
function boot(c,x,y,angle=0){
  c.save();c.translate(x,y);c.rotate(angle);
  const p=path(c,'M -13 -19 Q 0 -25 13 -18 L 13 -2 Q 28 3 35 -4 Q 40 -8 43 -2 Q 47 9 34 15 Q 16 20 -9 10 L -15 3 Z');
  leather(c,p,[-17,-25,63,48],'#4c3e2c',()=>{scroll(c,15,6,8);scallop(c,-10,-8,25,6);});
  c.restore();
}
function head(c,pal,p,t){
  c.save();
  // Rotate around the face centre, not the distant torso.
  c.rotate((p.rig?.head.tilt||0)*.45+Math.sin(t*1.2+p.side)*.025);
  c.translate(-4,35);
  // A large embroidered cloud crown with silhouetted scalloped cutwork.
  c.save();c.translate(p.side===0?-32:-39,-77);c.rotate(p.side===0?-.82:-.55);c.scale(p.side===0?.91:1,p.side===0?1.02:.93);
  let outline='M 3 31 Q -27 17 -46 -2 Q -70 -17 -78 -39 Q -72 -61 -43 -78 Q -16 -103 9 -107 Q 36 -109 49 -88 Q 60 -63 39 -30 L 12 25 Z';
  const fan=path(c,outline);
  leather(c,fan,[-83,-111,145,145],pal.crown,()=>{
    c.strokeStyle=gold;c.lineWidth=3;c.stroke(path(c,'M -1 19 Q -61 -12 -67 -39 Q -39 -83 7 -97 Q 51 -100 42 -61 Q 28 -13 -1 19'));
    c.strokeStyle='#cab082';c.lineWidth=1;c.stroke(path(c,'M 0 10 Q -49 -16 -56 -39 Q -26 -73 8 -88 Q 42 -90 31 -53 Q 16 -12 0 10'));
    for(const [x,y,r] of [[0,-67,17],[-25,-54,14],[9,-37,17],[-38,-30,9],[-9,-13,12]]){rosette(c,x,y,r);scroll(c,x-4,y+5,r*.85);}
  });
  for(let i=0;i<23;i++){
    const a=-2.86+i*.142,x=-12+63*Math.cos(a),y=-47+64*Math.sin(a);
    c.save();c.translate(x,y);c.rotate(a+Math.PI/2);
    const feather=path(c,'M -4 5 Q -7 -7 0 -23 Q 7 -9 4 5 Z');c.fillStyle=edge;c.fill(feather);
    c.strokeStyle=gold;c.lineWidth=.9;c.stroke(feather);c.restore();
  }c.restore();
  // Helmet, decorated elongated crest, and a distinct side-profile face.
  const cap=path(c,'M -31 -56 Q -43 -79 -29 -101 Q -17 -113 -11 -141 L -2 -160 L 5 -135 Q 11 -118 28 -101 Q 38 -82 23 -54 Z');
  leather(c,cap,[-47,-162,90,112],pal.crown,()=>{
    scroll(c,-13,-96,14);rosette(c,3,-100,12);scallop(c,-31,-75,59,8);scallop(c,-27,-66,51,6);
    for(let y=-140;y<-113;y+=6)ellipse(c,-3,y,2,2,pale);
  });
  for(const [x,y,r] of [[-23,-105,5],[-34,-94,5],[-39,-79,6],[18,-102,5],[-4,-158,4]])ellipse(c,x,y,r,r,dark,gold,1.4);
  const face=path(c,'M -15 -61 Q -6 -72 14 -65 Q 22 -57 21 -43 L 33 -32 L 23 -28 Q 27 -25 24 -19 Q 21 -15 20 -9 Q 14 -2 7 1 L 8 11 L -9 11 L -11 -8 Q -29 -17 -24 -38 Z');
  leather(c,face,[-32,-74,67,90],'#baa078',()=>{
    c.strokeStyle=edge;c.lineWidth=2.2;c.stroke(path(c,'M 1 -49 Q 12 -55 19 -48 M 5 -43 Q 13 -48 20 -42 Q 13 -37 5 -43 M 22 -23 L 15 -24 M -9 -25 Q -21 -33 -14 -41 Q -7 -45 -8 -34'));
    ellipse(c,13,-43,2,2,edge);
  });
  const curl=path(c,'M -22 -62 Q -35 -50 -27 -26 Q -24 -14 -14 -10 L -13 -21 Q -24 -35 -14 -51 Z');
  leather(c,curl,[-36,-68,25,62],pal.base,()=>scroll(c,-23,-42,7));
  if(p.side===1){c.strokeStyle=edge;c.lineWidth=2;for(let i=0;i<5;i++){c.beginPath();c.moveTo(16+i*2,-16);c.quadraticCurveTo(26+i*2,10,16+i*2,27+i*3);c.stroke();}}
  if(p.tauntTime>0){c.strokeStyle='#593526';c.lineWidth=7;c.beginPath();c.moveTo(24,-22);c.quadraticCurveTo(44,-31,55+Math.sin(t*18)*12,-16);c.stroke();}
  c.restore();
}
function torso(c,pal){
  const p=path(c,'M -29 -157 Q -12 -169 10 -164 L 34 -151 Q 25 -121 30 -86 L 40 -13 Q 17 0 -35 -8 L -38 -58 Q -32 -107 -29 -157 Z');
  leather(c,p,[-42,-172,86,176],pal.base,()=>{
    c.strokeStyle=gold;c.lineWidth=1.5;c.stroke(path(c,'M -23 -151 Q -12 -136 7 -128 L 28 -146 M -19 -141 L -10 -12 M -12 -143 L -3 -12 M 26 -131 Q 19 -71 27 -17'));
    for(let y=-117;y<-25;y+=28){rosette(c,12,y,12);scroll(c,-21,y,6,-1);}
    scallop(c,-30,-20,63,8);scallop(c,-30,-13,64,8);
  });
  pin(c,0,-158,4);pin(c,0,-6,4);
}
function legs(c,p,pal,floor,scale){
  const footY=(floor-35-p.hip.y)/scale,bend=Math.max(0,225-footY)*.45;
  for(let i=0;i<2;i++){
    const leg=p.rig?.legs[i], sw=Math.sin(p.walk+i*Math.PI)*22;
    const hx=i?15:-12, k=xy(hx+(i?33:-23)+sw*.55+bend+(leg?.kick||0)*.45,footY*.48-(leg?.lift||0)*.32);
    const a=xy(hx+(i?48:-55)+sw+(leg?.kick||0),footY-15-(leg?.lift||0));
    segment(c,xy(hx,-6),k,67,'trouser',i?pal.base:pal.crown);
    segment(c,k,a,55,'trouser',pal.base);boot(c,a.x,a.y,.10*(i?1:-1));pin(c,k.x,k.y,5);
  }
}
function arm(c,a,b,h,pal){
  segment(c,a,b,32,'arm',pal.crown);segment(c,b,h,24,'arm',pal.base);
  pin(c,a.x,a.y,5);pin(c,b.x,b.y,4);ellipse(c,h.x,h.y,9,8,pal.base,edge,2);
}
function rods(c,p){
  const f=p.flat;
  for(const v of [f.head,f.back,p.pad,f.footA,f.footB]){
    line(c,[xy(v.x,-35),xy(v.x,v.y)],'rgba(57,42,26,.30)',1.15);
  }
}
export function drawLeatherPuppet(c,p,t,{scale,paddleRadius}){
  const pal=p.side===0?{base:'#68553a',crown:'#51432e'}:{base:'#786447',crown:'#564735'};
  const f=p.flat, facing=p.facing, hip=p.hip;
  const world=(x,y)=>xy(hip.x+x*facing*scale,hip.y+y*scale);
  rods(c,p);
  // Draw the limb bones in world space; feet are free points rather than
  // products of the floor height. Both knees and elbows articulate in 2D.
  for(const [i,key] of ['footA','footB'].entries()){
    const a=world(i?16:-16,-6),b=f[key],k=planeJoint(a,b,(i?1:-1)*28*facing);
    segment(c,a,k,56,'trouser',i?pal.base:pal.crown);
    segment(c,k,b,47,'trouser',pal.base);pin(c,k.x,k.y,4.5);
    c.save();c.translate(b.x,b.y);c.scale(facing,1);boot(c,0,0,Math.atan2(b.y-k.y,(b.x-k.x)*facing)-Math.PI/2);c.restore();
  }
  const backShoulder=world(-22,-145),backElbow=planeJoint(backShoulder,f.back,-28*facing);
  arm(c,backShoulder,backElbow,f.back,pal);
  // Neck stays visually connected to its independently controlled face.
  const neck=world(0,-162),headBase=xy(f.head.x,f.head.y+30*scale);
  line(c,[neck,headBase],'#4a3a28',12*scale);
  line(c,[neck,headBase],'rgba(173,145,91,.58)',3*scale);
  c.save();c.translate(hip.x,hip.y);c.scale(facing*scale,scale);torso(c,pal);c.restore();
  c.save();c.translate(f.head.x,f.head.y);c.scale(facing*scale,scale);head(c,pal,p,t);c.restore();
  pin(c,neck.x,neck.y,4);
  arm(c,p.shoulder,p.elbow,p.hand,pal);
  const ex=p.pad.x-Math.cos(p.angle)*(paddleRadius-4),ey=p.pad.y-Math.sin(p.angle)*(paddleRadius-4);
  line(c,[p.hand,xy(ex,ey)],'#332820',7);
  ellipse(c,p.pad.x,p.pad.y,paddleRadius,paddleRadius,'#322c24','#201c17',2);
  const flash=(pt,r,amount)=>{
    if(amount<=0)return;
    c.beginPath();c.arc(pt.x,pt.y,r+3+(1-amount)*10,0,TAU);c.strokeStyle=`rgba(163,97,38,${amount*.75})`;c.lineWidth=2.5;c.stroke();
  };
  flash(p.pad,paddleRadius,p.flash);flash(f.head,HEAD_R,p.headFlash);
}
export function drawTheatreTable(c,{x0,x1,y},netX,netTop,floor){
  const bottom=floor-45;
  for(const x of [x0+38,x1-38]){
    leather(c,path(c,`M ${x-7} ${y+10} L ${x+7} ${y+10} L ${x+5} ${bottom} L ${x-5} ${bottom} Z`),[x-9,y,18,bottom-y+4],'#705739');
    line(c,[xy(x+(x===x0+38?8:-8),y+18),xy(x+(x===x0+38?23:-23),y+47)],'#4c3625',5);
  }
  leather(c,path(c,`M ${x0-10} ${y} L ${x1+10} ${y} L ${x1+10} ${y+8} L ${x1-10} ${y+11} L ${x1-10} ${y+22} Q ${(x0+x1)/2} ${y+30} ${x0+10} ${y+22} L ${x0+10} ${y+11} L ${x0-10} ${y+8} Z`),[x0-12,y,x1-x0+24,32],'#695033');
  line(c,[xy(x0+38,bottom-38),xy(x1-38,bottom-38)],'#493422',7);
  line(c,[xy(netX,netTop),xy(netX,y)],'#483929',3);
  for(let yy=netTop+4;yy<y;yy+=7)line(c,[xy(netX-8,yy),xy(netX+8,yy)],'#4e3c2d',1);
}
