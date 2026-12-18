import test from 'node:test';import assert from 'node:assert/strict';import {parseRows,resultFromFields,reportSheets,counts,queryWithOppositeSex} from '../src/core.js';
test('lee columnas reales, omite filas vacías, incompletas y repetidas',()=>{const r=parseRows([['NOMBRES','DOCUMENTO','SEXO','EDAD'],['Prueba',123,'M',0],['Prueba',123,'M',0],['Otro','12.345','F',21],['Inválido',null,'F',30],[]]);assert.equal(r.patients.length,2);assert.equal(r.duplicates,1);assert.equal(r.invalid,1);assert.equal(r.blank,1);assert.equal(r.patients[0].age,0);assert.equal(r.patients[0].name,'Prueba');assert.equal(r.patients[1].document,'12345');});
test('extrae resultado conservando número de afiliado como texto y edad original',()=>{const r=resultFromFields([['Nombre:','PACIENTE PRUEBA'],['Número de documento:','123'],['Estado afiliatorio:','ACTIVO'],['Fecha Cese:','31/12/2027'],['Número de afiliado:','001234567890']],{document:'123',age:22});assert.deepEqual(r,['PACIENTE PRUEBA','123',22,'001234567890','31/12/2027','ACTIVO']);});
test('rechaza documento incorrecto',()=>assert.throws(()=>resultFromFields([['Número de documento:','456']],{document:'123',age:20}),/no coincide/));
test('reporte clasifica activos por prefijo exacto y conserva cada consulta definitiva',()=>{
  const found=(document,affiliate,state,sex='M',resultSex=sex)=>({name:'Origen '+document,document,sex,age:22,status:'found',result:['IOMA '+document,document,22,affiliate,'31/12/2027',state],resultSex});
  const patients=[
    found('001','A012','ACTIVO','M','F'),found('002','b012',' activo '),
    found('003','J01','ACTIVO'),found('004','k01','ACTIVO'),
    found('005','0000123','ACTIVO'),found('006','C123','ACTIVO'),
    found('007','A12','INACTIVO'),found('008','K12','BAJA'),
    {name:'Sin padrón',document:'009',sex:'F',age:31,status:'not_found'},
    {status:'error'},{status:'pending'}];
  const j={patients};
  const sheets=reportSheets(j,new Date(2026,11,18,13));
  const docs=rows=>rows.map(r=>r[1]);
  assert.deepEqual(Object.keys(sheets),['consultados','inactivos','activos','vol','col','obl']);
  assert.deepEqual(docs(sheets.consultados),['001','002','003','004','005','006','007','008','009']);
  assert.deepEqual(docs(sheets.inactivos),['007','008']);
  assert.deepEqual(docs(sheets.activos),['001','002','003','004','005','006']);
  assert.deepEqual(docs(sheets.vol),['001','002']);
  assert.deepEqual(docs(sheets.col),['003','004']);
  assert.deepEqual(docs(sheets.obl),['005','006']);
  assert.deepEqual(sheets.activos[0],['IOMA 001','001','F',22,'A012','31/12/2027','ACTIVO']);
  assert.deepEqual(sheets.consultados[0],['Origen 001','001',22,'M',new Date('2026-12-18T00:00:00Z')]);
  assert.deepEqual(sheets.consultados[8],['Sin padrón','009',31,'F',new Date('2026-12-18T00:00:00Z')]);
  assert.deepEqual(counts(j),{total:11,found:8,notFound:1,error:1,pending:1,processed:10});
});
test('reporte compatible con resultados persistidos anteriores',()=>{
  const sheets=reportSheets({patients:[
    {document:'123',sex:'F',age:30,status:'found',result:['Nombre IOMA','123',30,'00123','','ACTIVO']},
    {document:'456',sex:'M',age:33,status:'not_found'}]});
  assert.deepEqual(sheets.activos[0],['Nombre IOMA','123','F',30,'00123','','ACTIVO']);
  assert.equal(sheets.consultados[0][0],'Nombre IOMA');
  assert.equal(sheets.consultados[1][0],'');
});
test('reporte conserva todas las hojas aunque estén vacías',()=>{
  const sheets=reportSheets({patients:[]});
  assert.equal(Object.keys(sheets).length,6);
  assert.ok(Object.values(sheets).every(rows=>rows.length===0));
});

test('no consulta el sexo opuesto si encuentra al afiliado inicialmente', async ()=>{
  const patient={document:'123',sex:'M',age:22};
  const calls=[];
  const result=['PACIENTE PRUEBA','123',22,'001234567890','','ACTIVO'];
  assert.equal(await queryWithOppositeSex(patient,async p=>{calls.push(p.sex);return result;}),result);
  assert.deepEqual(calls,['M']);
});
for(const [original,opposite] of [['M','F'],['F','M']]){
  test(`consulta ${opposite} si ${original} no figura en el padrón, sin modificar el paciente`,async ()=>{
    const patient={document:'123',sex:original,age:22};
    const calls=[];
    const result=['PACIENTE PRUEBA','123',22,'001234567890','','ACTIVO'];
    assert.equal(await queryWithOppositeSex(patient,async p=>{calls.push({...p});return p.sex===original?null:result;}),result);
    assert.deepEqual(calls,[{document:'123',sex:original,age:22},{document:'123',sex:opposite,age:22}]);
    assert.equal(patient.sex,original);
  });
}
test('solo devuelve ausencia definitiva cuando ambos sexos dan resultado negativo',async ()=>{
  const calls=[];
  assert.equal(await queryWithOppositeSex({document:'123',sex:'F',age:22},async p=>{calls.push(p.sex);return null;}),null);
  assert.deepEqual(calls,['F','M']);
});
test('un error en la primera búsqueda no activa la consulta alternativa',async ()=>{
  const calls=[];
  await assert.rejects(queryWithOppositeSex({document:'123',sex:'M'},async p=>{calls.push(p.sex);throw new Error('Tiempo agotado');}),/Tiempo agotado/);
  assert.deepEqual(calls,['M']);
});
test('un error en la búsqueda alternativa no se clasifica como ausencia definitiva',async ()=>{
  const calls=[];
  await assert.rejects(queryWithOppositeSex({document:'123',sex:'F'},async p=>{calls.push(p.sex);if(p.sex==='F')return null;throw new Error('Tiempo agotado');}),/Tiempo agotado/);
  assert.deepEqual(calls,['F','M']);
});
test('con búsqueda doble desactivada, la ausencia original termina la consulta',async ()=>{
  for(const sex of ['M','F']){
    const calls=[];
    assert.equal(await queryWithOppositeSex({document:'123',sex},async p=>{calls.push(p.sex);return null;},false),null);
    assert.deepEqual(calls,[sex]);
  }
});
test('con búsqueda doble desactivada, conserva los resultados positivos y los errores',async ()=>{
  const patient={document:'123',sex:'M'};
  const result=['PACIENTE PRUEBA'];
  assert.equal(await queryWithOppositeSex(patient,async ()=>result,false),result);
  await assert.rejects(queryWithOppositeSex(patient,async ()=>{throw new Error('Tiempo agotado');},false),/Tiempo agotado/);
});
test('con búsqueda doble activada explícitamente, prueba el sexo opuesto',async ()=>{
  const calls=[];
  const result=['PACIENTE PRUEBA'];
  assert.equal(await queryWithOppositeSex({document:'123',sex:'F'},async p=>{calls.push(p.sex);return p.sex==='F'?null:result;},true),result);
  assert.deepEqual(calls,['F','M']);
});
