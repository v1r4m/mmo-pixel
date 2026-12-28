import zlib from 'node:zlib'; import fs from 'node:fs';
import * as P from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';
import { stampFigure } from './engine/body/stamps.js';
import { patternOf, patternSum } from './engine/pixelcore.js';
const crcT=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
const crc=b=>{let c=~0;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return ~c>>>0};
const chunk=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(d.length);c.writeUInt32BE(crc(b));return Buffer.concat([l,b,c])};
function png(f,w,h,px){const h0=Buffer.alloc(13);h0.writeUInt32BE(w);h0.writeUInt32BE(h,4);h0[8]=8;h0[9]=6;const raw=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++)Buffer.from(px.buffer,px.byteOffset+y*w*4,w*4).copy(raw,y*(w*4+1)+1);fs.writeFileSync(f,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h0),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))}
function save(name,pb){const n=pb.w*pb.h,a=new Uint8Array(n*4),N=new Uint8Array(n*4),E=new Uint8Array(n*4);
 for(let i=0;i<n;i++){const k=i*4,on=pb.aux[k]!==0;for(let c=0;c<3;c++){a[k+c]=pb.albedo[k+c];E[k+c]=pb.albedo[k+c]*pb.aux[k+1]/255}a[k+3]=on?255:0;E[k+3]=255;
  const nx=on?(pb.aux[k+2]-128)/127:0,ny=on?-(pb.aux[k+3]-128)/127:0,nz=Math.sqrt(Math.max(.05,1-nx*nx-ny*ny));N[k]=nx*127+128;N[k+1]=ny*127+128;N[k+2]=nz*127+128;N[k+3]=255}
 png(`out/${name}_a.png`,pb.w,pb.h,a);png(`out/${name}_n.png`,pb.w,pb.h,N);png(`out/${name}_e.png`,pb.w,pb.h,E)}
P.setFrame(640,360);
const R=(...c)=>P.rampFrom(c,7);
const surf=(name,w,h,ramp,pat,extra)=>{const pb=new P.PixelBuf(w,h);P.paintSurface(pb,P.shapeRect(0,0,w,h),P.formFlat(),{ramp,pattern:pat},{z:.5});extra?.(pb);save(name,pb)};
surf('asphalt',256,256,R(0x0c0f16,0x262b36,0x4a5160),patternSum(patternOf('cells',{cell:[26,18],cracks:.3}),patternOf('grain',{})));
surf('concrete',256,192,R(0x14151c,0x3c3e4a,0x7d7c84),patternSum(patternOf('courses',{cell:[34,16]}),patternOf('grain',{})),pb=>{
 for(let r=0;r<4;r++)for(let c=0;c<7;c++){if((r*5+c*3)%4<2){const x=14+c*35,y=14+r*44;pb.brush({z:.4,emis:0});pb.rect(x-2,y-2,20,26,0x15161e);const on=(r+c*2)%3===0;pb.brush({z:.3,emis:on?170:0});pb.rect(x,y,16,22,on?((c&1)?0xffb35c:0x4fd8e8):0x1b2434);pb.brush({z:.2,emis:0});pb.rect(x+7,y,2,22,0x15161e)}}});
surf('camper',192,88,R(0x3a2a24,0xb09070,0xf0dcb4),patternSum(patternOf('panels',{cell:[32,22]}),patternOf('grain',{})),pb=>{
 pb.brush({z:.4});pb.rect(0,40,192,10,0xc2553a);pb.rect(0,51,192,3,0x2f8f8c);
 for(const[x,w]of[[16,44],[72,30],[146,34]]){pb.brush({z:.35,emis:0});pb.rect(x-2,10,w+4,26,0x241c1c);pb.brush({z:.3,emis:200});pb.rect(x,12,w,22,0xffc070);pb.brush({z:.25,emis:120});pb.rect(x,12,6,22,0xc8643c);pb.rect(x+w-6,12,6,22,0xc8643c)}
 pb.brush({z:.35,emis:0});pb.rect(112,12,26,72,0x241c1c);pb.brush({z:.3});pb.rect(114,14,22,70,0xa8886a);pb.brush({z:.2,emis:160});pb.rect(118,20,14,16,0xffc070)});
// sprites: 4 views + walk 6 frames
const cw=64,ch=80,looks=[[0x7a2f3c,0xd8604c,0xf2a878],[0x1c3b4a,0x2f7f88,0x8fd8cc],[0x3a3420,0x8a7a3a,0xe0cc70]];
const pb=new P.PixelBuf(cw*10,ch*3);
const T0=performance.now();
looks.forEach((c,li)=>{const B=createBody({built:onTwo({drawn:'solid'}),row:{belt:true,boots:.1,hairLen:[.02,.1,.03][li]},size:56,z:.4,outline:0x0b0a10,colors:{skin:R(0x7a4434,0xd89a74,0xffe0c0),top:R(...c),legs:R(0x10121c,0x30364c,0x646c84),hair:R(0x120c12,0x3a2430,0x7a4a4c),shoes:R(0x0c0a0e,0x2c2226,0x5a4640)}});
 for(let i=0;i<10;i++){const p=B.pose;if(i<4){p.legs='stand';p.stride=0;p.yaw=[Math.PI/2,Math.PI/4,0,-Math.PI/2][i]}else{p.yaw=0;p.legs='walk';p.stride=(i-4)/6}
  B.build();const S=stampFigure(B);for(let k=0;k<S.n;k++){const q=S.nrm[k];pb.brush({z:.4,nx:((q&255)-128)/127,ny:((q>>8)-128)/127});pb.rect(cw*i+32+S.x[k],ch*li+74+S.y[k],S.w[k],S.h[k],S.colors[S.key[k]])}}});
console.log('30 frames',(performance.now()-T0).toFixed(0)+'ms');save('chars',pb);
