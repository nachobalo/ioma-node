# Consulta de afiliados IOMA — versión 1.0.0

Aplicación local para Windows (Node.js + Express + Playwright + ExcelJS).

## Instalación

1. Extrae todos los archivos del ZIP en una carpeta de tu equipo.
2. Instala Node.js 22 o posterior si no está instalado: https://nodejs.org/
3. Ejecuta `INSTALAR.bat`. Descarga las dependencias y Chromium; requiere Internet.
4. Ejecuta `CONFIGURAR.bat` y completa `IOMA_USERNAME` e `IOMA_PASSWORD` en `.env`. Se entrega sin credenciales. Guarda el archivo sin cambiar su extensión.
5. Ejecuta `INICIAR.bat` y abre http://127.0.0.1:3000 en tu navegador. Mantén la ventana de consola abierta. Si cambias PORT, utiliza el nuevo puerto.

También puedes ejecutar los comandos desde PowerShell en esta carpeta:

```powershell
npm install
npx playwright install chromium
npm test
npm start
```

## Uso

- Selecciona el archivo XLSX y pulsa Cargar archivo. La primera fila de una hoja debe contener DOCUMENTO, SEXO y EDAD. Para conservar los nombres de quienes no figuran en el padrón, incluye NOMBRE (también se reconocen NOMBRES y APELLIDO Y NOMBRE, entre otras variantes). Se utiliza la primera hoja que cumpla esta condición; las demás se omiten. Se descartan filas vacías, incompletas o con sexo distinto de M/F, y documentos/sexo duplicados (se conserva la primera fila válida).
- Selecciona Navegador visible (predeterminado) o Navegador invisible. Pulsa Iniciar procesamiento. Se conserva una única sesión Chromium durante el trabajo.
- La aplicación navega a la URL indicada en cada consulta e intento, inicia sesión si el formulario de login está visible y espera los campos de búsqueda. Selecciona sexo por etiqueta, ingresa el documento y busca. Espera el resultado o el mensaje específico de afiliado ausente. Verifica que el documento devuelto coincida con el solicitado. Si hay varias fichas, no elige una automáticamente. La opción «Buscar con el sexo opuesto si no se encuentra al afiliado» está activada de forma predeterminada. Puedes desmarcarla antes de iniciar o reanudar el procesamiento; la selección se guarda con el trabajo al comenzar y no se puede modificar durante la ejecución. Con la opción activada, si IOMA confirma que el afiliado no se encuentra en el padrón, repite la búsqueda una sola vez con el sexo opuesto (M a F o F a M), después de una pausa igual a la configurada entre pacientes. Solo se registra como no encontrado si ambas consultas devuelven una ausencia explícita. Con la opción desactivada, basta una respuesta negativa del sexo original para registrar como no encontrado. El sexo del archivo de origen no se modifica. Se registra aparte el sexo con el que IOMA devuelve el resultado. Los errores técnicos no activan la búsqueda alternativa.
- Los afiliados encontrados se clasifican por estado y prefijo del número de afiliado. Los ausentes confirmados se incluyen únicamente en consultados; los errores no se incorporan al reporte y se identifican por separado en la interfaz. Tres intentos como máximo por ciclo de procesamiento del paciente (cada intento puede incluir dos búsquedas, si la primera confirma ausencia); puedes reprocesar los errores manualmente. Si falla el inicio de sesión repetidamente, se pausa el trabajo. Si se cierra Chromium, se pausa y se puede reanudar. Hay una pausa mínima de 1 segundo entre pacientes.
- Detener permite terminar el intento actual, guardar el avance y cerrar Chromium. Reanudar retoma los pendientes. Después de cerrar o reiniciar el servidor se recupera el trabajo local, salvo el intento que estuviera en curso y no se hubiera guardado. Reprocesar errores los devuelve a pendientes sin repetir los afiliados encontrados ni los ausentes confirmados. Cambiar la opción de búsqueda doble no reprocesa registros ya clasificados como no encontrados, incluso los consultados con la opción desactivada.
- Descargar Excel genera `RESULTADOS_IOMA.xlsx` con seis hojas, incluso cuando alguna no tenga registros: consultados (NOMBRE, DOCUMENTO, EDAD, SEXO, CONSULTA), inactivos, activos, vol, col y obl. Las últimas cinco tienen NOMBRE, DOCUMENTO, SEXO, EDAD, NUMERO DE AFILIADO, CESE y ESTADO. Consultados incluye todas las respuestas definitivas, con los datos originales y la fecha local de generación del Excel; si falta el nombre original de un afiliado encontrado, se utiliza el de IOMA. Los activos se incluyen también en vol (A/B), col (J/K) u obl (otros prefijos). Las hojas de encontrados utilizan el sexo con el cual se encontró al afiliado; para trabajos anteriores se conserva el sexo original, y los nombres de ausentes antiguos que no se guardaron quedan vacíos. DOCUMENTO, NUMERO DE AFILIADO y CESE se guardan como texto. Puedes descargar un resultado parcial en cualquier momento.

## Datos locales

La aplicación solo escucha en 127.0.0.1. No sube el XLSX a ningún servicio externo: solo envía a IOMA las consultas individuales necesarias. El archivo de origen se lee en memoria, y los datos mínimos de la cola y los resultados se guardan en `data/job.json`. Este archivo contiene información personal: protege el acceso a la carpeta y usa Borrar trabajo local cuando ya no lo necesites. El botón no elimina archivos XLSX descargados anteriormente. Cargar otro archivo reemplaza el trabajo anterior (con confirmación). No se incluye el Excel de origen en el ZIP. Usa exclusivamente credenciales y consultas para las que tengas autorización.

## Verificación y límites

Se verificó la sintaxis JavaScript, se ejecutaron las pruebas unitarias y se comprobó la generación y lectura del XLSX con ExcelJS. No se verificó el funcionamiento integrado con Chromium ni con el portal real para este cambio. Los selectores se implementaron a partir del HTML e instrucciones suministrados. Si IOMA cambia los elementos, introduce verificaciones adicionales o no permite la automatización, la aplicación puede detenerse o marcar errores. No intenta eludir controles de acceso.
