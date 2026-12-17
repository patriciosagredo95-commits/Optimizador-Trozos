// Excel del "Detalle por día": archivo .xlsx real, sin librerías ni conexión. Los valores van completos; solo el formato redondea.
import {diametroConsumido} from './analysis.js';

const texto=new TextEncoder(),xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const CRC=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
const crc32=b=>{let c=0xffffffff;for(const x of b)c=CRC[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
// Orden de los estilos en styles.xml (cellXfs): 0 texto, 1 encabezado y luego los formatos de número.
const ESTILO={texto:0,encabezado:1,fecha:2,entero:3,decimal:4,porcentaje:5,diferencia:6};

// ZIP sin compresión: basta para un libro de pocos KB.
function zip(archivos){
 const partes=[],indice=[];let pos=0;
 const bloque=(largo,campos)=>{const v=new DataView(new ArrayBuffer(largo));for(const [i,bytes,valor] of campos)bytes===4?v.setUint32(i,valor,true):v.setUint16(i,valor,true);return new Uint8Array(v.buffer);};
 for(const [nombre,contenido] of archivos){
  const n=texto.encode(nombre),d=texto.encode(contenido),c=crc32(d);
  partes.push(bloque(30,[[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,0x21],[14,4,c],[18,4,d.length],[22,4,d.length],[26,2,n.length]]),n,d);
  indice.push(bloque(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,0x21],[16,4,c],[20,4,d.length],[24,4,d.length],[28,2,n.length],[42,4,pos]]),n);
  pos+=30+n.length+d.length;
 }
 const largoIndice=indice.reduce((s,p)=>s+p.length,0);
 const todo=[...partes,...indice,bloque(22,[[0,4,0x06054b50],[8,2,archivos.length],[10,2,archivos.length],[12,4,largoIndice],[16,4,pos]])];
 const salida=new Uint8Array(todo.reduce((s,p)=>s+p.length,0));let i=0;for(const p of todo){salida.set(p,i);i+=p.length;}
 return salida;
}

/** columnas: [{titulo, ancho, tipo}] (hasta 26) · filas: arreglos de valores; null deja la celda vacía. */
export function libroExcel(hoja,columnas,filas){
 const ref=(c,f)=>String.fromCharCode(65+c)+f,ultima=ref(columnas.length-1,filas.length+1),cabecera='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const celda=(v,c,f,tipo)=>v===null||v===undefined||Number.isNaN(v)?'':typeof v==='number'?`<c r="${ref(c,f)}" s="${ESTILO[tipo]}"><v>${v}</v></c>`:`<c r="${ref(c,f)}" s="${ESTILO[tipo]}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
 const datos=[columnas.map((k,c)=>celda(k.titulo,c,1,'encabezado')),...filas.map((r,i)=>r.map((v,c)=>celda(v,c,i+2,columnas[c].tipo)))].map((r,i)=>`<row r="${i+1}">${r.join('')}</row>`).join('');
 const xf=(fmt,fuente=0,relleno=0,extra='')=>`<xf numFmtId="${fmt}" fontId="${fuente}" fillId="${relleno}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${extra?' applyAlignment="1">'+extra+'</xf>':'/>'}`;
 const centro='<alignment horizontal="center"/>';
 return zip([
  ['[Content_Types].xml',`${cabecera}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
  ['_rels/.rels',`${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml',`${cabecera}<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${xml(hoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels',`${cabecera}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
  ['xl/styles.xml',`${cabecera}<styleSheet xmlns="${ns}"><numFmts count="4"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="165" formatCode="#,##0.0"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="+0.0;\\-0.0;0.0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF234563"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">${xf(0,0,0,centro)}${xf(0,1,2,'<alignment horizontal="center" vertical="center" wrapText="1"/>')}${[164,3,165,166,167].map(f=>xf(f,0,0,centro)).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
  ['xl/worksheets/sheet1.xml',`${cabecera}<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnas.map((k,c)=>`<col min="${c+1}" max="${c+1}" width="${k.ancho}" customWidth="1"/>`).join('')}</cols><sheetData>${datos}</sheetData><autoFilter ref="A1:${ultima}"/></worksheet>`]
 ]);
}

// Excel cuenta los días desde el 30-12-1899; la fecha del PRD es "AAAA-MM-DD".
const fechaExcel=f=>{const t=Date.parse(String(f).slice(0,10)+'T00:00:00Z');return Number.isNaN(t)?null:t/86400000+25569;};
const COLUMNAS=[['Fecha',12,'fecha'],['Programa',34,'texto'],['Trozos',10,'entero'],['Diámetro medio cm',12,'decimal'],['Consumo m³',12,'entero'],['Real m³',11,'entero'],['Esperado m³',12,'entero'],['Real %',10,'porcentaje'],['Esperado %',11,'porcentaje'],['Desviación puntos',12,'diferencia']].map(([titulo,ancho,tipo])=>({titulo,ancho,tipo}));
export function detalleExcel(dias){
 const fechas=dias.map(p=>String(p.f).slice(0,10)).sort();
 return {nombre:`detalle-por-dia-${fechas[0]}-a-${fechas.at(-1)}.xlsx`,
  bytes:libroExcel('Detalle por día',COLUMNAS,dias.map(p=>[fechaExcel(p.f),p.label,p.trozos,diametroConsumido(p.diametros).medio,p.consumo,p.produccion,p.m3Teo,p.yieldReal,p.yieldTeo,p.desvPp*100]))};
}
