import ExcelJS from 'exceljs';
import {HEADERS,CONSULTED_HEADERS,parseRows,reportSheets,normalize,cellValue} from './core.js';
export async function readExcel(buffer) {
  const workbook=new ExcelJS.Workbook(); await workbook.xlsx.load(buffer);
  const sheet=workbook.worksheets.find(s=>{
    const h=s.getRow(1).values.slice(1).map(v=>normalize(cellValue(v)));
    return ['DOCUMENTO','SEXO','EDAD'].every(x=>h.includes(x));
  });
  if(!sheet) throw new Error('No se encontró una hoja con DOCUMENTO, SEXO y EDAD en la primera fila.');
  if(sheet.rowCount>50000) throw new Error('El archivo supera el límite de 50.000 filas.');
  const rows=[]; for(let n=1;n<=sheet.rowCount;n++) rows.push(sheet.getRow(n).values.slice(1));
  return {...parseRows(rows),sheet:sheet.name};
}
export async function createReport(job, now = new Date()) {
  const workbook=new ExcelJS.Workbook();
  for(const [name,rows] of Object.entries(reportSheets(job,now))) {
    const s=workbook.addWorksheet(name);
    const consulted=name==='consultados';
    const headers=consulted?CONSULTED_HEADERS:HEADERS;
    const widths=consulted?[40,18,12,12,18]:[40,18,12,12,25,18,23];
    s.columns=headers.map((header,i)=>({header,width:widths[i]}));
    for(const row of rows) s.addRow(row);
    s.views=[{state:'frozen',ySplit:1}];
    const lastColumn=String.fromCharCode(64+headers.length);
    s.autoFilter={from:'A1',to:`${lastColumn}${Math.max(1,s.rowCount)}`};
    s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
    s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF245C87'}};
    s.getColumn(2).numFmt='@';
    if(consulted) s.getColumn(5).numFmt='dd/mm/yyyy';
    else {s.getColumn(5).numFmt='@';s.getColumn(6).numFmt='@';}
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
