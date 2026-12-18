import test from 'node:test';import assert from 'node:assert/strict';import {parseRows,resultFromFields,reportRows,counts,queryWithOppositeSex} from '../src/core.js';
test('lee columnas reales, omite filas vacías, incompletas y repetidas',()=>{const r=parseRows([['NOMBRES','DOCUMENTO','SEXO','EDAD'],['Prueba',123,'M',0],['Prueba',123,'M',0],['Otro','12.345','F',21],['Inválido',null,'F',30],[]]);assert.equal(r.patients.length,2);assert.equal(r.duplicates,1);assert.equal(r.invalid,1);assert.equal(r.blank,1);assert.equal(r.patients[0].age,0);assert.equal(r.patients[1].document,'12345');});
test('extrae resultado conservando número de afiliado como texto y edad original',()=>{const r=resultFromFields([['Nombre:','PACIENTE PRUEBA'],['Número de documento:','123'],['Estado afiliatorio:','ACTIVO'],['Fecha Cese:','31/12/2027'],['Número de afiliado:','001234567890']],{document:'123',age:22});assert.deepEqual(r,['PACIENTE PRUEBA','123',22,'001234567890','31/12/2027','ACTIVO']);});
test('rechaza documento incorrecto',()=>assert.throws(()=>resultFromFields([['Número de documento:','456']],{document:'123',age:20}),/no coincide/));
test('reporte excluye ausentes, errores y pendientes',()=>{const j={patients:[{status:'found',result:['A']},{status:'not_found'},{status:'error'},{status:'pending'}]};assert.deepEqual(reportRows(j),[['A']]);assert.deepEqual(counts(j),{total:4,found:1,notFound:1,error:1,pending:1,processed:3});});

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
