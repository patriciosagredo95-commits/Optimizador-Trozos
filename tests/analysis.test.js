import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEscuadria,detectPrograms,buildLot,theoreticalForDay,periodStats,hourlyCurves} from '../dist/analysis.js';
import {planRun} from '../dist/run-planner.js';
import {horizontal,accumulated,divergent} from '../dist/analysis-charts.js';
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
 assert.match(chart,/viewBox="0 0 1300 245"/);assert.match(chart,/09:00/);
 assert.match(divergent([]),/real − esperado/);
 const bars=horizontal([{esc:'54×75',m3:2,paq:1,piezas:10}],[{esc:'54×75',m3Teo:3},{esc:'22×75',m3Teo:1}]);
 assert.match(bars,/2,0 de 3,0 m³ esperados/);assert.match(bars,/0,0 de 1,0/);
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
test('escuadrias agrupadas y programa principal ponderado',()=>{assert.deepEqual(productionByEscuadria([{esc:'54X75X4000',m3:2,piezas:5,paq:1},{esc:'54X75X3000',m3:3,piezas:6,paq:2}]),[{esc:'54×75',m3:5,piezas:11,paq:3}]);const points=[{f:'2026-01-01',consumo:100,yieldReal:.5,yieldTeo:.6,programs:[{x1:54,y1:75,weight:1}]},{f:'2026-01-02',consumo:300,yieldReal:.7,yieldTeo:.6,programs:[{x1:54,y1:75,weight:.8},{x1:22,y1:60,weight:.2}]}];const r=sameProgramStats(points,'54×75');assert.equal(r.dias.length,2);assert.equal(r.yieldReal,.65);assert.equal(r.yieldTeo,.6);assert.equal(sameProgramStats(points,'22×60').dias.length,0);});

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
  assert.match(chart,/Real 87,5/);assert.match(chart,/Esperado 94,7/);
  assert.equal((chart.match(/opacity=".5"/g)||[]).length,2);assert.doesNotMatch(chart,/NaN|Infinity|Esperado bruto/);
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

// Ejecuta initAnalysis y sus actualizaciones con respuestas PRD controladas.
async function pantallaPRD(day,monitor=false){
 const [{default:vm},analysis,charts]=await Promise.all([import('node:vm'),import('../dist/analysis.js'),import('../dist/analysis-charts.js')]);
 const elements=new Map(),element=selector=>{if(!elements.has(selector))elements.set(selector,{innerHTML:'',dataset:{},classList:{toggle(){}},querySelector:s=>element(s)});return elements.get(selector);};
 const root={innerHTML:'',querySelector:element},box=element('.chart-box');box.clientWidth=1920;box.clientHeight=400;
 const result={yieldTeo:.557,programs:[],porEscuadria:[],avisos:[]};
 class Clock extends Date{constructor(...args){super(...(args.length?args:['2026-11-26T16:04:00']));}static now(){return new Clock().getTime();}}
 class Worker{postMessage({id}){queueMicrotask(()=>this.onmessage({data:{id,result}}));}}
 const context={...analysis,...charts,bindChartTips(){},Date:Clock,Worker,URL,queueMicrotask,root,
  location:{hostname:'localhost',port:'8766'},navigator:{hardwareConcurrency:2},localStorage:{getItem:()=>null,setItem(){}},
  document:{hidden:false,body:{classList:{contains:()=>monitor}},addEventListener(){}},addEventListener(){},setTimeout(){},setInterval(){},
  getComputedStyle:()=>({fontSize:'20px'}),AbortSignal,
  fetch:async url=>({ok:true,json:async()=>url.endsWith('/estado')?{hoyConsultado:'2026-11-26T16:04:00',intervaloMin:5}:url.endsWith('/hoy')?day:{dias:[]}})};
 const source=readFileSync(new URL('../dist/analysis-view.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export function initAnalysis','function initAnalysis').replaceAll('import.meta.url',JSON.stringify(import.meta.url));
 vm.runInNewContext(source+'\ninitAnalysis(root);',context);
 for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));
 return {html:element('#analysis-today').innerHTML,monitorChart:box.innerHTML};
}
test('vista PRD: tarjetas, varios largos, ausencia de diámetros, espera y modo monitor',async()=>{
 const day={...hoyPRD,productos:[{esc:'54X75X4000',m3:87.479}]};
 for(const monitor of [false,true]){
  const {html,monitorChart}=await pantallaPRD(day,monitor);
  assert.match(html,/Trozos consumidos<\/span><strong>365/);
  assert.match(html,/169,95 m³ PRD · ritmo 52\/h/);
  assert.match(html,/51,47 %/);assert.match(html,/Diámetro medio consumido<\/span><strong>33,6 cm/);
  assert.match(html,/365 trozos · largo 4,00 m/);assert.match(html,/94,7 m³/);assert.match(html,/−7,2 m³|-7,2 m³/);
  assert.match(html,/92,8 m³/);assert.match(html,/387 trozos/);assert.match(html,/esperado al cierre: 100,5 m³/);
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
 assert.match(html,/Producción real \(Actualmente\)<\/span><strong>\d+,\d{2} m³/);assert.match(html,/projection-logs">— trozos/);assert.match(html,/esperado al cierre: —/);assert.match(html,/esperado pendiente del consumo/);
 assert.doesNotMatch(html,/puntos|≈ 0 trozos|Esperado 0,0|sobre lo esperado<\/b>|disponible desde|NaN|undefined|null/);
 const parcial=await pantallaPRD({...hoyPRD,trozos:29,productos:[]});assert.match(parcial.html,/Esperando datos del turno/);assert.match(parcial.html,/puntos/);
 const r=ritmo(day,[],DEFAULT_TURNO,at('09:30'),{yieldTeo:.5});assert.equal(r.trozosProy,null);assert.equal(r.m3TeoProy,null);assert.ok(r.m3RealProy>0);
});
