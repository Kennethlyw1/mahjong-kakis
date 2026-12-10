import { createClient } from 'npm:@supabase/supabase-js@2.95.0';
import { handle } from '../_shared/service.js';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Cache-Control':'no-store'};
const reply=(data:unknown,status:number)=>Response.json(data,{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Use POST'},405);
 const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'');
 if(!token)return reply({error:'Sign in anonymously to play.'},401);
 const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const {data:{user},error}=await admin.auth.getUser(token);
 if(error||!user)return reply({error:'Session expired. Reload to join again.'},401);
 const table=()=>admin.from('mahjong_tables');
 const store={
  saveAudio:async(id:string,seq:number,audio:string)=>{const {error}=await admin.rpc('mahjong_save_voice',{room:id,turn_seq:seq,clip:audio});if(error)throw error;},
  getAudio:async(id:string,seq:number)=>{const {data,error}=await admin.from('mahjong_voice').select('audio').eq('room_id',id).eq('seq',seq).maybeSingle();if(error)throw error;return data?.audio;},
  create:async(id:string,state:unknown)=>{const {error}=await table().insert({id,state});if(error)throw error;},
  get:async(id:string)=>{const {data,error}=await table().select('state,revision').eq('id',id).maybeSingle();if(error)throw error;return data;},
  save:async(id:string,rev:number,state:unknown)=>{const {data,error}=await table().update({state,revision:rev+1}).eq('id',id).eq('revision',rev).select('id');if(error)throw error;return data.length===1;}
 };
 try{
  const [status,data]=await handle(store,user.id,await req.json(),{key:Deno.env.get('OPENAI_API_KEY'),defer:(p:Promise<unknown>)=>EdgeRuntime.waitUntil(p)});
  return reply(data,Number(status));
 }catch{return reply({error:'Table is temporarily unavailable.'},503);}
});
