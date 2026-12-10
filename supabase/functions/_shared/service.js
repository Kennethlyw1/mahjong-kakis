import {newTable,join,seatFor,move,tick,visible,turnKey} from './game.js';
import {writeRoast,speakRoast} from './roast.js';
const actions=new Set(['create','sync','join','discard','claim','hu','leave','deal','rename','voice']);
function nickname(name){
 if(typeof name!=='string'||!name.trim()||[...name.trim()].length>18)throw Error('Choose a nickname of 1–18 characters.');
 return name.trim();
}
async function updateRoast(store,id,roast){
 for(let n=0;n<4;n++){
  const r=await store.get(id);if(!r||r.state.lastRoast?.seq!==roast.seq)return false;
  r.state.lastRoast={...roast};if(await store.save(id,r.revision,r.state))return true;
 }
 return false;
}
async function finishRoast(store,id,roast,key){
 await writeRoast(key,roast);
 roast.audio=key?'recording':'device';
 if(!await updateRoast(store,id,roast)||!key)return;
 try{
  const data=await speakRoast(key,roast);
  await store.saveAudio(id,roast.seq,data);roast.audio='ready';
 }catch{roast.audio='device';}
 await updateRoast(store,id,roast);
}
export async function handle(store,actor,body,{now=Date.now(),key=null,defer=null}={}){
 const {action,id}=body;
 if(!actions.has(action))return [400,{error:'Unknown move.'}];
 if(action==='create'){
  const roomId=crypto.randomUUID(),g=newTable(actor,nickname(body.name||'You'),now);
  await store.create(roomId,g);return [201,{id:roomId,revision:0,...visible(g,0)}];
 }
 if(typeof id!=='string'||!/^([a-f0-9]{8}-[a-f0-9-]{27})$/.test(id))return [400,{error:'Invalid table link.'}];
 for(let attempt=0;attempt<5;attempt++){
  const row=await store.get(id);if(!row)return [404,{error:'This table could not be found.'}];
  const g=row.state;let i=seatFor(g,actor);
  if(i<0&&!['sync','join'].includes(action))return [403,{error:'Join the table first.'}];
  if(i<0&&action==='sync')return [200,{id,revision:row.revision,...visible(g,-1)}];
  if(action==='voice'){
   if(!Number.isInteger(body.seq)||body.seq!==g.lastRoast?.seq)return [404,{error:'That roast has passed.'}];
   const data=await store.getAudio(id,body.seq);return data?[200,{data,mime:'audio/mpeg'}]:[404,{error:'Voice is still warming up.'}];
  }
  let changed=false;
  if(i>=0&&now-g.seats[i].seen>20000){g.seats[i].seen=now;changed=true;}
  if(action==='sync'||action==='join')changed=tick(g,now)||changed;
  let roast=null;
  try{
   if(action==='join'){
    join(g,actor,nickname(body.name),now);i=seatFor(g,actor);changed=true;
   }else if(action!=='sync'){
    const stale=body.turnKey?body.turnKey!==turnKey(g):body.revision!==row.revision;
    if(stale&&!['leave','rename'].includes(action))return [409,{error:'The table changed. Choose your move again.',id,revision:row.revision,...visible(g,i)}];
    if(action==='rename')body.name=nickname(body.name);
    move(g,i,action,body,now);changed=true;
    if(action==='discard'&&g.lastRoast)roast={...g.lastRoast};
   }
  }catch(e){return [400,{error:e.message}];}
  if(changed&&!await store.save(id,row.revision,g))continue;
  if(roast){
   const job=finishRoast(store,id,roast,key);
   if(defer)defer(job);else await job;
  }
  return [200,{id,revision:row.revision+(changed?1:0),...visible(g,seatFor(g,actor))}];
 }
 return [409,{error:'The table is busy. Try your move again.'}];
}
