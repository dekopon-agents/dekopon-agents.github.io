// Friends with catch-up on the long wave: half ride it, half ride beside it, starting up to 60 m behind. Nobody beside it may pass anybody on it.
import { readFileSync } from "node:fs";
const G=import.meta.dirname+"/../..";
const { World } = await import(G+"/sim/world.js"), { Race } = await import(G+"/sim/race.js"), { Driver } = await import(G+"/sim/ai.js");
const course=JSON.parse(readFileSync(process.argv[2])), world=new World(course), from=world.route.nearest(140,76).s, to=world.route.nearest(-135,-15).s;
const PILOT={name:"t",drift:0,wide:0,boost:9,hops:0,tricks:[],swift:1};
for (const [name,wide] of [["behind the crest",-27],["in front, on the flat",30]]) for (const level of [0,5]) for (const spread of [2,6,14]) for (const seed of [1,2,3]) {
  const race=new Race(world,{riders:Array.from({length:8},(_,seat)=>({seat,name:"R"+seat,mine:seat===0})),tick:1000+seed*777,lastLap:null,catchUp:true});
  race.start=race.tick-600;
  const put=[];
  race.racers.forEach((q,i)=>{ q.guest=false; const on=i<4; q.on=on; q.driver=new Driver({...PILOT,wide:on?0:wide},seed*9+i); const s=from+60-i*spread; put.push([q,s]); });
  const ends={}; let lift={},n=0,passed=new Set();
  for (const [q,s] of put) { const c=q.craft, at0=world.route.at(s,0), off=world.sea.ridden(at0,race.clock,0,q.on?0:wide*0.3)??0, at=world.route.at(s,off); Object.assign(c,{x:at.x,z:at.z,yaw:at.yaw,vx:Math.sin(at.yaw)*19,vz:Math.cos(at.yaw)*19,level:q.on?0:level}); c.y=world.surface(c.x,c.z,race.clock); q.s=s; q.travelled=s; q.next=0; q.lap=0; }
  for (let i=0;i<60*14;i++){ race.step({throttle:1,brake:0,steer:0,hop:false,boost:false}); race.drain(); n++; for(const q of race.racers){const g=world.sea.rollerAt(q.craft.x,q.craft.z,race.clock);lift[q.seat]=(lift[q.seat]??0)+world.sea.lift(g);} for(const a of race.racers)if(!a.on)for(const b of race.racers)if(b.on&&b.travelled<a.travelled&&a.travelled<to)passed.add(a.seat+">"+b.seat+"@"+a.travelled.toFixed(0)); if(Math.max(...race.racers.map(q=>q.travelled))>to)break; }
  console.log(name,"level",level,"spread",spread,"seed",seed,"|",race.racers.map(q=>(q.on?"on":"off")+" "+q.travelled.toFixed(0)+"("+(lift[q.seat]/n).toFixed(2)+")").join(" "),"passes",new Set([...passed].map(p=>p.split("@")[0])).size);
}
