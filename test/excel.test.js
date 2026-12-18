import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {readExcel,createReport} from '../src/excel.js';
import {HEADERS,CONSULTED_HEADERS} from '../src/core.js';

test('genera y vuelve a leer un XLSX con seis hojas, encabezados y formatos correctos', async ()=>{
  const input=new ExcelJS.Workbook();
  const source=input.addWorksheet('Origen');
  source.addRows([
    ['NOMBRE','DOCUMENTO','EDAD','SEXO'],
    ['Nombre de origen','00123',22,'M'],
    ['Ausente','00456',31,'F'],
    ['Inactivo','00789',45,'M'],
    ['Pendiente','00999',50,'F']
  ]);
  const job=await readExcel(await input.xlsx.writeBuffer());
  const [active,absent,inactive]=job.patients;
  Object.assign(active,{status:'found',result:['Nombre IOMA','00123',22,'A00123','31/12/2027','ACTIVO'],resultSex:'F'});
  absent.status='not_found';
  Object.assign(inactive,{status:'found',result:['Inactivo','00789',45,'000123','','INACTIVO']});
  const output=new ExcelJS.Workbook();
  await output.xlsx.load(await createReport(job,new Date(2026,11,18,13)));
  assert.deepEqual(output.worksheets.map(s=>s.name),['consultados','inactivos','activos','vol','col','obl']);
  for(const sheet of output.worksheets){
    assert.deepEqual(sheet.getRow(1).values.slice(1),sheet.name==='consultados'?CONSULTED_HEADERS:HEADERS);
    assert.equal(sheet.getColumn(2).numFmt,'@');
    if(sheet.name!=='consultados'){
      assert.equal(sheet.getColumn(5).numFmt,'@');
      assert.equal(sheet.getColumn(6).numFmt,'@');
    }
  }
  const consulted=output.getWorksheet('consultados');
  assert.equal(consulted.rowCount,4);
  assert.deepEqual(consulted.getRow(2).values.slice(1),['Nombre de origen','00123',22,'M',new Date('2026-12-18T00:00:00Z')]);
  assert.deepEqual(consulted.getRow(3).values.slice(1),['Ausente','00456',31,'F',new Date('2026-12-18T00:00:00Z')]);
  assert.equal(consulted.getColumn(5).numFmt,'dd/mm/yyyy');
  const activeRow=['Nombre IOMA','00123','F',22,'A00123','31/12/2027','ACTIVO'];
  assert.deepEqual(output.getWorksheet('activos').getRow(2).values.slice(1),activeRow);
  assert.deepEqual(output.getWorksheet('vol').getRow(2).values.slice(1),activeRow);
  assert.equal(output.getWorksheet('inactivos').getCell('E2').value,'000123');
  assert.equal(output.getWorksheet('col').rowCount,1);
  assert.equal(output.getWorksheet('obl').rowCount,1);
});
