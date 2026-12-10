import {tileName} from '../supabase/functions/_shared/tiles.js';
const dots=['','5','19','159','1379','13579','134679','1235679','12346789','123456789'];
const pos=n=>[(n-1)%3,Math.floor((n-1)/3)];
const digits=['一','二','三','四','五','六','七','八','九'];
export function face(t){
 if(t>=27){
  const labels=['東','南','西','北','中','發',''];return '<span class="honor h'+t+'">'+(labels[t-27]||'<i></i>')+'</span>';
 }
 const n=t%9+1;
 if(t>=18)return '<span class="chars">'+digits[n-1]+'<b>萬</b></span>';
 if(t===9)return '<svg class="bird" viewBox="0 0 36 46" aria-hidden="true"><path fill="#1b654c" d="M4 35c9-3 8-7 12-14-3-3-1-8 3-10 6-2 9 2 8 7-1 6-6 13-14 14l-7 8 2-9z"/><path fill="#b84732" d="m26 12 6 2-5 2zm-9 13-11 9 4-8-5 1 11-9z"/><path fill="none" stroke="#1c604b" stroke-width="1.5" d="m18 30 2 5 5 2m-9-5-1 4 4 2"/><circle cx="23" cy="13" r="1.4" fill="#fff1d0"/><path d="M15 22q4 5 9-4" fill="none" stroke="#f2ddb4" stroke-width="1.8"/></svg>';
 const values=dots[n];
 return '<span class="pips '+(t<9?'dot':'bamboo')+' n'+n+'">'+[...values].map((v,i)=>{const [x,y]=pos(+v);return '<i class="ink'+((n===1||n===5&&i===2)?2:(n===3||n===7)&&i<3?1:0)+'" style="--x:'+x+';--y:'+y+'"></i>';}).join('')+'</span>';
}
export function tile(t,{button=false,selected=false,index=0,mini=false,drawn=false,disabled=false}={}){
 const classes='tile'+(mini?' mini':'')+(selected?' selected':'')+(drawn?' drawn':'');
 if(button)return '<button class="'+classes+'" data-tile="'+t+'" data-index="'+index+'" aria-label="'+tileName(t)+'" aria-pressed="'+selected+'" '+(disabled?'disabled':'')+' title="'+tileName(t)+'">'+face(t)+'</button>';
 return '<span class="'+classes+'" role="img" aria-label="'+tileName(t)+'" title="'+tileName(t)+'">'+face(t)+'</span>';
}
