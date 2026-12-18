const $=id=>document.getElementById(id); let state=null,busy=false,refreshing=false,initialized=false;
const controls=['load','start','stop','retry','download','clear'];
function showError(message){$('alert').textContent=message;$('alert').hidden=false;}
async function api(url,options={}){const r=await fetch(url,{cache:'no-store',...options});const v=await r.json();if(!r.ok)throw new Error(v.error||'Error de solicitud');return v;}
function render(s){state=s;const j=s.job,c=j?.counts||{};
  $('config').hidden=s.configured;
  $('fileInfo').textContent=j?`${j.name} · Hoja: ${j.sheet} · ${c.total} pacientes válidos · ${j.invalid} filas incompletas o inválidas · ${j.duplicates} duplicadas omitidas`:'Ningún archivo cargado.';
  $('message').textContent=j?.message||'Esperando archivo.';
  if(!initialized&&j){document.querySelector(`input[name="mode"][value="${j.headless?'headless':'visible'}"]`).checked=true;}
  if(!initialized||s.running) $('doubleSearch').checked=j?.doubleSearch!==false;
  initialized=true;
  for(const key of ['total','processed','found','notFound','error','pending']) $(key).textContent=c[key]||0;
  $('progress').max=c.total||1;$('progress').value=c.processed||0;$('percent').textContent=`${c.total?Math.round(c.processed/c.total*100):0}%`;
  $('load').disabled=busy||s.running;$('file').disabled=busy||s.running;
  $('start').disabled=busy||s.running||!s.configured||!c.pending;$('start').textContent=c.processed||j?.phase==='paused'?'Reanudar procesamiento':'Iniciar procesamiento';
  $('stop').disabled=busy||!s.running||s.stopRequested;$('retry').disabled=busy||s.running||!c.error;$('download').disabled=!j;$('clear').disabled=busy||s.running||!j;
  document.querySelectorAll('input[name="mode"]').forEach(el=>el.disabled=s.running||busy);
  $('doubleSearch').disabled=s.running||busy;
  $('errors').hidden=!j?.errors?.length;
  const tbody=$('errorRows');tbody.replaceChildren();for(const error of j?.errors||[]){const tr=document.createElement('tr');for(const v of [error.row,error.document,error.attempts,error.error]){const td=document.createElement('td');td.textContent=v;tr.append(td);}tbody.append(tr);}
}
async function action(fn){if(busy)return;busy=true;$('alert').hidden=true;if(state)render(state);try{render(await fn());}catch(e){showError(e.message);}finally{busy=false;if(state)render(state);}}
async function refresh(){if(busy||refreshing)return;refreshing=true;try{const s=await api('/api/status');if(!busy)render(s);}catch{showError('No se pudo conectar con el servidor local.');}finally{refreshing=false;}}
$('upload').addEventListener('submit',e=>{e.preventDefault();const file=$('file').files[0];if(!file)return;if(state?.job&&!confirm('Cargar otro archivo reemplazará el trabajo local actual. ¿Continuar?'))return;const fd=new FormData();fd.append('file',file);void action(()=>api('/api/upload',{method:'POST',body:fd}));});
$('start').addEventListener('click',()=>action(()=>api('/api/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({headless:document.querySelector('input[name="mode"]:checked').value==='headless',doubleSearch:$('doubleSearch').checked})})));
$('stop').addEventListener('click',()=>action(()=>api('/api/stop',{method:'POST'})));
$('retry').addEventListener('click',()=>action(()=>api('/api/retry',{method:'POST'})));
$('download').addEventListener('click',()=>{window.location.href='/api/download';});
$('clear').addEventListener('click',()=>{if(confirm('¿Eliminar los resultados y la cola guardados en esta computadora?'))void action(()=>api('/api/job',{method:'DELETE'}));});
void refresh();setInterval(refresh,1000);
