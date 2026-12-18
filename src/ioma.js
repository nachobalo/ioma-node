import { chromium } from 'playwright';
import { URL, resultFromFields, queryWithOppositeSex } from './core.js';
export const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const timeout=Math.max(5000,Number(process.env.IOMA_TIMEOUT_MS)||30000);
export async function openBrowser(headless) {
  const browser=await chromium.launch({headless});
  try {
    const context=await browser.newContext();
    const page=await context.newPage();
    page.setDefaultTimeout(timeout);
    return {browser,page};
  } catch(e) { await browser.close().catch(()=>{}); throw e; }
}
export async function queryPatient(page,patient,doubleSearch=true) {
  return queryWithOppositeSex(patient, async candidate => {
    if (candidate.sex !== patient.sex) {
      await sleep(Math.max(1000,Number(process.env.IOMA_DELAY_MS)||1200));
    }
    const result=await queryPatientOnce(page,candidate);
    if(result!==null) patient.resultSex=candidate.sex;
    return result;
  },doubleSearch);
}
async function queryPatientOnce(page,patient) {
  const response=await page.goto(URL,{waitUntil:'domcontentloaded',timeout});
  if(response && response.status()>=400) throw new Error(`IOMA respondió HTTP ${response.status()}.`);
  const login=page.locator('input#userName');
  const sex=page.locator('#sexo'), document=page.locator('#documento');
  await page.locator('input#userName:visible, #sexo:visible, #documento:visible').first().waitFor({state:'visible',timeout});
  if(await login.isVisible()) {
    await login.fill(process.env.IOMA_USERNAME);
    await page.locator('input#password').fill(process.env.IOMA_PASSWORD);
    await page.locator('#botonLogin').click();
    try { await sex.waitFor({state:'visible',timeout}); }
    catch { const error=new Error('No se pudo iniciar sesión en IOMA. Revisa las credenciales o la disponibilidad del sitio.'); error.login=true; throw error; }
  }
  await sex.waitFor({state:'visible',timeout});
  await document.waitFor({state:'visible',timeout});
  await sex.selectOption({label:patient.sex==='M'?'Masculino':'Femenino'});
  await document.fill(patient.document);
  await page.locator('#buscarAfiliado').click();
  // Un único observador espera ambas respuestas; no hay esperas secuenciales.
  const handle=await page.waitForFunction(readQueryResponse,null,{timeout});
  try {
    const value=await handle.jsonValue();
    if(value.type==='not_found') return null;
    if(value.cards.length!==1) throw new Error('La consulta devolvió varias fichas; no se eligió una automáticamente.');
    return resultFromFields(value.cards[0],patient);
  } finally { await handle.dispose(); }
}

// Se ejecuta dentro de Chromium, no en Node.js.
function readQueryResponse() {
    const visible=e=>!!(e && e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
    // El aviso puede estar en un contenedor visible aunque haya otros #msj-ok ocultos.
    const normalizeText=text=>String(text??'').normalize('NFD')
      .replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
    const absent='el afiliado no se encuentra en el padron de afiliados';
    for(const warning of document.querySelectorAll('.alert.alert-warning, [id="msj-ok"]')) {
      if(visible(warning) && normalizeText(warning.innerText).includes(absent)) {
        return {type:'not_found'};
      }
    }
    const cards=Array.from(document.querySelectorAll('.card-body')).filter(visible).map(card=>{
      return [...card.querySelectorAll('strong')].filter(visible).map(label=>{
        const parent=label.parentElement;
        const copy=parent.cloneNode(true);
        copy.querySelector('strong')?.remove();
        return [label.textContent.trim(),copy.textContent.trim()];
      });
    }).filter(fields=>fields.some(([label])=>/n[uú]mero de documento\s*:/i.test(label)) && fields.some(([label])=>/estado afiliatorio\s*:/i.test(label)));
    if(cards.length) return {type:'found',cards};
    return false;
}
