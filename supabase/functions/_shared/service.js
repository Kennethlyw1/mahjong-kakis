import {newTable,join,seatFor,move,tick,visible} from './game.js';
import {tileName} from './tiles.js';
const actions=new Set(['create','sync','join','discard','claim','hu','leave','deal','rename']);
function nickname(name){
 if(typeof name!=='string'||!name.trim()||[...name.trim()].length>18)throw Error('Choose a nickname of 1–18 characters.');
 return name.trim();
}
async function makeRoast(key,roast){
 if(!key)return;
 try{
  const response=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',signal:AbortSignal.timeout(4500),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({
   model:'gpt-4o-mini',max_tokens:64,temperature:1,
   messages:[{role:'system',content:'You are Auntie May at a friendly Singapore mahjong table. Return one playful Singlish roast under 22 words about the discarded tile. No personal insults or stereotypes. No private hand information. No quotes, stage directions or emoji.'},{role:'user',content:'Discard: '+tileName(roast.tile)+'. Mood: '+({pair:'dramatic breakup',honor:'wind or dragon pun',connected:'neighbourhood gossip',loose:'lonely tile'}[roast.kind])+'.'}]
  })});
  if(!response.ok)return;
  const text=(await response.json()).choices?.[0]?.message?.content?.trim();
  if(text){roast.text=text.slice(0,220);roast.source='ai';}
 }catch{/* The playable hand keeps its local house line if the provider is unavailable. */}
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
  let changed=false;
  if(i>=0&&now-g.seats[i].seen>20000){g.seats[i].seen=now;changed=true;}
  if(action==='sync'||action==='join')changed=tick(g,now)||changed;
  let roast=null;
  try{
   if(action==='join'){
    join(g,actor,nickname(body.name),now);i=seatFor(g,actor);changed=true;
   }else if(action!=='sync'){
    if(body.revision!==row.revision)return [409,{error:'The table changed. Choose your move again.',id,revision:row.revision,...visible(g,i)}];
    if(action==='rename')body.name=nickname(body.name);
    move(g,i,action,body,now);changed=true;
    if(action==='discard'&&g.lastRoast)roast={...g.lastRoast};
   }
  }catch(e){return [400,{error:e.message}];}
  if(changed&&!await store.save(id,row.revision,g))continue;
  if(roast&&key){
   const update=async()=>{
    await makeRoast(key,roast);
    if(roast.source!=='ai')return;
    // An older completion must never overwrite a newer discard.
    for(let n=0;n<3;n++){const r=await store.get(id);if(!r||r.state.lastRoast?.seq!==roast.seq)return;r.state.lastRoast=roast;if(await store.save(id,r.revision,r.state))return;}
   };
   if(defer)defer(update());else await update();
  }
  return [200,{id,revision:row.revision+(changed?1:0),...visible(g,seatFor(g,actor))}];
 }
 return [409,{error:'The table is busy. Try your move again.'}];
}
