import {CUTTING_DEFAULTS, DIAMETERS, normalizeConfig, compute} from './optimizer.js';
export const MODEL_VERSION='analysis-3';
const n=v=>Number(v)||0;
export function parseEscuadria(desc){
 const m=String(desc??'').trim().match(/^(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)$/);
 if(!m)return null; const [espesor,ancho,largo]=m.slice(1).map(v=>Number(v.replace(',','.')));
 return espesor>0&&ancho>0&&largo>0?{espesor,ancho,largo}:null;
}
export function detectPrograms(productos=[]){
 const rows=productos.map(p=>({...parseEscuadria(p.esc),m3:n(p.m3)})).filter(p=>p.espesor&&p.m3>0);
 const groups=new Map();
 for(const p of rows.filter(p=>p.espesor!==22)){if(!groups.has(p.espesor))groups.set(p.espesor,[]);groups.get(p.espesor).push(p);}
 const centers=rows.filter(p=>p.espesor===22&&![60,75].includes(p.ancho));
 const own=centers.filter(p=>![...groups.values()].some(g=>g.some(q=>q.ancho===p.ancho)));
 if(own.length)groups.set(22,own);
 let programs=[...groups].map(([x1,products])=>{
 const widths=new Map(),lengths=new Map();for(const p of products){widths.set(p.ancho,(widths.get(p.ancho)||0)+p.m3);lengths.set(p.largo,(lengths.get(p.largo)||0)+p.m3);}
 const ranked=[...widths].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).map(v=>v[0]);
 const center=centers.filter(p=>widths.has(p.ancho)).sort((a,b)=>b.m3-a.m3)[0];
 return {x1,x2:x1,x3:x1,y1:ranked[0],y2:ranked[1]||0,y3:ranked[2]||0,length:[...lengths].sort((a,b)=>b[1]-a[1])[0]?.[0]||4000,m3:products.reduce((s,p)=>s+p.m3,0),...(x1!==22&&center?{cm:'otro',cw:center.ancho}:{}),label:ranked.slice(0,3).map(w=>`${x1}×${w}`).join(' + ')};
 });
 if(!programs.length)programs=[{x1:22,x2:22,x3:22,y1:75,y2:0,y3:0,length:4000,m3:1,label:'22×75'}];
 const total=programs.reduce((s,p)=>s+p.m3,0);programs=programs.filter(p=>p.m3/total>=.1);
 const kept=programs.reduce((s,p)=>s+p.m3,0);programs.forEach(p=>p.weight=p.m3/kept);
 const mixto=programs.length>=2;
 return {programs,mixto,label:programs.map(p=>p.label+(mixto?` (${Math.round(p.weight*100)} %)`:'')).join(' · ')};
}
export function programConfig(program){
 const cutting={...CUTTING_DEFAULTS,...Object.fromEntries(['x1','y1','x2','y2','x3','y3','cm','cw'].filter(k=>program[k]!==undefined).map(k=>[k,program[k]]))};
 let error;for(const drop of [null,'y3','y2']){if(drop)cutting[drop]=0;try{return normalizeConfig({cutting,length:program.length||4000});}catch(e){error=e.message;}}
 return {error};
}
export const mapDiameter=d=>Math.min(56,Math.max(16,2*Math.floor((n(d)+1)/2)));
export function buildLot(diametros=[]){
 const lot=Object.fromEntries(DIAMETERS.map(d=>[d,0]));let total=0,outside=0;
 for(const p of diametros){lot[mapDiameter(p.d)]+=Math.max(0,Math.round(n(p.trozos)));total+=n(p.m3);if(n(p.d)<16||n(p.d)>56)outside+=n(p.m3);}
 return {lot,outOfRangePercent:total?100*outside/total:0};
}
export function theoreticalForDay(day,planRunFn){
 const consumo=n(day.consumo);if(consumo<=0)return null;
 const detected=detectPrograms(day.productos),{lot,outOfRangePercent}=buildLot(day.diametros),avisos=[],programs=[];
 if(outOfRangePercent>=1)avisos.push(`${outOfRangePercent.toLocaleString('es-CL',{maximumFractionDigits:1})} % de los m³ fuera del rango 16–56 cm; se usó el extremo más cercano.`);
 const fractions=new Map(),escuadrias=new Map();let yieldTeo=0,pesoOk=0;
 for(const p of detected.programs){const config=programConfig(p);try{
 if(config.error)throw Error(config.error);
 const candidate=planRunFn({config,lot,objective:'volume'}).candidates[0];
 const frac=new Map(candidate.rows.map(r=>[r.diameterCm,r.volumePerLog/r.referencePerLog]));
 const byDiameter=new Map();
 for(const row of candidate.rows){
 const result=compute({...candidate.config.cutting,d:row.diameterCm,length:candidate.config.length}),groups=new Map();
 // compute devuelve piezas en coordenadas locales; la canteadora aporta sus piezas terminadas aparte.
 const pieces=result.pieces.filter(q=>['prin','apr','apr2','med','clas'].includes(q.cls)).map(q=>({w:q.w,h:q.v1-q.v0}));
 for(const board of result.cant)for(const q of board.plan)pieces.push({w:22,h:q.w});
 for(const piece of pieces){const esc=`${Math.round(Math.min(piece.w,piece.h))}×${Math.round(Math.max(piece.w,piece.h))}`;groups.set(esc,(groups.get(esc)||0)+piece.w*piece.h*candidate.config.length*1e-9);}
 const sum=[...groups.values()].reduce((a,b)=>a+b,0),scale=sum&&Math.abs(sum-result.vProd)>result.vProd*.005?result.vProd/sum:1;
 byDiameter.set(row.diameterCm,new Map([...groups].map(([esc,v])=>[esc,v*scale/result.vJAS])));
 }
 for(const d of day.diametros||[])for(const [esc,f] of byDiameter.get(mapDiameter(d.d))||[])escuadrias.set(esc,(escuadrias.get(esc)||0)+p.weight*n(d.m3)/consumo*f);
 let m3=0;for(const d of day.diametros||[]){const f=frac.get(mapDiameter(d.d))||0;m3+=n(d.m3)*f;}
 for(const [d,f] of frac)fractions.set(d,(fractions.get(d)||0)+p.weight*f);
 yieldTeo+=p.weight*m3/consumo;pesoOk+=p.weight;const {m,med,cm,cw,e1,e2}=candidate.config.cutting;programs.push({...p,m,med,cm,cw,e1,e2});
 }catch(e){avisos.push(`${p.label}: sin modelo. ${e.message}`);programs.push({...p,error:e.message});}}
 // Si un programa no se pudo modelar, su peso se reparte entre los que sí; sin ninguno, no hay teórico.
 if(!pesoOk)return null;
 if(pesoOk<1){yieldTeo/=pesoOk;for(const [d,f] of fractions)fractions.set(d,f/pesoOk);}
 const m3Teo=yieldTeo*consumo,yieldReal=n(day.produccion)/consumo;
 return {porEscuadria:[...escuadrias].map(([esc,frac])=>({esc,frac:frac/pesoOk})),yieldTeo,m3Teo,yieldReal,desvPp:yieldReal-yieldTeo,desvM3:n(day.produccion)-m3Teo,...detected,programs,avisos,porDiametro:(day.diametros||[]).map(p=>({...p,frac:fractions.get(mapDiameter(p.d))||0,m3Teo:n(p.m3)*(fractions.get(mapDiameter(p.d))||0)}))};
}
export function periodStats(points=[]){
 const valid=points.filter(p=>n(p.consumo)>0&&Number.isFinite(p.yieldTeo)),N=valid.length;
 const sum=k=>valid.reduce((s,p)=>s+n(p[k]),0),cons=sum('consumo'),yieldReal=cons?sum('produccion')/cons:0,yieldTeo=cons?sum('m3Teo')/cons:0;
 const mean=N?valid.reduce((s,p)=>s+(p.yieldReal-p.yieldTeo)*100,0)/N:0;
 return {yieldReal,yieldTeo,desvPp:(yieldReal-yieldTeo)*100,promedioPp:mean,stdPp:N?Math.sqrt(valid.reduce((s,p)=>s+((p.yieldReal-p.yieldTeo)*100-mean)**2,0)/N):0,bajo:valid.filter(p=>p.yieldReal<p.yieldTeo).length,N,brechaM3:sum('produccion')-sum('m3Teo')};
}
export function hourlyCurves(hoy,yieldTeo){let real=0,teorico=0;return [...(hoy.horas||[])].sort((a,b)=>a.h.localeCompare(b.h)).map(p=>({h:p.h,real:real+=n(p.produccion),teorico:teorico+=n(p.consumo)*yieldTeo,trozos:n(p.trozos),trozosPLC:n(p.trozosPLC)}));}
export function cacheKey(day){const str=JSON.stringify([day.productos,day.diametros]);let hash=2166136261;for(let i=0;i<str.length;i++)hash=Math.imul(hash^str.charCodeAt(i),16777619);return `${MODEL_VERSION}:${day.f}:${hash>>>0}`;}

export const DEFAULT_TURNO={inicio:'08:00',fin:'16:30',colacion:['12:00','13:00']};
export const minuteOf=s=>{const a=String(s).split(':').map(Number);return a[0]*60+a[1];};
export function productiveMinutes(a,b,turno=DEFAULT_TURNO){turno={...DEFAULT_TURNO,...turno};const start=Math.max(a,minuteOf(turno.inicio)),end=Math.min(b,minuteOf(turno.fin));const [c,d]=turno.colacion.map(minuteOf);return Math.max(0,end-start)-Math.max(0,Math.min(end,d)-Math.max(start,c));}
const clockMinute=d=>{d=new Date(d);return d.getHours()*60+d.getMinutes()+d.getSeconds()/60;};
// Referencia PRD: últimos 30 días con trozos, excluyendo hoy.
export function ritmoReferencia(historico=[],turno=DEFAULT_TURNO,fechaHoy){
 const days=historico.filter(d=>n(d.trozos)>0&&(!fechaHoy||d.f!==fechaHoy)).sort((a,b)=>String(b.f).localeCompare(String(a.f))).slice(0,30),horas=productiveMinutes(0,1440,turno)/60;
 return days.length&&horas?days.reduce((s,d)=>s+n(d.trozos),0)/(days.length*horas):0;
}
export function diametroConsumido(diametros=[]){
 const grupos=new Map();let trozos=0,suma=0;
 for(const p of diametros){const d=n(p.d),cantidad=n(p.trozos),largo=n(p.largo);if(d<=0||cantidad<=0)continue;
  trozos+=cantidad;suma+=d*cantidad;
  const g=grupos.get(largo)||{largo,trozos:0,suma:0};g.trozos+=cantidad;g.suma+=d*cantidad;grupos.set(largo,g);
 }
 return {medio:trozos?suma/trozos:null,trozos,porLargo:[...grupos.values()].sort((a,b)=>a.largo-b.largo).map(g=>({largo:g.largo,trozos:g.trozos,medio:g.suma/g.trozos}))};
}
export function estadoDatos({ahora,conectado,ultimoContacto,hoyConsultado,intervaloMin=5,error}){
 const age=v=>v==null?Infinity:(new Date(ahora)-new Date(v))/60000;
 const hora=v=>v==null?'—':new Date(v).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 if(!conectado&&age(ultimoContacto)>1)return {nivel:'critico',mensaje:`Sin conexión con el servicio PRD desde las ${hora(ultimoContacto)} (hace ${Math.floor(age(ultimoContacto))} min). Los números pueden estar desactualizados. Revisar que el PC del servicio esté encendido`,desde:ultimoContacto};
 if(conectado&&age(hoyConsultado)>Math.max(10,2.5*n(intervaloMin)))return {nivel:'critico',mensaje:`El PRD no se actualiza desde las ${hora(hoyConsultado)} (hace ${Math.floor(age(hoyConsultado))} min)${error?' · '+error:''}`,desde:hoyConsultado};
 return {nivel:'ok',mensaje:'',desde:null};
}
export function liveToday(hoy,{yieldTeo=0,porEscuadria=[]}={}){
 const trozos=n(hoy.trozos),consumo=n(hoy.consumo),m3Teo=consumo*yieldTeo,m3Real=n(hoy.produccion),difM3=m3Real-m3Teo,paqueteM3=n(hoy.tickets)>0?m3Real/n(hoy.tickets):3.5,tol=Math.max(paqueteM3,.02*m3Teo);
 return {trozos,consumo,m3Teo,m3Real,difM3,difPct:m3Teo?100*difM3/m3Teo:0,rendReal:consumo>0?m3Real/consumo:0,rendTeo:yieldTeo,paqueteM3,difPaquetes:paqueteM3?difM3/paqueteM3:0,
  diametro:diametroConsumido(hoy.diametros),porEscuadria:porEscuadria.map(p=>({...p,m3Teo:consumo*p.frac})),
  semaforo:trozos<30||consumo<=0?'espera':difM3>tol?'sobre':difM3>=-tol?'bien':difM3>=-2*tol?'atento':'bajo',
  curvas:hourlyCurves(hoy,yieldTeo).map(p=>({h:p.h,real:p.real,teo:p.teorico,trozos:p.trozos}))};
}
export function ritmo(hoy,historico=[],turno=DEFAULT_TURNO,ahora=new Date(),{yieldTeo=0}={}){
 turno={...DEFAULT_TURNO,...turno};
 const t=clockMinute(ahora),elapsed=productiveMinutes(0,t,turno)/60,remaining=productiveMinutes(t,1440,turno)/60,ritmoDia=elapsed?n(hoy.trozos)/elapsed:0,h=Math.floor(t/60),hm=productiveMinutes(h*60,t,turno),hora=(hoy.horas||[]).find(p=>Math.floor(minuteOf(p.h)/60)===h);
 // Cada total del PRD se proyecta a su propio ritmo por hora productiva.
 // El PRD registra el consumo por lotes: mientras no haya, los trozos y lo esperado no se proyectan (no son cero).
 const sinConsumo=n(hoy.consumo)<=0,escala=elapsed>=.5?(elapsed+remaining)/elapsed:null,consumoProy=escala===null||sinConsumo?null:n(hoy.consumo)*escala;
 return {ritmoDia,ritmoHora:hm?n(hora?.trozos)*60/hm:0,referencia:ritmoReferencia(historico,turno,hoy.f),horasTranscurridas:elapsed,horasRestantes:remaining,
  sinConsumo,trozosProy:escala===null||sinConsumo?null:n(hoy.trozos)*escala,consumoProy,m3TeoProy:consumoProy===null?null:consumoProy*yieldTeo,m3RealProy:escala===null?null:n(hoy.produccion)*escala};
}
const diaLocal=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Feriados nacionales de Chile, con los que se trasladan por ley (no incluye elecciones ni feriados regionales).
export function feriadosChile(y){
 const f=(m,d)=>diaLocal(new Date(y,m-1,d)),dow=(m,d)=>new Date(y,m-1,d).getDay(),q=Math.floor;
 const a=y%19,b=q(y/100),c=y%100,h=(19*a+b-q(b/4)-q((b-q((b+8)/25)+1)/3)+15)%30,l=(32+2*(b%4)+2*q(c/4)-h-c%4)%7,k=h+l-7*q((a+11*h+22*l)/451)+114,pm=q(k/31),pd=k%31+1;
 const alLunes=(m,d)=>{const w=dow(m,d);return f(m,w>=2&&w<=4?d-w+1:w===5?d+3:d);},ig=dow(10,31);
 return new Set([f(1,1),...(dow(1,2)===1?[f(1,2)]:[]),f(pm,pd-2),f(pm,pd-1),f(5,1),f(5,21),f(6,y%4<2?20:21),alLunes(6,29),f(7,16),f(8,15),...([1,5].includes(dow(9,17))?[f(9,17)]:[]),f(9,18),f(9,19),...(dow(9,20)===5?[f(9,20)]:[]),alLunes(10,12),f(10,ig===2?27:ig===3?33:31),f(11,1),f(12,8),f(12,25)]);
}
// Proyección del mes = producido a la fecha + promedio por día × días hábiles que faltan (hoy cuenta por lo que le queda al turno).
// El promedio divide por días hábiles transcurridos, no por días con datos: el PRD a veces carga varios días juntos en uno.
export function proyeccionMes(historico=[],hoy=null,turno=DEFAULT_TURNO,ahora=new Date()){
 const y=ahora.getFullYear(),m=ahora.getMonth(),d=ahora.getDate(),fechaHoy=diaLocal(ahora),feriados=new Set([y-1,y].flatMap(a=>[...feriadosChile(a)]));
 const porDia=new Map(historico.map(p=>[p.f,n(p.produccion)]));if(hoy?.f)porDia.set(hoy.f,n(hoy.produccion));
 const habil=x=>x.getDay()%6!==0&&!feriados.has(diaLocal(x)),primero=[...porDia.keys()].sort()[0];
 // Sábados, domingos y feriados solo cuentan si hubo producción.
 const tramo=desde=>{let m3=0,dias=0;for(let i=desde;i<d;i++){const x=new Date(y,m,i),f=diaLocal(x),p=porDia.get(f)||0;if(f>=primero&&(p>0||habil(x))){m3+=p;dias++;}}return {m3,dias};};
 const mes=tramo(1),anterior=mes.dias<3,base=anterior?tramo(d-30):mes,promedio=base.m3>0?base.m3/base.dias:null;
 let diasRestantes=0;for(let i=d+1;i<=new Date(y,m+1,0).getDate();i++)if(habil(new Date(y,m,i)))diasRestantes++;
 const producidoHoy=porDia.get(fechaHoy)||0,acumulado=mes.m3+producidoHoy,quedaHoy=producidoHoy>0||habil(ahora)?productiveMinutes(clockMinute(ahora),1440,turno)/productiveMinutes(0,1440,turno):0;
 return {mes:ahora.toLocaleDateString('es-CL',{month:'long'}),acumulado,promedio,anterior,diasRestantes,total:promedio===null?null:acumulado+promedio*(diasRestantes+quedaHoy)};
}
export function detectStops(samples=[],turno=DEFAULT_TURNO,ahora=new Date(),umbralMin=10){turno={...DEFAULT_TURNO,...turno};const now=new Date(ahora),day=now.toDateString(),rows=samples.map(p=>({...p,date:new Date(p.t)})).filter(p=>p.date.toDateString()===day&&p.date<=now).sort((a,b)=>a.date-b.date),paradas=[];let start=null,last=null;const flush=()=>{if(start&&last){const min=productiveMinutes(clockMinute(start.date),clockMinute(last.date),turno);if(min>=umbralMin)paradas.push({desde:start.t,hasta:last.t,min});}start=null;};for(const p of rows){const t=clockMinute(p.date);if(t<minuteOf(turno.inicio)||t>minuteOf(turno.fin)){flush();last=null;continue;}if(last&&(p.date-last.date)/60000<=15&&n(p.valor)<=n(last.valor)){start??=last;}else flush();last=p;}flush();const final=paradas.at(-1),detenida=!!(final&&last&&final.hasta===last.t&&(now-last.date)/60000<=6&&clockMinute(now)<=minuteOf(turno.fin));return {detenida,desde:detenida?final.desde:null,minutosActual:detenida?final.min:0,totalMin:paradas.reduce((s,p)=>s+p.min,0),paradas};}
export function productionByEscuadria(productos=[]){const groups=new Map();for(const p of productos){const d=parseEscuadria(p.esc);if(!d)continue;const esc=`${d.espesor}×${d.ancho}`,g=groups.get(esc)||{esc,m3:0,piezas:0,paq:0};g.m3+=n(p.m3);g.piezas+=n(p.piezas);g.paq+=n(p.paq??p.paquetes);groups.set(esc,g);}return [...groups.values()].sort((a,b)=>b.m3-a.m3);}
// Solo días 100 % de esa escuadría: los días mixtos mezclan rendimientos de otros programas.
export function sameProgramStats(points,labelPrincipal,nDays=5){const key=p=>{const a=[...(p.programs||[])].sort((a,b)=>b.weight-a.weight)[0];return a?`${a.x1}×${a.y1}`:String(p.label||'').split(' ')[0];};const dias=[...points].filter(p=>!p.mixto&&(p.programs||[]).length<2&&key(p)===labelPrincipal&&n(p.consumo)>0).sort((a,b)=>String(b.f).localeCompare(String(a.f))).slice(0,nDays),cons=dias.reduce((s,p)=>s+n(p.consumo),0);return {yieldReal:cons?dias.reduce((s,p)=>s+n(p.yieldReal)*n(p.consumo),0)/cons:0,yieldTeo:cons?dias.reduce((s,p)=>s+n(p.yieldTeo)*n(p.consumo),0)/cons:0,dias};}

// Mínimos cuadrados sobre pares numéricos finitos, sin alterar la entrada.
export function regresion(pares=[]){
 const valid=pares.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])),n=valid.length;if(n<3)return null;
 const mx=valid.reduce((s,p)=>s+p[0],0)/n,my=valid.reduce((s,p)=>s+p[1],0)/n;
 let xx=0,yy=0,xy=0;for(const [x,y] of valid){xx+=(x-mx)**2;yy+=(y-my)**2;xy+=(x-mx)*(y-my);}
 if(!valid.some(p=>p[0]!==valid[0][0])||!valid.some(p=>p[1]!==valid[0][1])||!(xx>0&&yy>0))return null;
 const pendiente=xy/xx,intercepto=my-pendiente*mx,r2=Math.max(0,Math.min(1,1-valid.reduce((s,[x,y])=>s+(y-(intercepto+pendiente*x))**2,0)/yy));
 return [pendiente,intercepto,r2].every(Number.isFinite)?{n,pendiente,intercepto,r2}:null;
}
