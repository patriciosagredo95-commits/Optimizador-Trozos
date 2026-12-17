import {periodStats} from './analysis.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v||0).toLocaleString('es-CL',{maximumFractionDigits:1,minimumFractionDigits:1});
// Etiquetas de datos de los gráficos: m³ enteros; el detalle con decimales queda en el cursor.
const ent=v=>Math.round(v||0).toLocaleString('es-CL');
const min=s=>{const a=s.split(':').map(Number);return a[0]*60+a[1];};
const sgn=v=>(v>0?'+':'')+num(v);
// Escala redonda (1-2-2,5-5 × 10^n) para que los ejes muestren números limpios.
const niceStep=(max,n=4)=>{const raw=Math.max(max,1e-9)/n,p=10**Math.floor(Math.log10(raw)),f=raw/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p;};
const ticks=(max,n=4)=>{const s=niceStep(max,n),top=Math.max(s,Math.ceil(max/s-1e-9)*s);return {s,top,list:Array.from({length:Math.round(top/s)+1},(_,i)=>i*s)};};
export const tickTxt=v=>Math.abs(v-Math.round(v))<1e-9?Math.round(v).toLocaleString('es-CL'):v.toLocaleString('es-CL',{maximumFractionDigits:2});
const title=s=>`<title>${esc(s)}</title>`;
const svg=(s,label,w=720,h=280)=>`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${s}</svg>`;
// Paleta de todos los gráficos (la misma está en :root de styles.css): cada cosa lleva siempre el mismo color.
export const COLOR={real:'#2f6bd8',esperado:'#3f536b',sobre:'#2a9d6f',falta:'#c2413b',guia:'#8a98a9',fondo:'#eef2f7'};
const reloj=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.round(t%60)).padStart(2,'0')}`;
export function accumulated(curves,turno,now,projection,{w:W=1300,h:H=300,fs=13}={}){
 // Márgenes, grosores y etiquetas proporcionales a la letra (fs): en una TV grande el texto crece sin cortarse.
 const L=Math.round(fs*2.6+12),R=Math.round(fs*1.4+6),T0=Math.round(fs*1.9+4),B0=H-Math.round(fs*2.1+8),lw=Math.max(3,fs/5),rp=Math.max(5,fs/2.8);
 const ahoraMin=now.getHours()*60+now.getMinutes(),a=min(turno.inicio),b=min(turno.fin),x=t=>L+(t-a)/(b-a)*(W-L-R),T=ticks(Math.max(1,...curves.flatMap(p=>[p.real,p.teo]),projection.m3RealProy||0,projection.m3TeoProy||0),Math.max(2,Math.min(5,Math.floor((B0-T0)/(fs*1.8))))),max=T.top,y=v=>B0-v/max*(B0-T0);
 const rows=[{h:turno.inicio,real:0,teo:0},...curves.map((p,i)=>({...p,h:reloj(Math.min(b,min(p.h)+60,i===curves.length-1?Math.max(min(p.h)+1,ahoraMin):1e9))}))];
 // Sin consumo registrado no hay esperado: se dibuja solo lo real.
 const conTeo=!projection.sinConsumo,teoTxt=v=>conTeo?num(v)+' m³':'—',ult=rows.at(-1),px=x(min(ult.h)),ancho=txt=>fs*.6*txt.length;
 const grid=T.list.map(v=>`<path class="grid" d="M${L} ${y(v)}H${W-R}"/><text x="${L-8}" y="${y(v)+fs*.35}" text-anchor="end">${tickTxt(v)}</text>`).join('')+`<text x="${L-8}" y="${T0-fs*.75}" text-anchor="end">m³</text>`;
 const xc0=x(min(turno.colacion[0])),xc1=x(min(turno.colacion[1])),colacion=`<rect x="${xc0}" y="${T0}" width="${xc1-xc0}" height="${B0-T0}" fill="${COLOR.fondo}"/>${xc1-xc0>ancho('Colación')?`<text x="${(xc0+xc1)/2}" y="${T0+fs*1.4}" text-anchor="middle">Colación</text>`:''}`;
 const area=`<linearGradient id="area-real" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLOR.real}" stop-opacity=".2"/><stop offset="1" stop-color="${COLOR.real}" stop-opacity=".03"/></linearGradient><path d="M${x(a)} ${B0}L${rows.map(p=>`${x(min(p.h))} ${y(p.real)}`).join('L')}L${px} ${B0}Z" fill="url(#area-real)"/>`;
 // Lo esperado va debajo, delgado y segmentado; lo real encima. Los rótulos se separan: el valor mayor arriba, el menor abajo.
 const mayor=conTeo&&ult.teo>ult.real?'teo':'real',cierre=projection.m3RealProy;
 const series=(conTeo?['teo','real']:['real']).map(k=>{const real=k==='real',color=real?COLOR.real:COLOR.esperado,g=real?lw:lw*.7,py=y(ult[k]),pro=real?cierre:projection.m3TeoProy;
  return `<polyline style="stroke:${color};stroke-width:${g};stroke-linejoin:round;stroke-linecap:round;${real?'':`stroke-dasharray:${g*3} ${g*2.6}`}" points="${rows.map(p=>`${x(min(p.h))},${y(p[k])}`).join(' ')}"/>${pro!=null?`<path d="M${px} ${py}L${x(b)} ${y(pro)}" fill="none" stroke="${color}" stroke-width="${lw*.6}" stroke-linecap="round" stroke-dasharray="${lw*.2} ${lw*2}" opacity=".7"/>`:''}`;}).join('');
 const puntos=(conTeo?['teo','real']:['real']).map(k=>{const py=y(ult[k]),txt=`${k==='real'?'Real':'Esperado'} ${ent(ult[k])}`,arriba=k===mayor,izq=arriba?px-10-ancho(txt)>=L:px+10+ancho(txt)>W-4;
  return `<circle cx="${px}" cy="${py}" r="${rp}" fill="${k==='real'?COLOR.real:COLOR.esperado}" stroke="#fff" stroke-width="2"/><text class="halo rotulo" x="${izq?px-10:px+10}" y="${arriba?Math.max(T0+fs*.4,py-fs*.75):Math.min(B0-fs*.4,py+fs*1.5)}" text-anchor="${izq?'end':'start'}">${txt}</text>`;}).join('');
 // El rótulo del cierre va pegado al punto de lo real: debajo si lo esperado termina más arriba.
 const bajo=conTeo&&projection.m3TeoProy>cierre,fin=cierre!=null&&x(b)-px>fs*(bajo?12:9)?`<circle cx="${x(b)}" cy="${y(cierre)}" r="${rp*.8}" fill="#fff" stroke="${COLOR.real}" stroke-width="2"/><text class="halo rotulo" x="${W-4}" y="${bajo?Math.min(B0-fs*.4,y(cierre)+fs*1.7):y(cierre)-fs*.9}" text-anchor="end">≈ ${ent(cierre)} al cierre</text>`:'';
 const xa=x(ahoraMin),ahora=ahoraMin>=a&&ahoraMin<b?`<path d="M${xa} ${T0}V${B0}" stroke="${COLOR.guia}" stroke-dasharray="3 4"/><text x="${Math.max(L+fs*3.2,Math.min(W-R-fs*3.2,xa))}" y="${T0-fs*.75}" text-anchor="middle">Ahora ${reloj(ahoraMin)}</text>`:'';
 const paso=(W-L-R)/((b-a)/60)<fs*3.6?120:60,horas=Array.from({length:Math.floor((b-a)/paso)+1},(_,i)=>a+i*paso).filter(t=>(b-t)/(b-a)*(W-L-R)>=fs*3.2).concat(b).map(t=>`<text x="${x(t)}" y="${B0+fs*1.65}" text-anchor="middle">${reloj(t)}</text>`).join('');
 const cursores=rows.map((p,i)=>`<g tabindex="0" data-tip="${esc(p.h+' · Real '+num(p.real)+' m³ · Esperado '+teoTxt(p.teo))}" data-curve="${i}"><rect x="${x(min(p.h))-Math.max(12,fs)}" y="${T0}" width="${Math.max(24,fs*2)}" height="${B0-T0}" fill="transparent"/><path class="curve-cursor" d="M${x(min(p.h))} ${T0}V${B0}" stroke="${COLOR.esperado}"/>${title(p.h+' · Real '+num(p.real)+' · Esperado '+teoTxt(p.teo))}</g>`).join('');
 return svg(colacion+grid+area+series+ahora+puntos+fin+horas+cursores,'Producción acumulada: real vs esperado',W,H);}
export function columns(rows,{reference=0,current='',color='#255de0',label='Trozos por hora'}={}){const T=ticks(Math.max(1,reference,...rows.map(p=>p.value)),3),max=T.top,y=v=>235-v/max*200,step=600/Math.max(1,rows.length);return svg(T.list.map(v=>`<path class="grid" d="M45 ${y(v)}H680"/><text x="38" y="${y(v)+4}" text-anchor="end">${tickTxt(v)}</text>`).join('')+rows.map((p,i)=>{const x=55+i*step,w=Math.min(24,step*.7),v=y(p.value),tip=p.label+' · '+num(p.value);return `<g tabindex="0" data-tip="${esc(tip)}"><path d="M${x} 235V${v+4}Q${x} ${v} ${x+4} ${v}H${x+w-4}Q${x+w} ${v} ${x+w} ${v+4}V235Z" fill="${color}" opacity="${p.label===current?.45:1}"/>${title(tip)}<text x="${x+w/2}" y="255" text-anchor="middle">${esc(p.label)}</text>${p.label===current?`<text x="${x+w/2}" y="${v-8}" text-anchor="middle">en curso</text>`:''}</g>`;}).join('')+(reference?`<path d="M45 ${y(reference)}H680" stroke="#8893a0" stroke-dasharray="6 5"/><text x="680" y="${y(reference)-6}" text-anchor="end" class="halo">Referencia ${Math.round(reference)}/h</text>`:''),label);}
export function horizontal(rows,expected=[],sinEsperado='sin esperado del modelo'){
 const groups=new Map(rows.map(p=>[p.esc,{...p}]));
 for(const p of expected){const r=groups.get(p.esc)||{esc:p.esc,m3:0,paq:0,piezas:0};r.m3Teo=p.m3Teo;groups.set(p.esc,r);}
 const all=[...groups.values()].sort((a,b)=>(b.m3Teo||0)-(a.m3Teo||0)||b.m3-a.m3),max=Math.max(1,...all.flatMap(p=>[p.m3,p.m3Teo||0]));
 // Real hasta lo esperado en azul; lo que falta, rayado en rojo; lo que supera lo esperado, en verde. El texto repite el signo (▼/▲).
 const pct=v=>`${Math.max(0,v)/max*100}%`;
 return `<div class="esc-bars">${all.map((p,i)=>{const tiene=p.m3Teo!==undefined,dif=tiene?p.m3-p.m3Teo:0,falta=tiene&&dif<=-.05,sobre=tiene&&dif>=.05,base=tiene?Math.min(p.m3,p.m3Teo):p.m3;
  const barras=`<i class="real${falta||sobre?'':' fin'}" style="width:${pct(base)}"></i>${falta?`<i class="falta" style="left:${pct(p.m3)};width:${pct(-dif)}"></i>`:''}${sobre?`<i class="sobre" style="left:${pct(p.m3Teo)};width:${pct(dif)}"></i>`:''}`;
  // La diferencia se calcula con los m³ ya redondeados, para que la resta cuadre con lo que se lee.
  const d0=tiene?Math.round(p.m3)-Math.round(p.m3Teo):0;
  const delta=d0<0?`<b class="delta falta">▼ faltan ${ent(-d0)} m³</b>`:d0>0?`<b class="delta sobre">▲ ${ent(d0)} m³ más</b>`:tiene?'<b class="delta">≈ lo esperado</b>':`<em>${sinEsperado}</em>`;
  return `<div class="esc-row" style="--expected:${(p.m3Teo||0)/max*100}%" data-rank="${i}"><b>${esc(p.esc)}</b><span>${barras}${tiene?'<em class="expected-mark"></em>':''}</span><small class="esc-m3"><b>${ent(p.m3)}</b>${tiene?' de '+ent(p.m3Teo):''} m³</small><small class="esc-dif">${delta}</small><small class="esc-extra">${p.paq.toLocaleString('es-CL')} ${p.paq===1?'paquete':'paquetes'} · ${p.piezas.toLocaleString('es-CL')} piezas</small></div>`;}).join('')}</div>`;
}
export function divergent(points,{w:W=1100}={}){
 const stats=periodStats(points),head=`<section class="chart-panel"><header class="chart-panel-head"><div><h3>Diferencia por día: real − esperado (puntos)</h3><p>${stats.bajo} de ${stats.N} días bajo lo esperado</p></div><div class="chart-legend"><span><i class="sobre"></i>Sobre lo esperado</span><span><i class="bajo"></i>Bajo lo esperado</span></div></header>`;
 if(!points.length)return head+'<p>Esperando días con consumo y cálculo esperado.</p></section>';
 const vals=points.map(p=>p.desvPp*100),pos=Math.max(0,...vals,stats.desvPp),neg=Math.max(0,...vals.map(v=>-v),-stats.desvPp),s=niceStep(Math.max(pos,neg,.5),2),top=Math.max(s,Math.ceil(pos/s-1e-9)*s),bot=Math.max(s,Math.ceil(neg/s-1e-9)*s);
 // La etiqueta del promedio ocupa un margen propio, fuera de las barras.
 const L=44,R=W-112,T0=22,B0=222,y=v=>T0+(top-v)/(top+bot)*(B0-T0),step=(R-L)/points.length,bw=Math.min(30,step*.62),cada=Math.max(1,Math.ceil(50/step)),max=vals.indexOf(Math.max(...vals)),min=vals.indexOf(Math.min(...vals));
 const fecha=f=>`${String(f).slice(8,10)}-${String(f).slice(5,7)}`;
 const grid=[];for(let v=-bot;v<=top+1e-9;v+=s)grid.push(`<path class="grid" d="M${L} ${y(v)}H${R}"/><text x="${L-10}" y="${y(v)+4.5}" text-anchor="end">${tickTxt(v)}</text>`);
 const bars=points.map((p,i)=>{const d=vals[i],x=L+i*step+(step-bw)/2,y0=y(0),yv=y(d),h=Math.max(1,Math.abs(yv-y0)),r=Math.min(4,h/2,bw/2),tip=`${fecha(p.f)} · ${sgn(d)} puntos (real ${num(p.yieldReal*100)} % · esperado ${num(p.yieldTeo*100)} %)`;
  const path=d>=0?`M${x} ${y0}V${y0-h+r}Q${x} ${y0-h} ${x+r} ${y0-h}H${x+bw-r}Q${x+bw} ${y0-h} ${x+bw} ${y0-h+r}V${y0}Z`:`M${x} ${y0}V${y0+h-r}Q${x} ${y0+h} ${x+r} ${y0+h}H${x+bw-r}Q${x+bw} ${y0+h} ${x+bw} ${y0+h-r}V${y0}Z`;
  return `<g class="bar-pt" tabindex="0" data-tip="${esc(tip)}"><rect x="${L+i*step}" y="${T0}" width="${step}" height="${B0-T0}" fill="transparent"/><path d="${path}" fill="${d>=0?COLOR.sobre:COLOR.falta}"/>${title(tip)}${i===max||i===min?`<text class="halo rotulo" x="${x+bw/2}" y="${d>=0?yv-8:yv+17}" text-anchor="middle">${sgn(d)}</text>`:''}${i%cada===0&& (i===points.length-1||points.length-1-i>=cada)?`<text x="${x+bw/2}" y="${B0+30}" text-anchor="middle">${esc(fecha(p.f))}</text>`:''}</g>`;}).join('');
 const avg=`<path class="average-line" d="M${L} ${y(stats.desvPp)}H${R}" stroke="${COLOR.esperado}" stroke-width="2" stroke-linecap="round" stroke-dasharray="5 5"/><text class="rotulo" x="${R+10}" y="${y(stats.desvPp)+4.5}">Promedio ${sgn(stats.desvPp)}</text>`;
 return head+svg(grid.join('')+`<path d="M${L} ${y(0)}H${R}" stroke="${COLOR.guia}"/>`+bars+avg,'Diferencia real menos esperado por día, en puntos',W,262)+'</section>';
}
export function bindChartTips(root){let tip=root.querySelector('.chart-tip');if(!tip){tip=document.createElement('div');tip.className='chart-tip';tip.setAttribute('role','status');root.append(tip);}root.querySelectorAll('[data-tip]').forEach(el=>{const show=()=>{tip.textContent=el.dataset.tip;tip.hidden=false;const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';tip.style.top=(r.top-h-10>=8?r.top-h-10:r.bottom+10)+'px';};el.onpointerenter=el.onfocus=el.onclick=show;el.onpointerleave=el.onblur=()=>tip.hidden=true;el.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const list=[...el.ownerSVGElement.querySelectorAll('[data-tip]')],i=list.indexOf(el);list[Math.max(0,Math.min(list.length-1,i+(e.key==='ArrowRight'?1:-1)))].focus();}};});tip.hidden=true;}
