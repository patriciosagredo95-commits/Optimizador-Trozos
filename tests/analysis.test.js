import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEscuadria,detectPrograms,buildLot,theoreticalForDay,periodStats,hourlyCurves,regresion} from '../dist/analysis.js';
import {planRun} from '../dist/run-planner.js';
import {horizontal,accumulated,divergent} from '../dist/analysis-charts.js';
import {detalleExcel} from '../dist/analysis-export.js';
import {readFileSync} from 'node:fs';
test('esperado por escuadría conserva el rendimiento y el consumo PRD',()=>{
 const day={produccion:55,consumo:100,trozosPLC:250,productos:[{esc:'54X75X4000',m3:55}],diametros:[{d:32,trozos:100,m3:100}]};
 const r=theoreticalForDay(day,planRun);
 assert.ok(r.porEscuadria.some(p=>p.esc==='54×75'));
 assert.ok(r.porEscuadria.some(p=>p.esc==='22×75'));
 assert.ok(Math.abs(r.porEscuadria.reduce((s,p)=>s+p.frac,0)/r.yieldTeo-1)<.005);
 const live=liveToday(day,r);
 assert.ok(Math.abs(live.porEscuadria.reduce((s,p)=>s+p.m3Teo,0)-live.m3Teo)<live.m3Teo*.005);
});
test('textos y gráficos de operaciones',()=>{
 const view=readFileSync(new URL('../dist/analysis-view.js',import.meta.url),'utf8');
 assert.doesNotMatch(view,/teóric[oa]/i);
 assert.doesNotMatch(view,/Trozos por hora \(contador PLC\)|Trozos por diámetro \(cm\)|Al ritmo actual/);
 assert.match(view,/Producción real \(Actualmente\)/);
 assert.match(view,/Proyección al cierre/);
 const chart=accumulated([],DEFAULT_TURNO,at('08:00'),{});
 assert.match(chart,/viewBox="0 0 1300 300"/);assert.match(chart,/09:00/);
 assert.match(divergent([]),/real − esperado/);
 const bars=horizontal([{esc:'54×75',m3:2,paq:1,piezas:10}],[{esc:'54×75',m3Teo:3},{esc:'22×75',m3Teo:1}]);
 assert.match(bars,/<b>2<\/b> de 3 m³<\/small><small class="esc-dif"><b class="delta falta">▼ faltan 1 m³/);assert.match(bars,/<b>0<\/b> de 1 m³/);
 const cerca=horizontal([{esc:'22×75',m3:3.26,paq:1,piezas:494}],[{esc:'22×75',m3Teo:2.7}]);assert.match(cerca,/<b>3<\/b> de 3 m³<\/small><small class="esc-dif"><b class="delta">≈ lo esperado/);
 assert.match(bars,/expected-mark/);
});
const p=(esc,m3=10)=>({esc,m3});
test('parseEscuadria: separadores, decimales y entradas inválidas',()=>{assert.deepEqual(parseEscuadria('54,5x75.2X4000'),{espesor:54.5,ancho:75.2,largo:4000});assert.equal(parseEscuadria('basura'),null);assert.equal(parseEscuadria('0X75X4000'),null);});
test('programas PRD y subproductos',()=>{
 const detect=rows=>detectPrograms(rows.map(([esc,m3])=>p(esc+'X4000',m3)));
 assert.equal(detect([['54X75',10],['22X75',4],['22X60',2]]).label,'54×75');
 const a=detect([['37X132',20],['22X132',8],['37X75',10]]).programs[0];assert.equal(a.x1,37);assert.equal(a.y1,132);assert.equal(a.y2,75);assert.equal(a.cw,132);
 assert.equal(detect([['22X125',10],['22X75',3],['22X60',2]]).label,'22×125');
 const mix=detect([['55X75',40],['22X125',39],['22X75',5]]);assert.equal(mix.mixto,true);assert.ok(Math.abs(mix.programs[0].weight-40/79)<1e-9);
 assert.equal(detect([['22X75',5]]).label,'22×75');assert.equal(detect([['54X75',1],['37X132',60]]).programs.length,1);
});
test('diámetros extremos e impares',()=>{const r=buildLot([{d:14,trozos:1,m3:2},{d:58,trozos:2,m3:3},{d:31,trozos:3,m3:5}]);assert.equal(r.lot[16],1);assert.equal(r.lot[56],2);assert.equal(r.lot[32],3);assert.equal(r.outOfRangePercent,50);});
test('teórico con modelo real y volumen PRD',()=>{const day={produccion:55,consumo:100,productos:[p('54X75X4000')],diametros:Array.from({length:12},(_,i)=>({d:30+2*i,trozos:10,m3:100/12}))};const r=theoreticalForDay(day,planRun);assert.ok(r.yieldTeo>.4&&r.yieldTeo<.65);assert.ok(Math.abs(r.m3Teo-r.yieldTeo*day.consumo)<1e-9);assert.equal(theoreticalForDay({consumo:0},planRun),null);});
test('estadísticas ponderadas y curvas acumuladas',()=>{const points=[{consumo:100,produccion:50,m3Teo:60,yieldReal:.5,yieldTeo:.6},{consumo:200,produccion:140,m3Teo:120,yieldReal:.7,yieldTeo:.6}];const s=periodStats(points);assert.ok(Math.abs(s.desvPp-100/30)<1e-9);assert.ok(Math.abs(s.stdPp-10)<1e-9);assert.equal(s.bajo,1);assert.equal(s.N,2);assert.equal(s.brechaM3,10);const h=hourlyCurves({horas:[{h:'09:00',produccion:4,consumo:10,trozos:2,trozosPLC:3},{h:'10:00',produccion:5,consumo:20,trozos:4,trozosPLC:5}]},.5);assert.equal(h[1].real,9);assert.equal(h[1].teorico,15);assert.equal(h[1].trozosPLC,5);});

import {diametroConsumido,ritmoReferencia,estadoDatos,liveToday,ritmo,detectStops,productionByEscuadria,sameProgramStats,DEFAULT_TURNO} from '../dist/analysis.js';
const at=t=>new Date('2026-11-19T'+t+':00');
test('PRD: cinco estados y curvas por consumo horario, incluso por tandas',()=>{
 const options={yieldTeo:.5};
 for(const [produccion,state] of [[60,'sobre'],[50,'bien'],[44,'atento'],[40,'bajo']])assert.equal(liveToday({trozos:100,consumo:100,produccion},options).semaforo,state);
 assert.equal(liveToday({trozos:29,trozosPLC:500,consumo:100,produccion:60},options).semaforo,'espera');
 assert.equal(liveToday({trozos:100,consumo:0,produccion:6.29},options).semaforo,'espera');
 assert.equal(liveToday({trozos:30,consumo:100,produccion:50},options).semaforo,'bien');
 const day={trozos:100,trozosPLC:999,consumo:100,produccion:45,tickets:10,horas:[{h:'09:00',consumo:100,trozos:100,trozosPLC:999,produccion:38.71},{h:'08:00',consumo:0,trozos:0,trozosPLC:0,produccion:6.29}]},original=structuredClone(day),v=liveToday(day,options);
 assert.equal(v.consumo,100);assert.equal(v.difM3,-5);assert.equal(v.curvas[0].teo,0);assert.equal(v.curvas[0].real,6.29);assert.equal(v.curvas[1].teo,50);assert.equal(v.curvas[1].real,45);
 assert.deepEqual(day,original);
});
test('ritmo PRD: colación, proyección lineal independiente del modelo y mínimo',()=>{
 const d={f:'2026-11-19',trozos:300,trozosPLC:999,consumo:150,produccion:60,horas:[{h:'13:00',trozos:30,trozosPLC:999}]};
 const r=ritmo(d,[{f:'2026-11-18',trozos:600},{f:d.f,trozos:999}],DEFAULT_TURNO,at('13:00'),{yieldTeo:.5});
 assert.equal(r.horasTranscurridas,4);assert.equal(r.horasRestantes,3.5);assert.equal(r.referencia,80);assert.equal(r.ritmoDia,75);
 assert.equal(r.trozosProy,562.5);assert.equal(r.m3RealProy,112.5);assert.equal(r.consumoProy,281.25);assert.equal(r.m3TeoProy,140.625);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('12:30')).trozosProy,r.trozosProy);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('08:29')).trozosProy,null);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('08:30')).trozosProy,4500);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('17:00')).m3RealProy,60);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('13:00')).m3RealProy,112.5);
 assert.equal(ritmo({...d,consumo:0},[],DEFAULT_TURNO,at('13:00')).m3RealProy,112.5);
 assert.equal(ritmo(d,[],DEFAULT_TURNO,at('13:30')).ritmoHora,60);
 const corto={inicio:'09:00',fin:'15:00',colacion:['12:00','12:30']};
 assert.equal(ritmo(d,[],corto,at('12:15')).trozosProy,550);
});
const samples=times=>times.map(t=>({t:'2026-11-19T'+t+':00',valor:100}));
test('detenciones: umbral, vigencia y huecos',()=>{let r=detectStops(samples(['11:00','11:05','11:10']),DEFAULT_TURNO,at('11:12'));assert.equal(r.detenida,true);assert.equal(r.totalMin,10);assert.equal(r.minutosActual,10);assert.equal(detectStops(samples(['11:00','11:09']),DEFAULT_TURNO,at('11:10')).totalMin,0);assert.equal(detectStops(samples(['11:00','11:16','11:20']),DEFAULT_TURNO,at('11:21')).totalMin,0);assert.equal(detectStops(samples(['11:00','11:05','11:10']),DEFAULT_TURNO,at('11:17')).detenida,false);});
test('detenciones: colacion excluida y turno',()=>{const times=['11:55','12:00','12:10','12:20','12:30','12:40','12:50','13:00','13:05'];assert.equal(detectStops(samples(times),DEFAULT_TURNO,at('13:06')).totalMin,10);assert.equal(detectStops(samples(['07:00','07:10']),DEFAULT_TURNO,at('08:00')).totalMin,0);});
test('escuadrias agrupadas y programa principal ponderado',()=>{assert.deepEqual(productionByEscuadria([{esc:'54X75X4000',m3:2,piezas:5,paq:1},{esc:'54X75X3000',m3:3,piezas:6,paq:2}]),[{esc:'54×75',m3:5,piezas:11,paq:3}]);const points=[{f:'2026-01-01',consumo:100,yieldReal:.5,yieldTeo:.6,programs:[{x1:54,y1:75,weight:1}]},{f:'2026-01-02',consumo:300,yieldReal:.7,yieldTeo:.6,programs:[{x1:54,y1:75,weight:.8},{x1:22,y1:60,weight:.2}]}];const r=sameProgramStats(points,'54×75');assert.deepEqual(r.dias.map(p=>p.f),['2026-01-01']);assert.equal(r.yieldReal,.5);assert.equal(r.yieldTeo,.6);assert.equal(sameProgramStats(points.map(p=>({...p,mixto:true})),'54×75').dias.length,0);assert.equal(sameProgramStats(points,'22×60').dias.length,0);});

test('PRD: referencia de los últimos 30 días con trozos, sin hoy ni dependencia del PLC',()=>{
 const dias=Array.from({length:35},(_,i)=>({f:`2026-10-${String(i+1).padStart(2,'0')}`,trozos:i<5?7500:600,trozosPLC:0}));
 dias.push({f:'2026-11-19',trozos:9999},{f:'2026-11-18',trozos:0,trozosPLC:9999});
 assert.equal(ritmoReferencia(dias,DEFAULT_TURNO,'2026-11-19'),80);
 assert.equal(ritmoReferencia([]),0);
});
// Totales informados del 26/11 a las 16:04; distribución de diámetros ilustrativa.
const hoyPRD={f:'2026-11-26',produccion:87.479,consumo:169.9504,trozos:365,tickets:28,piezas:8467,trozosPLC:999,
 diametros:[{d:32,largo:4,trozos:73,m3:1},{d:34,largo:4,trozos:292,m3:168.9504}],
 horas:[{h:'08:00',produccion:6.29,consumo:0,trozos:0,trozosPLC:999},{h:'09:00',produccion:81.189,consumo:169.9504,trozos:365,trozosPLC:0}]};
test('PRD hoy: 51,47 %, esperado sobre consumo, diámetro ponderado y escuadrías',()=>{
 const yieldTeo=.557,v=liveToday(hoyPRD,{yieldTeo,porEscuadria:[{esc:'54×75',frac:.4},{esc:'22×75',frac:.157}]});
 assert.equal((v.rendReal*100).toFixed(2),'51.47');assert.equal(v.trozos,365);assert.equal(v.m3Teo,169.9504*yieldTeo);
 assert.equal(v.m3Real,87.479);assert.equal(v.difM3,87.479-v.m3Teo);assert.equal(v.semaforo,'bajo');
 assert.equal(v.diametro.medio,33.6);assert.equal(v.diametro.trozos,365);
 assert.equal(v.porEscuadria[0].m3Teo,169.9504*.4);assert.ok(Math.abs(v.porEscuadria.reduce((s,p)=>s+p.m3Teo,0)-v.m3Teo)<1e-9);
 assert.equal(v.curvas.at(-1).teo,v.m3Teo);assert.equal(v.curvas.at(-1).real,v.m3Real);
 const pace=ritmo(hoyPRD,[],DEFAULT_TURNO,new Date('2026-11-26T16:04:00'),{yieldTeo});
 assert.ok(Math.abs(pace.m3RealProy-92.84327830188679)<1e-9);assert.ok(Math.abs(pace.trozosProy-387.3820754716981)<1e-9);
});
test('diámetros: varios largos ponderados por trozos, vacíos y datos numéricos como texto',()=>{
 const r=diametroConsumido([{d:26,largo:3.2,trozos:1,m3:99},{d:28,largo:3.2,trozos:1,m3:1},{d:'32',largo:'4',trozos:'19'},{d:34,largo:4,trozos:1}]);
 assert.deepEqual(r.porLargo,[{largo:3.2,trozos:2,medio:27},{largo:4,trozos:20,medio:32.1}]);assert.equal(r.medio,(54+642)/22);
 assert.deepEqual(diametroConsumido(),{medio:null,trozos:0,porLargo:[]});
 assert.equal(liveToday({}).diametro.medio,null);
 assert.equal(diametroConsumido([{d:0,trozos:100},{d:30,trozos:0}]).medio,null);
});
test('acumulado PRD: proyecciones punteadas y tamaños normal y monitor',()=>{
 const v=liveToday(hoyPRD,{yieldTeo:.557}),now=new Date('2026-11-26T16:04:00'),pace=ritmo(hoyPRD,[],DEFAULT_TURNO,now,{yieldTeo:.557});
 for(const options of [{},{w:1920,h:400,fs:20}]){
  const chart=accumulated(v.curvas,DEFAULT_TURNO,now,pace,options);
  assert.match(chart,/>Real 87</);assert.match(chart,/>Esperado 95</);
  assert.equal((chart.match(/opacity=".7"/g)||[]).length,2);assert.doesNotMatch(chart,/NaN|Infinity|Esperado bruto/);
 }
});
test('datos: prioridad, limites, error y sin aviso por el contador PLC',()=>{
 const base={ahora:at('14:00'),conectado:true,ultimoContacto:at('13:59'),hoyConsultado:at('13:55'),intervaloMin:5};
 assert.equal(estadoDatos(base).nivel,'ok');assert.equal(estadoDatos({...base,conectado:false}).nivel,'ok');
 const offline=estadoDatos({...base,conectado:false,ultimoContacto:at('13:58')});assert.equal(offline.nivel,'critico');assert.equal(offline.desde.getTime(),at('13:58').getTime());assert.match(offline.mensaje,/13:58.*2 min/);
 const stale=estadoDatos({...base,hoyConsultado:at('13:40'),error:'Error sintetico'});assert.equal(stale.nivel,'critico');assert.ok(stale.mensaje.endsWith('Error sintetico'));
 // Los datos salen del PRD: un contador PLC sin señal no genera aviso.
 for(const sensor of [{estado:'Sin señal',visto:at('07:50')},{estado:'Sin sensor',visto:null},{estado:'OK',visto:at('13:49')}])assert.deepEqual(estadoDatos({...base,enTurno:true,sensor}),{nivel:'ok',mensaje:'',desde:null});
});

test('Excel del detalle por día: valores completos, formatos y archivo íntegro',()=>{
 const {nombre,bytes}=detalleExcel([{f:'2026-11-17',label:'54×75 & <22×125>',trozos:534,diametros:[{d:30,largo:4,trozos:1},{d:33,largo:4,trozos:2}],consumo:222.8512,produccion:119.6234,m3Teo:121.87,yieldReal:.53678,yieldTeo:.54687,desvPp:-.01009},{f:'2026-11-18',label:'54×75',trozos:0,diametros:[],consumo:1,produccion:1,m3Teo:1,yieldReal:1,yieldTeo:1,desvPp:0}]);
 assert.equal(nombre,'detalle-por-dia-2026-11-17-a-2026-11-18.xlsx');
 const zip=Buffer.from(bytes);assert.equal(zip.readUInt32LE(0),0x04034b50);assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);assert.equal(zip.readUInt16LE(zip.length-12),6);
 const xml=zip.toString('utf8');assert.match(xml,/<c r="A2" s="2"><v>46343<\/v>/);assert.match(xml,/54×75 &amp; &lt;22×125&gt;/);
 assert.match(xml,/<c r="D2" s="4"><v>32<\/v>/);assert.match(xml,/<c r="E2" s="3"><v>222.8512<\/v>/);assert.match(xml,/<c r="H2" s="5"><v>0.53678<\/v>/);
 assert.doesNotMatch(xml,/<c r="D3"|NaN|undefined/);assert.match(xml,/autoFilter ref="A1:J3"/);
});

// Ejecuta initAnalysis y sus actualizaciones con respuestas PRD controladas.
async function pantallaPRD(day,monitor=false,dias=[],width){
 const [{default:vm},analysis,charts]=await Promise.all([import('node:vm'),import('../dist/analysis.js'),import('../dist/analysis-charts.js')]);
 const elements=new Map(),element=selector=>{if(!elements.has(selector))elements.set(selector,{innerHTML:'',dataset:{},classList:{toggle(){}},querySelector:s=>element(s)});return elements.get(selector);};
 const root={innerHTML:'',querySelector:element},box=element('.chart-box');element('#analysis-history').clientWidth=width;let resized;const events={};box.clientWidth=1920;box.clientHeight=400;
 const result={yieldTeo:.557,programs:[],porEscuadria:[],avisos:[]};
 class Clock extends Date{constructor(...args){super(...(args.length?args:['2026-11-26T16:04:00']));}static now(){return new Clock().getTime();}}
 class Worker{postMessage({id}){queueMicrotask(()=>this.onmessage({data:{id,result}}));}}
 const context={...analysis,...charts,bindChartTips(){},Date:Clock,Worker,URL,queueMicrotask,root,
  location:{hostname:'localhost',port:'8766'},navigator:{hardwareConcurrency:2},localStorage:{getItem:()=>null,setItem(){}},
  document:{hidden:false,body:{classList:{contains:()=>monitor}},addEventListener(){}},addEventListener:(k,f)=>events[k]=f,setTimeout:f=>{resized=f;},clearTimeout(){},setInterval(){},
  getComputedStyle:()=>({fontSize:'20px'}),AbortSignal,
  fetch:async url=>({ok:true,json:async()=>url.endsWith('/estado')?{hoyConsultado:'2026-11-26T16:04:00',intervaloMin:5}:url.endsWith('/hoy')?day:{dias}})};
 const source=readFileSync(new URL('../dist/analysis-view.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export function initAnalysis','function initAnalysis').replaceAll('import.meta.url',JSON.stringify(import.meta.url));
 vm.runInNewContext(source+'\ninitAnalysis(root);',context);
 for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));
 return {html:element('#analysis-today').innerHTML,monitorChart:box.innerHTML,history:()=>element('#analysis-history').innerHTML,resize(w,open){element('#analysis-history').clientWidth=w;element('details').open=open;events.resize();resized();}};
}
test('vista PRD: tarjetas, varios largos, ausencia de diámetros, espera y modo monitor',async()=>{
 const day={...hoyPRD,productos:[{esc:'54X75X4000',m3:87.479}]};
 for(const monitor of [false,true]){
  const {html,monitorChart}=await pantallaPRD(day,monitor);
  assert.match(html,/Trozos consumidos<\/span><strong>365/);
  assert.match(html,/169,95 m³ PRD · ritmo 52\/h/);
  assert.match(html,/Rendimiento<\/span><strong>51,5 %/);assert.match(html,/Producción real \(Actualmente\)<\/span><strong>87 m³/);assert.match(html,/Diámetro medio consumido<\/span><strong>33,6 cm/);
  assert.match(html,/365 trozos · largo 4,00 m/);assert.match(html,/Producción esperada \(Actualmente\)<\/span><strong>95 m³/);assert.match(html,/−7,2 m³|-7,2 m³/);
  assert.match(html,/≈ 93 m³/);assert.match(html,/387 trozos/);assert.match(html,/esperado al cierre: (100|101) m³/);
  assert.doesNotMatch(html,/descuenta|en proceso|trozos del PLC|contador del PLC|NaN|undefined/);
  if(monitor)assert.match(monitorChart,/viewBox="0 0 1920 400"/);
 }
 const varios=await pantallaPRD({...day,diametros:[{d:27,largo:3.2,trozos:10},{d:32,largo:4,trozos:19},{d:34,largo:4,trozos:1}]});
 assert.match(varios.html,/3,20 m: 27,0 cm · 4,00 m: 32,1 cm/);
 const vacio=await pantallaPRD({...day,trozos:29,diametros:[]});
 assert.match(vacio.html,/Diámetro medio consumido<\/span><strong>—/);
 assert.match(vacio.html,/traffic espera"><strong>—/);
 const cero=await pantallaPRD({...day,consumo:0});assert.match(cero.html,/traffic espera"><strong>—/);
});
test('sin consumo en el PRD: mensaje claro y sin ceros engañosos',async()=>{
 const day={...hoyPRD,consumo:0,trozos:0,diametros:[],productos:[{esc:'54X75X4000',m3:7.386,piezas:456,paq:2}],horas:[{h:'08:00',produccion:6.953,consumo:0,trozos:0},{h:'09:00',produccion:3.693,consumo:0,trozos:0}]};
 const {html}=await pantallaPRD(day);
 assert.match(html,/El PRD aún no registra consumo de trozos/);assert.doesNotMatch(html,/Esperando datos del turno/);
 assert.match(html,/Producción esperada \(Actualmente\)<\/span><strong>—/);assert.match(html,/<small>esperado 55,7 %<\/small>/);
 assert.match(html,/Producción real \(Actualmente\)<\/span><strong>\d+ m³/);assert.match(html,/projection-logs">— trozos/);assert.match(html,/esperado al cierre: —/);assert.match(html,/esperado pendiente del consumo/);
 assert.doesNotMatch(html,/\d puntos|≈ 0 trozos|>Esperado 0|sobre lo esperado<\/b>|disponible desde|NaN|undefined|null/);
 const parcial=await pantallaPRD({...hoyPRD,trozos:29,productos:[]});assert.match(parcial.html,/Esperando datos del turno/);assert.match(parcial.html,/puntos/);
 const r=ritmo(day,[],DEFAULT_TURNO,at('09:30'),{yieldTeo:.5});assert.equal(r.trozosProy,null);assert.equal(r.m3TeoProy,null);assert.ok(r.m3RealProy>0);
});


test('regresión: exacta, ruido conocido, inválidos y falta de variación',()=>{
 assert.deepEqual(regresion([[1,3],[2,5],[3,7]]),{n:3,pendiente:2,intercepto:1,r2:1});
 const pares=[[1,1],[2,2],[3,2]],copia=structuredClone(pares),r=regresion(pares);
 assert.equal(r.pendiente,.5);assert.ok(Math.abs(r.intercepto-2/3)<1e-12);assert.ok(Math.abs(r.r2-.75)<1e-12);assert.deepEqual(pares,copia);
 for(const p of [[],[[1,1]],[[1,1],[2,2]],[[1,1],[1,2],[1,3]],[[1,2],[2,2],[3,2]],[[.1,1],[.1,2],[.1,3]],[[1,.1],[2,.1],[3,.1]],[null,[null,2],[2,undefined],[Infinity,3],[3,NaN]]])assert.equal(regresion(p),null);
 assert.equal(regresion([...pares,null,[NaN,2],['4',3]]).n,3);
});

async function dibujarScatter(points,options){
 const [{default:vm},analysis,charts]=await Promise.all([import('node:vm'),import('../dist/analysis.js'),import('../dist/analysis-charts.js')]);
 const source=readFileSync(new URL('../dist/analysis-view.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').split('export function initAnalysis')[0];
 return vm.runInNewContext(source+'\nscatter(points,options)',{...analysis,...charts,points,options});
}
const diasGrafico=[.50,.55,.60].map((v,i)=>({f:`2026-12-${14+i}`,label:'54×75 <programa>',trozos:100,consumo:100,produccion:100*v,m3Teo:100*(v+.01),yieldReal:v,yieldTeo:v+.01,desvPp:-.01,mixto:i===1,diametros:[{d:30+i*2,trozos:100}],avisos:[]}));
test('dispersiones: títulos, R², tendencias, tooltip y escape',async()=>{
 for(const diametro of [false,true]){
  const html=await dibujarScatter(diasGrafico,{diametro,w:480});
  assert.match(html,diametro?/Diámetro medio vs rendimiento real/:/R²: real vs esperado/);assert.match(html,/R² = 1,00/);
  assert.match(html,/class="trend-line"/);assert.match(html,/stroke="#3f536b" stroke-width="2.5"/);assert.match(html,/viewBox="0 0 480 340"/);
  assert.match(html,/16-12 \(último\)/);assert.match(html,/tabindex="0" data-tip=/);assert.match(html,/&lt;programa&gt;/);
  assert.match(html,/r="13"/);assert.match(html,/r="5.5"/);assert.doesNotMatch(html,/NaN|Infinity|undefined/);
  if(diametro){assert.match(html,/Diámetro medio 30,0 cm/);assert.match(html,/se asocia a \+2,5 puntos/);assert.doesNotMatch(html,/Real = esperado/);}else assert.match(html,/Real = esperado \(±2 puntos\)/);
 }
 const ruido=diasGrafico.map((p,i)=>({...p,yieldTeo:(i+1)/10,yieldReal:[.1,.2,.2][i]}));assert.match(await dibujarScatter(ruido,{}),/R² = 0,75/);
});
test('gráficos: cero, uno, dos días, diámetro constante y ausente',async()=>{
 for(const points of [[],diasGrafico.slice(0,1),diasGrafico.slice(0,2),diasGrafico.map(p=>({...p,diametros:[{d:30,trozos:100}]})),diasGrafico.map(p=>({...p,diametros:[]}))]){
  for(const diametro of [false,true]){
   const html=await dibujarScatter(points,{diametro});assert.doesNotMatch(html,/NaN|Infinity|undefined/);
   if(points.length<3||diametro){assert.match(html,/R² = —/);assert.doesNotMatch(html,/class="trend-line"/);}
   if(points.length<3)assert.match(html,/Se necesitan al menos 3 días para calcular R²/);
   if(!points.length)assert.match(html,/Esperando días con consumo y cálculo esperado/);
  }
  assert.doesNotMatch(divergent(points),/NaN|Infinity|undefined/);
 }
 const bars=divergent(diasGrafico,{w:700});assert.match(bars,/3 de 3 días bajo lo esperado/);assert.match(bars,/Promedio -1,0/);assert.match(bars,/viewBox="0 0 700 262"/);
 const ponderados=[{...diasGrafico[0],consumo:100,produccion:50,m3Teo:60,desvPp:-.1},{...diasGrafico[1],consumo:200,produccion:140,m3Teo:120,desvPp:.1}];assert.match(divergent(ponderados),/Promedio \+3,3/);
});
test('histórico: fallback sin clientWidth, tamaños y estado del detalle al redibujar',async()=>{
 const day={...hoyPRD,productos:[]},vacio=await pantallaPRD(day);assert.match(vacio.history(),/Esperando días con consumo y cálculo esperado/);assert.doesNotMatch(vacio.history(),/NaN|Infinity|undefined/);
 const vista=await pantallaPRD(day,false,[diasGrafico[0]]);assert.match(vista.history(),/R² = —/);assert.match(vista.history(),/viewBox="0 0 1100 340"/);
 vista.resize(1000,true);assert.match(vista.history(),/<details open>/);assert.match(vista.history(),/viewBox="0 0 962 262"/);assert.match(vista.history(),/viewBox="0 0 453 340"/);
 vista.resize(800,false);assert.match(vista.history(),/<details>/);assert.match(vista.history(),/viewBox="0 0 762 340"/);
 vista.resize(0,true);vista.resize(810,true);assert.match(vista.history(),/<details open>/);assert.doesNotMatch(vista.history(),/NaN|Infinity|undefined/);
});
import {feriadosChile,proyeccionMes} from '../dist/analysis.js';
test('feriados de Chile 2026 y 2027, con traslados',()=>{
 assert.deepEqual([...feriadosChile(2026)].sort(),['01-01','04-03','04-04','05-01','05-21','06-21','06-29','07-16','08-15','09-18','09-19','10-12','10-31','11-01','12-08','12-25'].map(f=>'2026-'+f));
 assert.deepEqual([...feriadosChile(2027)].sort(),['01-01','03-26','03-27','05-01','05-21','06-21','06-28','07-16','08-15','09-17','09-18','09-19','10-11','10-31','11-01','12-08','12-25'].map(f=>'2027-'+f));
});
test('proyección del mes: días hábiles, feriados, sábados trabajados y días cargados juntos',()=>{
 const dia=(f,produccion)=>({f,produccion}),dic=[['01',100],['02',100],['03',100],['04',100],['05',100],['07',100],['09',100],['14',300],['15',100],['16',100]].map(([d,m])=>dia('2026-12-'+d,m));
 // 10 y 11 vienen cargados el 14: son 12 días trabajados, no 10. El 8 y el 25 son feriados.
 let p=proyeccionMes([dia('2026-11-30',999),...dic],dia('2026-12-17',40),DEFAULT_TURNO,new Date('2026-12-17T08:00:00'));
 assert.equal(p.mes,'diciembre');assert.equal(p.promedio,100);assert.equal(p.acumulado,1240);assert.equal(p.diasRestantes,9);assert.equal(p.total,2240);assert.equal(p.anterior,false);
 p=proyeccionMes(dic,dia('2026-12-17',90),DEFAULT_TURNO,new Date('2026-12-17T17:00:00'));assert.equal(p.total,1200+90+900);
 // Sábado sin producción no suma; el último día, terminado el turno, la proyección es lo producido.
 p=proyeccionMes(dic,dia('2026-12-19',0),DEFAULT_TURNO,new Date('2026-12-19T09:00:00'));assert.equal(p.diasRestantes,8);
 p=proyeccionMes([...dic,dia('2026-12-30',100)],dia('2026-12-31',80),DEFAULT_TURNO,new Date('2026-12-31T18:00:00'));assert.equal(p.diasRestantes,0);assert.equal(p.total,p.acumulado);
 // Con menos de 3 días del mes se usa el promedio de los últimos 30 días.
 p=proyeccionMes([dia('2026-12-30',120),dia('2026-12-31',120)],null,DEFAULT_TURNO,new Date('2027-01-04T07:00:00'));assert.equal(p.anterior,true);assert.equal(p.acumulado,0);assert.equal(p.promedio,120);assert.equal(p.diasRestantes,19);assert.equal(p.total,2400);
 assert.equal(proyeccionMes([],null,DEFAULT_TURNO,new Date('2026-12-17T10:00:00')).total,null);
});
test('histórico: última tarjeta es la proyección del mes y ya no está la de días bajo lo esperado',async()=>{
 const html=(await pantallaPRD(hoyPRD,false,['23','24','25'].map(d=>({...hoyPRD,f:'2026-11-'+d,produccion:100})))).history();
 assert.doesNotMatch(html,/<span>Días bajo lo esperado/);const tarjetas=html.split('class="chart-panel')[0];
 assert.match(tarjetas,/Proyección del mes \(noviembre\)<\/span><strong>≈ [\d.]+ m³<\/strong><small>[\d.]+ m³ a la fecha · promedio 100 m³ por día · quedan 2 días hábiles después de hoy<\/small><\/div><\/div>/);
});
test('mismo programa: tabla con hoy, días anteriores y promedio; sin el cuadro de armado',async()=>{
 const dias=[['24',300,100,50],['25',500,300,180]].map(([d,trozos,consumo,produccion])=>({...hoyPRD,f:'2026-11-'+d,trozos,consumo,produccion,diametros:[{d:d==='24'?30:34,largo:4,trozos,m3:consumo}]}));
 // El modelo de prueba no informa programas: todos los días quedan con el mismo rótulo.
 const {html}=await pantallaPRD(hoyPRD,false,dias);
 assert.doesNotMatch(html,/Armado del modelo|Canteadora: extremos|NaN|undefined/);
 const cuadro=html.slice(html.indexOf('class="same-program"'));assert.match(cuadro,/Mismo programa, días anteriores/);
 for(const t of ['Trozos','Diámetro medio <small>cm','Consumo <small>m³','Esperado <small>%','Desviación <small>puntos'])assert.ok(cuadro.includes(t),t);
 assert.match(cuadro,/<tr class="is-today"><td>Hoy<\/td>/);
 const vacio=(await pantallaPRD({...hoyPRD,consumo:0,trozos:0,diametros:[]},false,dias)).html,hoy=vacio.match(/<tr class="is-today">.*?<\/tr>/)[0];
 assert.doesNotMatch(hoy,/NaN|<td>0<\/td>/);assert.match(hoy,/<span class="deviation">—<\/span>/);
});
test('gráficos de hoy: rótulos separados, ahora, cierre y bordes del turno',()=>{
 const curva=(real,teo)=>[{h:'08:00',real:real/2,teo:teo/2},{h:'09:00',real,teo}],a10=new Date('2026-11-26T10:00:00'),pace={m3RealProy:80,m3TeoProy:100,sinConsumo:false};
 const yDe=(chart,t)=>+chart.match(new RegExp('class="halo rotulo" x="[^"]+" y="([^"]+)"[^>]*>'+t))[1];
 let c=accumulated(curva(20,30),DEFAULT_TURNO,a10,pace);assert.ok(yDe(c,'Esperado 30')<yDe(c,'Real 20'));assert.match(c,/>Ahora 10:00</);assert.match(c,/>≈ 80 al cierre</);
 c=accumulated(curva(30,20),DEFAULT_TURNO,a10,pace);assert.ok(yDe(c,'Real 30')<yDe(c,'Esperado 20'));
 // El cierre acompaña a lo real: debajo de su punto si lo esperado termina más arriba, y encima si no.
 const punto=c=>+c.match(/cy="([^"]+)"[^>]*fill="#fff"/)[1];assert.ok(yDe(c,'≈ 80')>punto(c));c=accumulated(curva(30,20),DEFAULT_TURNO,a10,{...pace,m3TeoProy:60});assert.ok(yDe(c,'≈ 80')<punto(c));
 // Terminado el turno no hay "ahora" ni cierre por proyectar; al partir no hay números inválidos.
 c=accumulated(curva(30,20),DEFAULT_TURNO,new Date('2026-11-26T17:00:00'),pace);assert.doesNotMatch(c,/>Ahora /);
 for(const w of [300,700,1300])assert.doesNotMatch(accumulated([],DEFAULT_TURNO,at('08:00'),{},{w,h:240}),/NaN|Infinity|undefined/);
 c=accumulated(curva(30,0),DEFAULT_TURNO,a10,{m3RealProy:80,m3TeoProy:null,sinConsumo:true});assert.doesNotMatch(c,/>Esperado \d/);assert.equal((c.match(/<polyline/g)||[]).length,1);
});
test('paleta única: gráficos y estilos usan los mismos colores, con forma además de color',async()=>{
 const {COLOR}=await import('../dist/analysis-charts.js'),css=readFileSync(new URL('../dist/styles.css',import.meta.url),'utf8');
 for(const k of ['real','esperado','sobre','falta'])assert.ok(css.includes(`--${k}:${COLOR[k]}`),k);
 const dias=diasGrafico.map((p,i)=>({...p,mixto:false,desvPp:i?-.01:.02})),html=await dibujarScatter(dias,{}),puntos=html.split('<svg viewBox')[1];
 assert.equal((puntos.match(/<path class="mark"/g)||[]).length,1);assert.equal((puntos.match(/<circle class="mark"/g)||[]).length,2);
 for(const viejo of ['#255de0','#129680','#0ca30c','#d03b3b'])assert.ok(!readFileSync(new URL('../dist/analysis-view.js',import.meta.url),'utf8').includes(viejo),viejo);
});
