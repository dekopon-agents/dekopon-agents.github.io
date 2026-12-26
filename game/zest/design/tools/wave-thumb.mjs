// How a person with a thumb on a phone gets on with the long wave, from the bend before it: over all the moments he can arrive at.
//   naive   follows the line and the arrows and never looks for the wave
//   sees    a second into the straight he goes for the nearest face, 0.25 s late, with a thumb that is either hard over or not at all
//   steady  the same with a gentler thumb
import { readFileSync } from "node:fs";
const G=import.meta.dirname+"/../..";
const { World } = await import(G+"/sim/world.js"), { Race } = await import(G+"/sim/race.js");
const course=JSON.parse(readFileSync(process.argv[2])), world=new World(course), {route}=world, r=world.sea.waves.roller, from=route.nearest(140,76).s, to=route.nearest(-135,-15).s;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
for (const kind of ["naive","sees","steady"]) {
  const rows=[];
  for (let n=0;n<16;n++) {
    const race=new Race(world,{mode:"free"}); race.time=0; race.clock=40+n*r.every/16; const q=race.player,c=q.craft,s0=from-75,at=route.at(s0,0);
    Object.assign(c,{x:at.x,z:at.z,yaw:at.yaw,vx:Math.sin(at.yaw)*17,vz:Math.cos(at.yaw)*17}); c.y=world.surface(c.x,c.z,race.clock); q.s=s0;
    const late=[]; let on=0,all=0,first=null,falls=0,was=false,lurch=0,t=0,inside=0;
    while(q.s<to&&t<40){ t+=1/60; const v=Math.max(8,Math.hypot(c.vx,c.vz)), ahead=8+v*0.6; let off=0;
      if(q.s>from-10)inside+=1/60;
      if(kind!=="naive"&&inside>0.8){ const m=world.sea.ridden(route.at(q.s+ahead,0),race.clock+ahead/v,q.offset); if(m!==null)off=Math.max(-24,Math.min(24,m)); }
      const aim=route.at(q.s+ahead,off), e=wrap(Math.atan2(aim.x-c.x,aim.z-c.z)-c.yaw), wobble=Math.sin(t*2.3+n)*0.05;
      let want=-(e+wobble)*(kind==="steady"?1.6:3); want=Math.max(-1,Math.min(1,want)); if(kind==="sees")want=Math.abs(want)<0.25?0:Math.sign(want);
      late.push(want); const steer=late.length>15?late[late.length-16]:0;
      race.step({throttle:1,brake:0,steer,hop:false,boost:false}); for(const e of race.drain())if(e.type==="lurch"&&q.s>from)lurch++;
      if(q.s>from&&q.s<to){const l=world.sea.lift(world.sea.rollerAt(c.x,c.z,race.clock)),is=l>0.4;all++;on+=l;if(is&&first===null)first=q.s-from;if(was&&!is)falls++;was=is;}
    }
    rows.push({share:on/all,first,falls,lurch,time:all/60});
  }
  const mean=k=>rows.reduce((a,x)=>a+(x[k]??288),0)/rows.length;
  console.log(kind.padEnd(7),"share",mean("share").toFixed(2),"first on after",mean("first").toFixed(0)+" m","falls",mean("falls").toFixed(1),"lurches",mean("lurch").toFixed(1),"time",mean("time").toFixed(1),"|",rows.map(x=>x.share.toFixed(1)).join(" "));
}
