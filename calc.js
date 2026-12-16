/* Pure quote logic for the painting calculator. No DOM, no storage, no dependencies:
   loaded by index.html as a classic script (global PaintCalc) and by Node for tests. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.PaintCalc=factory();
})(typeof self!=='undefined'?self:this,function(){
'use strict';

const CALC_VERSION=2; // 2 = per-line cent rounding, minimum applied after discount, prices and extras stored in the snapshot

// [key, label, unit, default]
const PRICES=[
 ['wall','Walls — labour per coat','€/m²',4],
 ['ceil','Ceiling — labour per coat','€/m²',5],
 ['colorAdd','Colour surcharge per coat','€/m²',0.8],
 ['primer','Priming incl. material','€/m²',1.5],
 ['repair','Minor repairs','€/m²',3],
 ['protect','Masking (flat fee)','€',40],
 ['move','Furniture (flat fee)','€',30],
 ['highPct','High room surcharge','% of labour',20],
 ['whiteL','White paint','€/l',5],
 ['colorL','Coloured paint','€/l',9],
 ['yield','Paint coverage, 1 coat','m²/l',10],
 ['primerYield','Primer coverage, 1 coat','m²/l',10],
 ['can','Tin size','l',10],
 ['rate','Painter output','m²/day',60],
 ['minOrder','Minimum job, excl. VAT','€',150]
];
const DEFAULT_P=Object.fromEntries(PRICES.map(p=>[p[0],p[3]]));
const UNITS={wall:'€/m² of walls',area:'€/m² painted',item:'€ each',flat:'€ flat'};
const MODES=['total','walls','room'];
const DEFAULT_EXTRAS=[{id:'wallpaper',name:'Wallpaper removal',price:3,unit:'wall'},{id:'woodwork',name:'Doors and frames, both sides',price:45,unit:'item'}];
const DEFAULT_VAT=20;

// Non-negative number ("4,5" and "4.5" both work). Anything unreadable or negative is 0.
const n=v=>{v=parseFloat(String(v).replace(',','.'));return isFinite(v)&&v>0?v:0};
// Signed number: only for values where a negative makes sense (extra option prices = corrections or discounts).
const nn=v=>{v=parseFloat(String(v).replace(',','.'));return isFinite(v)?v:0};
// Percentage 0..100, or null when the field is empty / not a number (empty is not the same as 0).
const pct=v=>{if(v===''||v==null)return null;const x=parseFloat(String(v).replace(',','.'));return isFinite(x)?Math.min(100,Math.max(0,x)):null};
// Euros → integer cents, stable against binary floating point (1.005 → 101).
const cents=v=>Math.round(v*100+(v<0?-1e-7:1e-7));
const eurosOf=c=>c/100+0; // +0 turns -0 into 0

function defaultState(){
 return{mode:'walls',wallsArea:48,walls:[{n:'Window wall',w:4.2,h:2.6,o:2.2},{n:'Opposite wall',w:4.2,h:2.6,o:0},{n:'Side wall',w:3.8,h:2.6,o:1.8},{n:'Side wall 2',w:3.8,h:2.6,o:0}],room:{l:4.2,w:3.8,h:2.6,o:4},ceil:16,ceilAuto:false,ceilWhite:true,color:'color',hex:'#7fa7b5',coats:2,x:{primer:true,repair:false,protect:true,high:false,move:false,paint:true},disc:0,vat:'',dvat:DEFAULT_VAT,qno:'',logo:'',ex:{},extras:structuredClone(DEFAULT_EXTRAS),biz:{name:'',contact:''},job:{client:'',site:'',notes:''},P:{...DEFAULT_P},frozen:null,src:'',srcSnap:''};
}

const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max)=>(typeof v==='string'||typeof v==='number'?String(v):'').slice(0,max);

function cleanPrices(p){
 const out={...DEFAULT_P};
 if(isObj(p))for(const k in DEFAULT_P){const x=parseFloat(String(p[k]).replace(',','.'));if(isFinite(x))out[k]=Math.max(0,x)}
 return out;
}
function cleanExtras(list){
 if(!Array.isArray(list))return null;
 const seen=new Set();
 return list.filter(isObj).map((x,i)=>{
  let id=String(x.id==null?'':x.id).replace(/[^\w-]/g,'').slice(0,40)||'x'+i;
  while(seen.has(id))id+='_';seen.add(id);
  return{id,name:str(x.name,80),price:nn(x.price),unit:UNITS[x.unit]?x.unit:'flat'};
 }).slice(0,60);
}

/* Builds a complete, safe state from anything (localStorage, a saved quote, partial objects).
   Missing or invalid fields fall back to defaults; it never throws. */
function normalizeState(st,base){
 const S=base||defaultState();
 if(!isObj(st))return S;
 if(MODES.includes(st.mode))S.mode=st.mode;
 for(const k of['wallsArea','ceil'])if(st[k]!==undefined)S[k]=isFinite(parseFloat(st[k]))?st[k]:'';
 if(Array.isArray(st.walls)){S.walls=st.walls.filter(isObj).slice(0,60).map((w,i)=>({n:str(w.n,60)||'Wall '+(i+1),w:isFinite(parseFloat(w.w))?w.w:'',h:isFinite(parseFloat(w.h))?w.h:'',o:isFinite(parseFloat(w.o))?w.o:0}));if(!S.walls.length)S.walls=[{n:'Wall 1',w:'',h:2.6,o:0}]}
 if(isObj(st.room))for(const k of['l','w','h','o'])if(st.room[k]!==undefined)S.room[k]=isFinite(parseFloat(st.room[k]))?st.room[k]:'';
 if(typeof st.ceilWhite==='boolean')S.ceilWhite=st.ceilWhite;
 if(typeof st.ceilAuto==='boolean')S.ceilAuto=st.ceilAuto;
 if(st.color==='white'||st.color==='color')S.color=st.color;
 if(typeof st.hex==='string'&&/^#[0-9a-f]{6}$/i.test(st.hex))S.hex=st.hex;
 if([1,2,3].includes(Math.round(+st.coats)))S.coats=Math.round(+st.coats);
 if(isObj(st.x))for(const k in S.x)if(typeof st.x[k]==='boolean')S.x[k]=st.x[k];
 if(isObj(st.ex)){S.ex={};for(const id of Object.keys(st.ex).slice(0,60)){const e=st.ex[id];if(isObj(e))S.ex[id]={on:e.on===true,qty:Math.max(1,Math.floor(n(e.qty))||1)}}}
 if(st.disc!==undefined)S.disc=pct(st.disc)??0;
 if(st.vat!==undefined)S.vat=pct(st.vat)??'';
 if(st.dvat!==undefined)S.dvat=pct(st.dvat); // null = not set, falls back to DEFAULT_VAT
 if(isObj(st.biz)){S.biz.name=str(st.biz.name,120);S.biz.contact=str(st.biz.contact,200)}
 if(isObj(st.job)){S.job.client=str(st.job.client,200);S.job.site=str(st.job.site,300);S.job.notes=str(st.job.notes,2000)}
 if(typeof st.logo==='string'&&st.logo.startsWith('data:image/'))S.logo=st.logo;
 if(typeof st.qno==='string')S.qno=st.qno.slice(0,40);
 if(typeof st.src==='string')S.src=st.src.slice(0,40);
 if(typeof st.srcSnap==='string')S.srcSnap=st.srcSnap;
 if(st.P!==undefined)S.P=cleanPrices(st.P);
 const ex=cleanExtras(st.extras);if(ex)S.extras=ex;
 if(isObj(st.frozen)){const fx=cleanExtras(st.frozen.extras);S.frozen=fx?{P:cleanPrices(st.frozen.P),extras:fx,no:str(st.frozen.no,40)}:null}else if(st.frozen===null)S.frozen=null;
 return S;
}

// Prices and extras actually used for the sums: the frozen set of an opened old quote, else the live profile.
const effective=S=>S.frozen?{P:S.frozen.P,extras:S.frozen.extras}:{P:S.P,extras:S.extras};
// VAT rate for the quote: its own value, else the default from the profile, else 20.
const vatRate=S=>pct(S.vat)??pct(S.dvat)??DEFAULT_VAT;

function wallsArea(S){
 if(S.mode==='total')return n(S.wallsArea);
 if(S.mode==='room'){const r=S.room;return Math.max(0,2*(n(r.l)+n(r.w))*n(r.h)-n(r.o))}
 return S.walls.reduce((a,w)=>a+Math.max(0,n(w.w)*n(w.h)-n(w.o)),0);
}
function extraAmount(x,q,r){
 const p=nn(x.price);
 return x.unit==='wall'?r.W*p:x.unit==='area'?r.A*p:x.unit==='item'?Math.max(1,Math.floor(n((q||{}).qty))||1)*p:p;
}

/* Returns the quote. Every line is rounded to cents and net = sum of the lines,
   VAT is rounded to cents, gross = net + VAT — so the screen and the PDF always add up.
   Line = [label, euros, kind]; kind 1 = addition, 2 = negative (discount / correction). */
function calc(S){
 const{P:rawP,extras}=effective(S),P=Object.fromEntries(Object.keys(DEFAULT_P).map(k=>[k,n(rawP&&rawP[k]!==undefined?rawP[k]:DEFAULT_P[k])]));
 const c=S.coats,W=wallsArea(S),C=n(S.ceil),A=W+C,col=S.color==='color';
 const colA=col?(W+(S.ceilWhite?0:C)):0;
 const L=[];
 const add=(name,v,kind)=>{const k=cents(v);L.push([name,eurosOf(k),kind===undefined&&k<0?2:kind])};
 add('Painting walls',W*c*P.wall);
 if(C)add('Painting ceiling',C*c*P.ceil);
 const labor=W*c*P.wall+C*c*P.ceil;
 if(colA)add('Colour surcharge',colA*c*P.colorAdd,1);
 if(S.x.high)add('High room',labor*P.highPct/100,1);
 if(S.x.primer)add('Priming',A*P.primer,1);
 if(S.x.repair)add('Minor repairs',A*P.repair,1);
 if(S.x.protect&&A)add('Masking',P.protect,1);
 if(S.x.move&&A)add('Furniture',P.move,1);
 if(A)for(const x of extras){const q=(S.ex||{})[x.id];if(q&&q.on){const qty=Math.max(1,Math.floor(n(q.qty))||1);const amt=extraAmount(x,q,{W,A});add((x.name||'Extra option')+(x.unit==='item'?' × '+qty:''),amt,amt<0?2:1)}}
 const yl=Math.max(P.yield,0.1),pyl=Math.max(P.primerYield,0.1),can=Math.max(P.can,0.1);
 const lc=colA*c/yl*1.1,lw=(A-colA)*c/yl*1.1;
 const cansC=Math.max(0,Math.ceil(lc/can-1e-9)),cansW=Math.max(0,Math.ceil(lw/can-1e-9));
 // Primer: one coat, 10% waste. Its cost is already inside the "Priming incl. material" price,
 // so it adds to the litres shown but never to the paint (tins) line.
 const litresPrimer=S.x.primer&&A?A/pyl*1.1:0;
 if(S.x.paint&&A)add('Paint',(cansW*P.whiteL+cansC*P.colorL)*can,1);
 let sub=L.reduce((a,l)=>a+cents(l[1]),0);
 const d=Math.min(cents(sub/100*pct(S.disc)/100)||0,Math.max(sub,0));
 if(d)L.push(['Discount '+(pct(S.disc)||0)+'%',eurosOf(-d),2]);
 let net=sub-d;
 // Minimum job applies to the net amount after the discount, so the net total never drops below it.
 const floor=cents(P.minOrder);
 if(A&&net<floor){L.push(['Top-up to minimum job',eurosOf(floor-net),1]);net=floor}
 net=Math.max(net,0);
 const vat=vatRate(S),vatC=cents(net/100*vat/100),gross=net+vatC;
 return{W,C,A,L,net:eurosOf(net),vatAmt:eurosOf(vatC),gross:eurosOf(gross),vat,
  litres:lc+lw+litresPrimer,litresPaint:lc+lw,litresPrimer,cansC,cansW,days:A*c/Math.max(P.rate,1)};
}

// What is stored with a saved quote. Includes the prices and extras it was priced with, so reopening gives the same total.
function snapshotState(S){
 const k=['mode','wallsArea','walls','room','ceil','ceilAuto','ceilWhite','color','hex','coats','x','ex','disc','vat','job'];
 const o=Object.fromEntries(k.map(x=>[x,S[x]]));
 const e=effective(S);
 o.P=e.P;o.extras=e.extras;o.v=CALC_VERSION;o.vat=vatRate(S); // the VAT actually used, not 'default'
 return JSON.parse(JSON.stringify(o));
}

/* Applies a saved quote to a state. With stored prices (v>=2) they are frozen on the state so the total matches;
   old quotes without them use the live prices and are marked approximate. Returns the new state. */
function applySaved(S,saved,no){
 const keep={P:S.P,extras:S.extras,dvat:S.dvat,biz:{...S.biz},logo:S.logo};
 const fresh=normalizeState(saved,Object.assign(defaultState(),keep,{vat:''}));
 fresh.frozen=null;fresh.ceilAuto=false;
 const hasPrices=isObj(saved)&&isObj(saved.P)&&Array.isArray(saved.extras);
 if(hasPrices)fresh.frozen={P:cleanPrices(saved.P),extras:cleanExtras(saved.extras)||[],no:str(no,40)};
 fresh.P=keep.P;fresh.extras=keep.extras;
 fresh.qno=str(no,40);
 return{state:fresh,approximate:!hasPrices};
}

/* ---------- local history: backup file (export / import) ---------- */
const BACKUP_APP='paint-calc',BACKUP_VERSION=1,MAX_QUOTES=5000,MAX_STATE_CHARS=100000,MAX_BACKUP_CHARS=20000000;
const NO_RE=/^[A-Za-z0-9_-]{1,40}$/;
const num=(v,max)=>{v=parseFloat(v);return isFinite(v)?Math.min(max,Math.max(0,v)):0};

// One saved quote, rebuilt field by field from untrusted input. Returns null when it cannot be a quote.
function normalizeQuote(q,nowIso){
 if(!isObj(q)||typeof q.no!=='string'||!NO_RE.test(q.no)||!isObj(q.state))return null;
 let size;try{size=JSON.stringify(q.state).length}catch(e){return null}
 if(size>MAX_STATE_CHARS)return null;
 const t=Date.parse(q.created);
 return{no:q.no,created:isFinite(t)?new Date(t).toISOString():(nowIso||new Date().toISOString()),client:str(q.client,2000).trim().slice(0,200),site:str(q.site,2000).trim().slice(0,300),
  total:num(q.total,1e7),net:num(q.net,1e7),area:num(q.area,1e5),state:JSON.parse(JSON.stringify(q.state))};
}
// The business profile part of a backup (or of an account): never throws, always complete.
function normalizeProfile(p){
 const s=normalizeState({biz:isObj(p)?p.biz:undefined,logo:isObj(p)?p.logo:undefined,P:isObj(p)?(p.prices||p.P):undefined,extras:isObj(p)?p.extras:undefined,dvat:isObj(p)&&p.dvat!==undefined?p.dvat:undefined},defaultState());
 return{biz:s.biz,logo:s.logo,prices:s.P,extras:s.extras,dvat:s.dvat};
}
function buildBackup(quotes,profile,nowIso){
 return{app:BACKUP_APP,version:BACKUP_VERSION,exported:nowIso||new Date().toISOString(),profile:normalizeProfile(profile),quotes:(quotes||[]).map(q=>normalizeQuote(q,nowIso)).filter(Boolean)};
}
// Reads backup text. {ok:false,error} for anything that is not a paint-calc backup; otherwise clean quotes + profile.
function parseBackup(text){
 if(typeof text!=='string'||!text.trim())return{ok:false,error:'The file is empty.'};
 if(text.length>MAX_BACKUP_CHARS)return{ok:false,error:'The file is too large.'};
 let d;try{d=JSON.parse(text)}catch(e){return{ok:false,error:'This is not a valid backup file (not JSON).'}}
 if(!isObj(d)||d.app!==BACKUP_APP)return{ok:false,error:'This file is not a Painting calculator backup.'};
 if(!(d.version>=1&&d.version<=BACKUP_VERSION))return{ok:false,error:'This backup was made by a newer version of the app.'};
 if(!Array.isArray(d.quotes))return{ok:false,error:'The backup has no quote list.'};
 const now=new Date().toISOString(),quotes=[];let rejected=0;
 for(const q of d.quotes.slice(0,MAX_QUOTES)){const c=normalizeQuote(q,now);if(c)quotes.push(c);else rejected++}
 rejected+=Math.max(0,d.quotes.length-MAX_QUOTES);
 return{ok:true,quotes,rejected,profile:isObj(d.profile)?normalizeProfile(d.profile):null};
}
// Adds imported quotes to the existing ones. A quote number that already exists is kept as it is (never overwritten by a file).
function mergeQuotes(existing,incoming){
 const have=new Set(existing.map(q=>q.no)),list=existing.slice();let added=0,skipped=0;
 for(const q of incoming){if(have.has(q.no)){skipped++;continue}if(list.length>=MAX_QUOTES){skipped++;continue}have.add(q.no);list.push(q);added++}
 list.sort((a,b)=>b.created<a.created?-1:b.created>a.created?1:b.no<a.no?-1:1);
 return{list,added,skipped};
}
// Totals for the history header, over every quote in the list. month = 'YYYY-MM' of the local month, or a Date.
function quoteStats(list,now){
 const d=now||new Date();let total=0,month=0;
 for(const q of list){const v=n(q.total);total+=v;const c=new Date(q.created);if(c.getFullYear()===d.getFullYear()&&c.getMonth()===d.getMonth())month+=v}
 return{count:list.length,total:Math.round(total*100)/100,month:Math.round(month*100)/100};
}

return{BACKUP_VERSION,MAX_QUOTES,normalizeQuote,normalizeProfile,buildBackup,parseBackup,mergeQuotes,quoteStats,CALC_VERSION,PRICES,DEFAULT_P,UNITS,DEFAULT_VAT,DEFAULT_EXTRAS,n,nn,pct,cents,defaultState,normalizeState,effective,vatRate,wallsArea,extraAmount,calc,snapshotState,applySaved};
});
