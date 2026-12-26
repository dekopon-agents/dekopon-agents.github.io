// Rides the long wave over and over, well and badly. Only on a branch that has a wave to surf.
//   node game/zest/design/tools/wave.mjs game/zest/courses/hang-tangerine.json
import { readFileSync } from "node:fs";
const G=import.meta.dirname+"/../..";
const { World } = await import(G+"/sim/world.js"); const { Race } = await import(G+"/sim/race.js"); const { Driver } = await import(G+"/sim/ai.js");
const course=JSON.parse(readFileSync(process.argv[2])); const world=new World(course); const r=world.sea.waves.roller, {route}=world;
console.log("length",route.length.toFixed(0));
for(const p of course.route){const n=route.nearest(...p);console.log(p.join(","),"s",n.s.toFixed(0),"yaw",(route.at(n.s).yaw*57.3).toFixed(0),"depth",world.terrain.depth(...p).toFixed(1));}
let mis=0;for(let t=0;t<5;t+=0.05)for(let k=-6;k<6;k++){const o={x:r.x,z:r.z};const f=k*r.apart+ (t%1)*r.apart/1; }
const mode=process.argv[3]??"pilot";
for(const seed of [1,2,3]){
 const race=new Race(world,{seed,player:new Driver({name:"t",drift:0,wide:0,boost:0.3,hops:0.5,tricks:["peel-flip","leaf-spin"],swift:1},seed)});
 const log=[];let last=0,on=0,tot=0,wipe=0,miss=0;const lur=[];const per={};
 while(!race.done&&race.time<200){race.step(null);
  for(const q of race.racers){const c=q.craft;if(!c.flying&&q.s>r0(world)[0]&&q.s<r0(world)[1]){const l=world.sea.lift(world.sea.rollerAt(c.x,c.z,race.clock));const p=per[q.who]??={on:0,n:0,v:0,max:0};p.n++;p.on+=l>0.5;const v=Math.hypot(c.vx,c.vz);p.v+=v;p.max=Math.max(p.max,v);}}
  const c=race.player.craft;if(mode==="v"&&seed===1&&race.time-last>0.5&&race.player.s>r0(world)[0]-20&&race.player.s<r0(world)[1]+20){last=race.time;const g=world.sea.rollerAt(c.x,c.z,race.clock);console.log(race.time.toFixed(1),"s",race.player.s.toFixed(0),"off",race.player.offset?.toFixed(1),"gap",g.gap.toFixed(1),"str",g.strength.toFixed(2),"v",Math.hypot(c.vx,c.vz).toFixed(1),"y",c.y.toFixed(1),"roll",c.roll.toFixed(2),c.flying?"FLY":"");}
  for(const e of race.drain()){if(e.type==="wipeout")wipe++;if(e.type==="lurch"){const q=e.racer,c=q.craft;lur.push(q.who+"@"+q.s.toFixed(0)+(q.s>r0(world)[0]&&q.s<r0(world)[1]?"/lift"+world.sea.lift(world.sea.rollerAt(c.x,c.z,race.clock)).toFixed(2):"")+"/"+e.force.toFixed(2));}if(e.type==="buoy-miss")miss++;}
 }
 const q=race.results();console.log("time",q.time?.toFixed(1),q.laps.map(l=>l.toFixed(1)).join("/"),"wipe",wipe,"miss",miss,q.order.map(o=>o.who+" "+o.time?.toFixed(1)).join(", "));
 console.log("   lurches",lur.join(" "));
 console.log("  ",Object.entries(per).map(([w,p])=>w+" on "+(p.on/p.n).toFixed(2)+" v "+(p.v/p.n).toFixed(1)+" max "+p.max.toFixed(1)).join("; "));
}

// hands off: put on the best line, going along it, then only throttle; then a slow human who steers at the wave 0.25 s late
for (const [name, make] of [["hands off", () => () => 0], ["late human", () => { const late=[]; return (c,g,race)=>{ const v=Math.max(10,Math.hypot(c.vx,c.vz)),vd=r.speed+Math.max(-4,Math.min(4,(2.2-g.gap)*0.9)),phi=Math.asin(Math.max(-0.95,Math.min(0.95,vd/v)));const crest=-Math.PI/2; const dir=crest-phi; const e=Math.atan2(Math.sin(dir-c.yaw),Math.cos(dir-c.yaw)); late.push(Math.abs(e)>0.05?Math.max(-1,Math.min(1,-e*2)):0); return late.length>13?late[late.length-14]:0; }; }]]) for (const start of [0,1.7,3.1]) {
  const race=new Race(world,{mode:"free"}); race.time=0; race.clock=10+start; const c=race.player.craft, at0=route.at(r0(world)[0]+20); let g=world.sea.rollerAt(at0.x,at0.z,race.clock);
  const toward=r.dz*Math.sin(at0.yaw)-r.dx*Math.cos(at0.yaw); let off=(2.6-g.gap)/toward; const p=route.at(r0(world)[0]+20,off); Object.assign(c,{x:p.x,z:p.z,yaw:p.yaw,vx:Math.sin(p.yaw)*18,vz:Math.cos(p.yaw)*18}); c.y=world.surface(c.x,c.z,race.clock); race.player.s=r0(world)[0]+20;
  const steer=make(); let line=[],lost=null,sum=0,n=0; for(let i=0;i<60*11;i++){ g=world.sea.rollerAt(c.x,c.z,race.clock); const l=world.sea.lift(g); sum+=l;n++; if(lost===null&&l<0.1&&!c.flying)lost=i/60; if(i%45===0)line.push(g.gap.toFixed(1)+"/"+Math.hypot(c.vx,c.vz).toFixed(0)); race.step({throttle:1,brake:0,steer:steer(c,g,race),hop:false,boost:false}); race.drain(); if(race.player.s>r0(world)[1]-15)break;}
  console.log(name,start,"off",off.toFixed(0),"lost at",lost?.toFixed(1),"mean lift",(sum/n).toFixed(2),line.join(" "));
}
function r0(w){return w.ends??=[w.route.nearest(140,76).s,w.route.nearest(-135,-15).s];}
