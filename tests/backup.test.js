'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const PC=require('../calc.js');

const quote=(no,over={})=>({no,created:'2026-12-01T10:00:00.000Z',client:'Anna',site:'Oak 1',total:123.45,net:100.37,area:40,state:PC.snapshotState(PC.defaultState()),...over});

test('backup round trip keeps quotes and profile',()=>{
 const prof={biz:{name:'Łódź Malowanie',contact:'a@b.c'},logo:'',prices:{...PC.DEFAULT_P,wall:7},extras:[{id:'x',name:'Credit',price:-5,unit:'flat'}],dvat:23};
 const b=PC.buildBackup([quote('Q-1'),quote('Q-2')],prof,'2026-12-16T00:00:00.000Z');
 assert.equal(b.app,'paint-calc');assert.equal(b.quotes.length,2);
 const r=PC.parseBackup(JSON.stringify(b));
 assert.equal(r.ok,true);assert.equal(r.rejected,0);assert.equal(r.quotes.length,2);
 assert.equal(r.profile.biz.name,'Łódź Malowanie');assert.equal(r.profile.prices.wall,7);assert.equal(r.profile.extras[0].price,-5);assert.equal(r.profile.dvat,23);
 assert.deepEqual(r.quotes[0],b.quotes[0]);
});

test('parseBackup refuses things that are not a backup',()=>{
 for(const bad of['','   ','{','[]','null','{"app":"other","version":1,"quotes":[]}','{"app":"paint-calc","version":99,"quotes":[]}','{"app":"paint-calc","version":1}',123,undefined])
  assert.equal(PC.parseBackup(bad).ok,false,String(bad));
 assert.ok(PC.parseBackup('{').error.length>0);
});

test('bad quotes in a file are dropped and counted, good ones survive',()=>{
 const text=JSON.stringify({app:'paint-calc',version:1,quotes:[quote('Q-OK'),quote('bad number!'),quote('x'.repeat(41)),{no:'Q-NOSTATE'},null,5,quote('Q-BIGSTATE',{state:{a:'x'.repeat(100100)}})]});
 const r=PC.parseBackup(text);
 assert.equal(r.ok,true);assert.deepEqual(r.quotes.map(q=>q.no),['Q-OK']);assert.equal(r.rejected,6);assert.equal(r.profile,null);
});

test('quote fields are cleaned: numbers clamped, text trimmed and cut, date repaired',()=>{
 const q=PC.normalizeQuote(quote('Q-9',{total:'abc',net:-5,area:1e12,client:'  '+'c'.repeat(500),site:42,created:'not a date',user_id:'evil',extra:1}),'2026-01-01T00:00:00.000Z');
 assert.equal(q.total,0);assert.equal(q.net,0);assert.equal(q.area,1e5);assert.equal(q.client.length,200);assert.equal(q.site,'42');
 assert.equal(q.created,'2026-01-01T00:00:00.000Z');assert.equal(q.user_id,undefined);assert.equal(q.extra,undefined);
});

test('imported state cannot pollute prototypes and still opens safely',()=>{
 const text='{"app":"paint-calc","version":1,"quotes":[{"no":"Q-P","state":{"__proto__":{"polluted":1},"mode":"zzz","coats":9,"P":"x"}}]}';
 const r=PC.parseBackup(text);assert.equal(r.quotes.length,1);assert.equal({}.polluted,undefined);
 const {state}=PC.applySaved(PC.defaultState(),r.quotes[0].state,'Q-P');
 assert.equal({}.polluted,undefined);assert.doesNotThrow(()=>PC.calc(state));
});

test('mergeQuotes adds new numbers, never overwrites existing ones, sorts newest first',()=>{
 const a=[quote('Q-1',{created:'2026-12-01T10:00:00.000Z',total:10})];
 const inc=[quote('Q-1',{total:999}),quote('Q-2',{created:'2026-12-05T10:00:00.000Z'}),quote('Q-3',{created:'2026-11-01T10:00:00.000Z'})];
 const m=PC.mergeQuotes(a,inc);
 assert.equal(m.added,2);assert.equal(m.skipped,1);
 assert.deepEqual(m.list.map(q=>q.no),['Q-2','Q-1','Q-3']);assert.equal(m.list.find(q=>q.no==='Q-1').total,10);
 assert.equal(a.length,1); // input not mutated
});

test('mergeQuotes stops at the quote limit',()=>{
 const many=Array.from({length:PC.MAX_QUOTES},(_,i)=>quote('Q-'+i));
 const m=PC.mergeQuotes(many,[quote('Q-NEW')]);assert.equal(m.added,0);assert.equal(m.skipped,1);assert.equal(m.list.length,PC.MAX_QUOTES);
});

test('quoteStats covers all quotes and the current month',()=>{
 const list=[quote('A',{total:100.10,created:'2026-12-02T10:00:00'}),quote('B',{total:50.20,created:'2026-12-20T10:00:00'}),quote('C',{total:10,created:'2026-11-20T10:00:00'})];
 assert.deepEqual(PC.quoteStats(list,new Date(2026,11,16)),{count:3,total:160.3,month:150.3});
 assert.deepEqual(PC.quoteStats([],new Date()),{count:0,total:0,month:0});
});

test('normalizeProfile survives garbage and keeps default VAT unset as null',()=>{
 const p=PC.normalizeProfile({biz:5,logo:'javascript:x',prices:{wall:'-3',yield:'abc'},extras:'no',dvat:'xx'});
 assert.equal(p.logo,'');assert.equal(p.prices.wall,0);assert.equal(p.prices.yield,PC.DEFAULT_P.yield);assert.equal(p.dvat,null);assert.ok(Array.isArray(p.extras));
 assert.doesNotThrow(()=>PC.normalizeProfile(null));
});
