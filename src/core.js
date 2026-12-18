export const URL = 'https://sistemas.ioma.gba.gov.ar/ConsultaAfiliado/';
export const HEADERS = ['NOMBRE','DOCUMENTO','SEXO','EDAD','NUMERO DE AFILIADO','CESE','ESTADO'];
export const CONSULTED_HEADERS = ['NOMBRE','DOCUMENTO','EDAD','SEXO','CONSULTA'];
export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
export function cellValue(v) {
  if (v && typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map(x => x.text).join('');
    if ('text' in v) return v.text;
  }
  return v;
}
export function documentNumber(v) {
  const text = String(cellValue(v) ?? '').trim().replace(/[.\s]/g,'');
  return /^\d{1,12}$/.test(text) ? text : '';
}
export function parseRows(rows) {
  const headers = rows[0]?.map(v=>normalize(cellValue(v))) ?? [];
  const columns = ['DOCUMENTO','SEXO','EDAD'].map(h=>headers.indexOf(h));
  if (columns.includes(-1)) throw new Error('La primera fila debe contener DOCUMENTO, SEXO y EDAD.');
  const nameColumn = ['NOMBRE','NOMBRES','APELLIDO Y NOMBRE','APELLIDO Y NOMBRES','APELLIDO NOMBRE','NOMBRE Y APELLIDO','NOMBRES Y APELLIDOS'].map(h=>headers.indexOf(h)).find(i=>i>=0);
  const patients = [], seen = new Set();
  let invalid=0, duplicates=0, blank=0;
  for (let i=1;i<rows.length;i++) {
    const row=rows[i];
    if (!row.some(v=>String(cellValue(v)??'').trim()!=='')) { blank++; continue; }
    const [d,s,a]=columns.map(c=>cellValue(row[c]));
    const document=documentNumber(d), sex=normalize(s), age=Number(a);
    if (!document || !['M','F'].includes(sex) || a==null || String(a).trim()==='' || !Number.isInteger(age) || age<0 || age>130) { invalid++; continue; }
    const key=`${document}:${sex}`;
    if(seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    const name= nameColumn===undefined ? '' : String(cellValue(row[nameColumn])??'').trim();
    patients.push({name,document,sex,age,row:i+1,status:'pending',attempts:0,result:null,error:null});
  }
  return {patients,invalid,duplicates,blank};
}
export function counts(job) {
  const c={total:job.patients.length,found:0,notFound:0,error:0,pending:0};
  for(const p of job.patients) c[p.status==='not_found'?'notFound':p.status]++;
  return {...c,processed:c.found+c.notFound+c.error};
}
export function resultFromFields(fields,patient) {
  const map=new Map(fields.map(([k,v])=>[normalize(k).replace(/\s*:\s*$/,''),String(v??'').trim()]));
  const get=k=>map.get(k)??'';
  const name=get('NOMBRE'), document=get('NUMERO DE DOCUMENTO'), affiliate=get('NUMERO DE AFILIADO'), state=get('ESTADO AFILIATORIO'), end=get('FECHA CESE');
  if (!document || documentNumber(document)!==patient.document) throw new Error('El documento devuelto no coincide con el consultado.');
  if (!name || !state || !map.has('NUMERO DE AFILIADO') || !map.has('FECHA CESE')) throw new Error('La respuesta no contiene todos los campos esperados.');
  return [name,documentNumber(document),patient.age,affiliate,end,state];
}
// Solo repetir ante una ausencia explícita; los errores se propagan al flujo de reintentos.
export async function queryWithOppositeSex(patient, query, enabled = true) {
  const result = await query(patient);
  if (!enabled || result !== null) return result;
  const oppositeSex = patient.sex === 'M' ? 'F' : 'M';
  return query({...patient, sex: oppositeSex});
}
// Usar la fecha local de generación, a medianoche UTC para que Excel conserve el día.
export function reportSheets(job, now = new Date()) {
  const date = new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));
  const sheets={consultados:[],inactivos:[],activos:[],vol:[],col:[],obl:[]};
  for(const p of job.patients) {
    // Los pendientes y los errores técnicos todavía no tienen una respuesta definitiva.
    if(p.status!=='found' && p.status!=='not_found') continue;
    const found=p.status==='found';
    const name=found ? p.result[0] : (p.name??'');
    const sex=found ? (p.resultSex??p.sex) : p.sex;
    sheets.consultados.push([p.name||name,p.document,p.age,p.sex,date]);
    if(!found) continue;
    // El resultado persistido conserva sus seis campos originales.
    const [resultName,document,age,affiliate,end,state]=p.result;
    const row=[resultName,document,sex,age,affiliate,end,state];
    if(normalize(state)!=='ACTIVO') {
      sheets.inactivos.push(row);
      continue;
    }
    sheets.activos.push(row);
    const prefix=normalize(affiliate).charAt(0);
    const category=['A','B'].includes(prefix)?'vol':['J','K'].includes(prefix)?'col':'obl';
    sheets[category].push(row);
  }
  return sheets;
}
