'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const PC=require('../calc.js');

// A plain job: no extras, no paint, no minimum, 1 coat, white, VAT 20.
function base(over={}){
 const S=PC.defaultState();
 Object.assign(S,{x:{primer:false,repair:false,protect:false,high:false,move:false,paint:false},coats:1,color:'white',ceil:0,disc:0,vat:20,ex:{}},over);
 S.P={...S.P,minOrder:0};
 return S;
}
const line=(r,name)=>r.L.find(l=>l[0]===name);

test('room dimensions: 4 walls minus openings, ceiling, VAT',()=>{
 const S=base({mode:'room',room:{l:4,w:5,h:2.5,o:5},ceil:20});
 const r=PC.calc(S);
 assert.equal(r.W,40);assert.equal(r.A,60);
 assert.equal(line(r,'Painting walls')[1],160);
 assert.equal(line(r,'Painting ceiling')[1],100);
 assert.equal(r.net,260);assert.equal(r.vatAmt,52);assert.equal(r.gross,312);
});

test('walls mode: each wall minus its openings, never below zero',()=>{
 const S=base({mode:'walls',walls:[{n:'a',w:4,h:2.5,o:2},{n:'b',w:1,h:1,o:5},{n:'c',w:'x',h:3,o:0}]});
 assert.equal(PC.wallsArea(S),8);
});

test('total mode and comma decimals',()=>{
 assert.equal(PC.wallsArea(base({mode:'total',wallsArea:'12,5'})),12.5);
 assert.equal(PC.wallsArea(base({mode:'total',wallsArea:'-4'})),0);
});

test('coats multiply labour',()=>{
 const r=PC.calc(base({mode:'total',wallsArea:10,coats:3}));
 assert.equal(line(r,'Painting walls')[1],120);
});

test('minimum job tops up after discount, so net never drops below it',()=>{
 const S=base({mode:'total',wallsArea:10,disc:50});S.P.minOrder=100; // 40 -> -20 discount = 20 -> top up to 100
 const r=PC.calc(S);
 assert.equal(line(r,'Discount 50%')[1],-20);
 assert.equal(line(r,'Top-up to minimum job')[1],80);
 assert.equal(r.net,100);assert.equal(r.gross,120);
 assert.equal(r.L.reduce((a,l)=>a+l[1],0),100);
});

test('minimum is not applied to an empty quote',()=>{
 const S=base({mode:'total',wallsArea:0});S.P.minOrder=150;
 assert.equal(PC.calc(S).net,0);
});

test('discount is limited to 0..100 percent',()=>{
 const S=base({mode:'total',wallsArea:10,disc:250});
 const r=PC.calc(S);assert.equal(r.net,0);
 assert.equal(PC.calc(base({mode:'total',wallsArea:10,disc:-30})).net,40);
});

test('VAT 0 is 0, empty VAT falls back to the default, limits 0..100',()=>{
 const z=PC.calc(base({mode:'total',wallsArea:10,vat:0}));
 assert.equal(z.vat,0);assert.equal(z.gross,z.net);
 const S=base({mode:'total',wallsArea:10,vat:'',dvat:23});
 assert.equal(PC.calc(S).vat,23);
 S.dvat=null;assert.equal(PC.calc(S).vat,20);
 S.dvat=0;assert.equal(PC.calc(S).vat,0); // an explicit default of 0 is kept
 assert.equal(PC.calc(base({mode:'total',wallsArea:10,vat:500})).vat,100);
 assert.equal(PC.calc(base({mode:'total',wallsArea:10,vat:-5})).vat,0);
});

test('primer adds to the litres but not to the paint (tins) line',()=>{
 const off=PC.calc(base({mode:'total',wallsArea:100,x:{primer:false,repair:false,protect:false,high:false,move:false,paint:true}}));
 const on=PC.calc(base({mode:'total',wallsArea:100,x:{primer:true,repair:false,protect:false,high:false,move:false,paint:true}}));
 assert.equal(off.litresPrimer,0);
 assert.ok(Math.abs(on.litresPrimer-11)<1e-9); // 100 m² / 10 m²/l * 1.1
 assert.ok(Math.abs(on.litres-off.litres-11)<1e-9);
 assert.equal(line(on,'Paint')[1],line(off,'Paint')[1]);
 assert.equal(line(on,'Priming')[1],150);
});

test('primer coverage is a separate price',()=>{
 const S=base({mode:'total',wallsArea:100,x:{primer:true,repair:false,protect:false,high:false,move:false,paint:false}});
 S.P.primerYield=5;
 assert.ok(Math.abs(PC.calc(S).litresPrimer-22)<1e-9);
});

test('negative extra price is a correction, other fields still reject negatives',()=>{
 const S=base({mode:'total',wallsArea:10});
 S.extras=[{id:'d',name:'Loyalty credit',price:-15,unit:'flat'},{id:'w',name:'Rate',price:-1,unit:'wall'}];
 S.ex={d:{on:true,qty:1}};
 const r=PC.calc(S);
 assert.deepEqual(line(r,'Loyalty credit'),['Loyalty credit',-15,2]);
 assert.equal(r.net,25);
 S.ex.w={on:true,qty:1};
 assert.equal(PC.calc(S).net,15); // 40 -15 -10
 S.wallsArea=-10;assert.equal(PC.wallsArea(S),0);
 assert.equal(PC.nn('-3,5'),-3.5);assert.equal(PC.n('-3,5'),0);
});

test('a big negative correction cannot push the net below zero',()=>{
 const S=base({mode:'total',wallsArea:1});S.extras=[{id:'d',name:'Credit',price:-500,unit:'flat'}];S.ex={d:{on:true}};
 const r=PC.calc(S);assert.ok(r.net>=0);assert.ok(r.gross>=0);
});

test('per-item extras use quantity (at least 1, whole number)',()=>{
 const S=base({mode:'total',wallsArea:10});S.extras=[{id:'i',name:'Door',price:45,unit:'item'}];
 S.ex={i:{on:true,qty:'3'}};assert.equal(line(PC.calc(S),'Door × 3')[1],135);
 S.ex.i.qty='0';assert.equal(line(PC.calc(S),'Door × 1')[1],45);
});

test('rounding: lines are whole cents and the net is exactly their sum',()=>{
 const S=base({mode:'total',wallsArea:3.333,coats:3});
 S.P.wall=1.115;S.P.minOrder=0;S.x.repair=true;S.P.repair=0.333;
 const r=PC.calc(S);
 for(const l of r.L)assert.ok(Math.abs(l[1]*100-Math.round(l[1]*100))<1e-6,'cent precision '+l[1]);
 const sumC=r.L.reduce((a,l)=>a+Math.round(l[1]*100),0);
 assert.equal(Math.round(r.net*100),sumC);
 assert.equal(Math.round(r.gross*100),Math.round(r.net*100)+Math.round(r.vatAmt*100));
});

test('rounding: half-cent cases round up consistently',()=>{
 assert.equal(PC.cents(1.005),101);assert.equal(PC.cents(2.675),268);assert.equal(PC.cents(-1.005),-101);
});

test('VAT is rounded to cents once',()=>{
 const S=base({mode:'total',wallsArea:10.01,vat:19}); // 40.04 * 19% = 7.6076
 const r=PC.calc(S);assert.equal(r.net,40.04);assert.equal(r.vatAmt,7.61);assert.equal(r.gross,47.65);
});

test('paint tins: coloured vs white, rounded up',()=>{
 const S=base({mode:'total',wallsArea:100,color:'color',x:{primer:false,repair:false,protect:false,high:false,move:false,paint:true}});
 const r=PC.calc(S);
 assert.equal(r.cansC,2);assert.equal(r.cansW,0);
 assert.equal(line(r,'Paint')[1],2*10*9);
});

test('frozen prices from an old quote keep its total, live prices are untouched',()=>{
 const S=base({mode:'total',wallsArea:10,coats:2});
 const total=PC.calc(S).gross;
 const snap=PC.snapshotState(S);
 // the painter raises prices afterwards
 const live=PC.defaultState();live.P.wall=10;live.extras=[];live.dvat=0;
 const {state,approximate}=PC.applySaved(live,snap,'Q-1');
 assert.equal(approximate,false);
 assert.equal(PC.calc(state).gross,total);
 assert.equal(state.P.wall,10);          // live profile not overwritten
 assert.equal(state.frozen.P.wall,4);
 assert.equal(PC.snapshotState(state).P.wall,4); // re-saving keeps the frozen prices
 state.frozen=null;                       // "use current prices"
 assert.notEqual(PC.calc(state).gross,total);
});

test('frozen extras definitions are used even if the painter deleted them',()=>{
 const S=base({mode:'total',wallsArea:10});S.extras=[{id:'a',name:'Special',price:20,unit:'flat'}];S.ex={a:{on:true}};
 const total=PC.calc(S).gross;
 const live=PC.defaultState();live.extras=[];
 const {state}=PC.applySaved(live,PC.snapshotState(S),'Q-2');
 assert.equal(PC.calc(state).gross,total);
});

test('default VAT of the profile does not change a saved quote',()=>{
 const S=base({mode:'total',wallsArea:10,vat:'',dvat:20});
 const total=PC.calc(S).gross;
 const live=PC.defaultState();live.dvat=5;
 assert.equal(PC.calc(PC.applySaved(live,PC.snapshotState(S),'Q-3').state).gross,total);
});

test('old quote without prices: falls back to current prices and says so',()=>{
 const old={mode:'total',wallsArea:10,coats:1,color:'white',x:{},ex:{},disc:0,vat:20,job:{client:'A'}};
 const live=PC.defaultState();live.P.wall=7;
 const {state,approximate}=PC.applySaved(live,old,'Q-old');
 assert.equal(approximate,true);assert.equal(state.frozen,null);
 assert.equal(PC.calc(state).L[0][1],70);
});

test('normalizeState survives garbage',()=>{
 const bad={mode:'zzz',walls:[null,5,{w:'abc',h:{},o:'-'}],room:'x',coats:99,x:{primer:'yes'},ex:{a:5,b:{on:'1',qty:-3}},disc:'lots',vat:'',P:{wall:'-4',yield:'abc',nope:1},extras:[{id:'../x',price:'abc',unit:'bogus'},null],job:{client:42,site:null},hex:'javascript:',frozen:{P:3}};
 const S=PC.normalizeState(bad);
 assert.equal(S.mode,'walls');assert.equal(S.coats,2);
 assert.equal(S.walls.length,1);assert.equal(S.walls[0].w,'');
 assert.equal(S.P.wall,0);assert.equal(S.P.yield,PC.DEFAULT_P.yield);assert.equal(S.P.nope,undefined);
 assert.equal(S.extras[0].id,'x');assert.equal(S.extras[0].unit,'flat');assert.equal(S.extras[0].price,0);
 assert.equal(S.ex.b.on,false);assert.equal(S.ex.b.qty,1);
 assert.equal(S.job.client,'42');assert.equal(S.hex,'#7fa7b5');
 assert.doesNotThrow(()=>PC.calc(S));
 assert.ok(isFinite(PC.calc(S).gross));
 assert.doesNotThrow(()=>PC.normalizeState(null));assert.doesNotThrow(()=>PC.normalizeState('str'));
});

test('empty state yields zero everywhere',()=>{
 const S=PC.defaultState();S.mode='total';S.wallsArea='';S.ceil='';
 const r=PC.calc(S);assert.equal(r.gross,0);assert.equal(r.A,0);
});
