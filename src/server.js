import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {counts} from './core.js';
import {readExcel,createReport} from './excel.js';
import {openBrowser,queryPatient,sleep} from './ioma.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=path.join(root,'data'), checkpoint=path.join(data,'job.json');
fs.mkdirSync(data,{recursive:true});
let job=null, running=false, stopRequested=false, uploading=false, current=null, browser=null;
if(fs.existsSync(checkpoint)) {
  try { job=JSON.parse(fs.readFileSync(checkpoint,'utf8')); if(!Array.isArray(job.patients)) throw new Error('Formato inválido'); if(job.phase==='running') job.phase='paused'; }
  catch { console.error('El archivo data/job.json no se pudo leer. Se conserva sin modificar.'); process.exit(1); }
}
function save() {
  if(!job) return;
  const tmp=checkpoint+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(job),{mode:0o600}); fs.renameSync(tmp,checkpoint);
}
function status() {
  const config=Boolean(process.env.IOMA_USERNAME?.trim() && process.env.IOMA_PASSWORD?.trim());
  if(!job) return {configured:config,running:false,job:null};
  return {configured:config,running,stopRequested,current,job:{name:job.name,sheet:job.sheet,invalid:job.invalid,duplicates:job.duplicates,blank:job.blank,phase:job.phase,message:job.message,headless:job.headless,doubleSearch:job.doubleSearch!==false,counts:counts(job),errors:job.patients.filter(p=>p.status==='error').map(p=>({row:p.row,document:p.document,error:p.error,attempts:p.attempts}))}};
}
const cleanError=e=>{
  const msg=String(e?.message||e).split('\n')[0];
  // No registrar parámetros de Playwright ni credenciales.
  if(e?.name==='TimeoutError') return 'Tiempo de espera agotado en IOMA.';
  if(/Target page, context or browser has been closed|Browser has been closed/i.test(msg)) return 'El navegador fue cerrado.';
  if(/net::/i.test(msg)) return 'Error de conexión con IOMA.';
  if(/^(El documento devuelto|La respuesta no contiene|La consulta devolvió|IOMA respondió HTTP|No se pudo iniciar sesión)/.test(msg)) return msg;
  return 'No se pudo completar la consulta. Revisa el navegador y la conexión.';
};
async function run(headless,doubleSearch) {
  running=true; stopRequested=false; job.phase='running'; job.headless=headless; job.doubleSearch=doubleSearch; job.message='Abriendo navegador...';
  let page; let failure=null;
  try {
    save();
    ({browser,page}=await openBrowser(headless));
    const delay=Math.max(1000,Number(process.env.IOMA_DELAY_MS)||1200);
    for(const patient of job.patients) {
      if(stopRequested) break;
      if(patient.status!=='pending') continue;
      let lastError=null, loginFailure=false;
      for(let attempt=1;attempt<=3;attempt++) {
        if(stopRequested) break;
        current={row:patient.row,document:patient.document,attempt}; job.message=`Consultando fila ${patient.row} (intento ${attempt}/3).`;
        patient.attempts=attempt;
        try {
          const result=await queryPatient(page,patient,doubleSearch);
          patient.status=result?'found':'not_found'; patient.result=result; patient.error=null;
          lastError=null; break;
        } catch(e) {
          lastError=cleanError(e); loginFailure=Boolean(e?.login);
          if(!browser.isConnected() || page.isClosed()) { failure='Se cerró el navegador. Puedes reanudar el trabajo.'; break; }
          if(attempt<3 && !stopRequested) await sleep(1500*attempt);
        }
      }
      if(patient.status==='pending' && lastError && !stopRequested && !failure) {
        if(loginFailure) {failure=lastError; break;}
        patient.status='error'; patient.error=lastError;
      }
      save();
      if(failure || stopRequested) break;
      await sleep(delay);
    }
  } catch(e) {
    failure=browser?'Se interrumpió el procesamiento. Verifica el espacio y los permisos de escritura.':'No se pudo abrir Chromium o guardar el estado. Ejecuta INSTALAR.bat y verifica los permisos de la carpeta.';
    console.error(failure);
  } finally {
    if(browser) await browser.close().catch(()=>{});
    browser=null; current=null;
    const c=counts(job); job.phase=c.pending?'paused':'completed';
    job.message=failure || (c.pending?'Procesamiento detenido. Puedes reanudarlo.':`Procesamiento finalizado. ${c.found} afiliados encontrados; ${c.error} errores.`);
    try { save(); } catch { job.message='No se pudo guardar el estado en disco. Descarga los resultados antes de cerrar.'; }
    running=false; stopRequested=false;
  }
}
const app=express(); app.disable('x-powered-by');
app.use((req,res,next)=>{
  const host=req.hostname;
  if(!['localhost','127.0.0.1'].includes(host)) return res.status(403).json({error:'Solo se permite acceso local.'});
  if(req.method!=='GET' && req.method!=='HEAD' && req.get('Origin')) {
    try {const origin=new URL(req.get('Origin')); if(!['localhost','127.0.0.1'].includes(origin.hostname)||origin.port!==String(port)) return res.status(403).json({error:'Origen no permitido.'});}
    catch {return res.status(403).json({error:'Origen no permitido.'});}
  }
  res.set('Cache-Control','no-store'); res.set('X-Content-Type-Options','nosniff');
  res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  next();
});
app.use(express.json({limit:'16kb'}));
app.use(express.static(path.join(root,'public')));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1}});
app.get('/api/status',(req,res)=>res.json(status()));
app.post('/api/upload',upload.single('file'),async(req,res)=>{
  if(running||uploading) return res.status(409).json({error:'Hay un trabajo en curso.'});
  if(!req.file || !/\.xlsx$/i.test(req.file.originalname)) return res.status(400).json({error:'Selecciona un archivo XLSX.'});
  uploading=true;
  try {
    const parsed=await readExcel(req.file.buffer);
    if(!parsed.patients.length) return res.status(400).json({error:'No hay pacientes válidos en el archivo.'});
    const previous=job;
    job={...parsed,name:path.basename(req.file.originalname),phase:'ready',message:'Archivo cargado. Listo para comenzar.',headless:false,doubleSearch:true};
    try {save();} catch(e) {job=previous;throw e;}
    res.json(status());
  } catch(e) {res.status(400).json({error:/^(No se encontró|El archivo supera|La primera fila)/.test(e.message)?e.message:'No se pudo leer o guardar el archivo XLSX.'});}
  finally {uploading=false;}
});
app.post('/api/start',(req,res)=>{
  if(running||uploading) return res.status(409).json({error:'Ya hay una operación en curso.'});
  if(!job||!counts(job).pending) return res.status(400).json({error:'No hay pacientes pendientes.'});
  if(!status().configured) return res.status(400).json({error:'Completa IOMA_USERNAME e IOMA_PASSWORD en .env y reinicia el servidor.'});
  const doubleSearch=typeof req.body?.doubleSearch==='boolean'?req.body.doubleSearch:job.doubleSearch!==false;
  void run(req.body?.headless===true,doubleSearch); res.json(status());
});
app.post('/api/stop',(req,res)=>{if(running){stopRequested=true;job.message='Deteniendo después del intento actual...';}res.json(status());});
app.post('/api/retry',(req,res)=>{
  if(running||uploading||!job) return res.status(409).json({error:'No se puede modificar el trabajo en este momento.'});
  for(const p of job.patients) if(p.status==='error'){p.status='pending';p.error=null;p.attempts=0;}
  job.phase='paused';job.message='Errores devueltos a la cola. Pulsa Reanudar.';save();res.json(status());
});
app.get('/api/download',async(req,res)=>{
  if(!job) return res.status(404).json({error:'No hay resultados.'});
  const buffer=await createReport(job);
  res.attachment('RESULTADOS_IOMA.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buffer);
});
app.delete('/api/job',(req,res)=>{
  if(running||uploading) return res.status(409).json({error:'Detén primero el procesamiento.'});
  fs.rmSync(checkpoint,{force:true});fs.rmSync(checkpoint+'.tmp',{force:true});job=null;res.json(status());
});
app.use((err,req,res,next)=>{console.error('Error de solicitud:',err.code||err.name);if(res.headersSent)return next(err);res.status(err instanceof multer.MulterError?400:500).json({error:err instanceof multer.MulterError?'Archivo demasiado grande o carga inválida.':'No se pudo completar la operación.'});});
const port=Number(process.env.PORT)||3000;
const server=app.listen(port,'127.0.0.1',()=>console.log(`Aplicación disponible en http://127.0.0.1:${port}`));
server.on('error',()=>{console.error('No se pudo iniciar el servidor. Comprueba si el puerto está ocupado.');process.exit(1);});
