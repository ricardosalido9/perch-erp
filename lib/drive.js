// Carpetas y archivos en Drive.
// Estructura:  CARPETA MADRE / Cotizaciones / COT-E1-26 Cliente.pdf
//              CARPETA MADRE / Ventas / E1-26 Cliente / (cotización, CSF, pagos, facturas)
const core = require('./core');
const CFG = require('./config');
const { Readable } = require('stream');

// Carpeta madre de Perch. Se puede sobreescribir con la variable de entorno.
const CARPETA_MADRE = process.env.GOOGLE_DRIVE_PARENT_ID || '1Lh5ax1l8PeofUGJkc24WslcUOiqiOb-j';

// El correo real de esta instalación. Estaba escrito a mano y podía no ser el
// que de verdad se está usando.
function correoCuenta() {
  try {
    if (process.env.GOOGLE_CREDENTIALS) {
      return JSON.parse(process.env.GOOGLE_CREDENTIALS).client_email || 'la cuenta de servicio';
    }
    return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || 'la cuenta de servicio';
  } catch (e) { return 'la cuenta de servicio'; }
}
// Cuál carpeta se está usando de verdad para guardar ventas y cotizaciones
// A qué carpeta se suben los archivos.
//
// Manda la variable GOOGLE_DRIVE_PARENT_ID cuando está puesta: ésa es la que el
// equipo configuró y la que venía funcionando. Al apuntar todo a DRIVE_VENTAS se
// mandaron los archivos a una carpeta que vive en "Mi unidad", donde una cuenta
// de servicio no puede escribir porque no tiene almacenamiento propio.
//
// Se devuelven las dos: si la primera falla por eso, se intenta con la otra en
// vez de dejar al usuario con un error que no puede resolver.
function carpetasEnUso() {
  const lista = [process.env.GOOGLE_DRIVE_PARENT_ID, CFG.ARCHIVOS.DRIVE_VENTAS, CARPETA_MADRE];
  const vistas = {};
  return lista.filter(x => x && !vistas[x] && (vistas[x] = true));
}

// ¿Cuál de las carpetas madre sirve para GUARDAR?
//
// 3 dic. Camila, con la D1-26: *"no me dejó subir carpetas"*. Las carpetas nuevas
// nacían en **Mi unidad** y ahí la cuenta de servicio no puede subir archivos: en
// un Drive personal el dueño del archivo es quien lo sube, y una cuenta de
// servicio no tiene espacio propio. En una unidad compartida el dueño es la
// unidad, y por eso sí funciona.
//
// La lista de arriba está en orden de preferencia —primero la variable de
// entorno, luego el default del config— y ese orden es justo lo que falló:
// cuando `GOOGLE_DRIVE_PARENT_ID` dejó de estar puesta en Vercel, el código se
// fue al respaldo, que es una carpeta de Mi unidad, y todo lo que nació de ahí
// quedó inservible para subir.
//
// Así que el orden deja de decidir: **gana la primera que de verdad esté en una
// unidad compartida**. Si ninguna lo está, se devuelve la primera igual —para no
// cambiar el comportamiento de quien no tenga unidad compartida— pero marcada,
// para poder decirlo en la pantalla en vez de soltar el error de Google.
const _cacheMadre = { v: null, cuando: 0 };
async function carpetaParaGuardar(drive) {
  // Un minuto de memoria: esto se pregunta en cada subida y la respuesta no
  // cambia de un momento a otro.
  if (_cacheMadre.v && Date.now() - _cacheMadre.cuando < 60000) return _cacheMadre.v;
  const lista = carpetasEnUso();
  let primera = null;
  for (const id of lista) {
    let d = null;
    try {
      const r = await drive.files.get({
        fileId: id, fields: 'id, name, driveId, trashed', supportsAllDrives: true
      });
      d = r.data;
    } catch (e) { continue; }          // no existe o no se puede ver: la siguiente
    if (!d || d.trashed) continue;
    if (!primera) primera = { id, nombre: d.name || '', compartida: false };
    if (d.driveId) {
      const r = { id, nombre: d.name || '', compartida: true };
      _cacheMadre.v = r; _cacheMadre.cuando = Date.now();
      return r;
    }
  }
  const r = primera || (lista[0] ? { id: lista[0], nombre: '', compartida: false } : null);
  _cacheMadre.v = r; _cacheMadre.cuando = Date.now();
  return r;
}
function carpetaEnUso() {
  return carpetasEnUso()[0];
}
function limpia(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}
function esCuota(msg) { return /storage quota|quotaExceeded/i.test(String(msg || '')); }

// Traduce los errores típicos de Drive a algo accionable
function explicar(msg) {
  const m = String(msg || '');
  if (/has not been used in project|accessNotConfigured|API has not been used|is disabled/i.test(m)) {
    const url = (m.match(/https:\/\/console\.developers\.google\.com\S*/) || [])[0] || '';
    return {
      causa: 'La API de Google Drive no está habilitada en el proyecto de Google Cloud.',
      arreglo: 'Entra a Google Cloud Console > APIs y servicios > Biblioteca, busca "Google Drive API" y dale Habilitar. ' +
               'Tarda un par de minutos en surtir efecto.' + (url ? ' Enlace directo: ' + url : '')
    };
  }
  if (esCuota(m)) {
    return {
      causa: 'La carpeta está en "Mi unidad". Compartirla no basta: una cuenta de ' +
             'servicio no tiene almacenamiento propio, y el archivo que crea tendría ' +
             'que quedar a su nombre. Por eso Google lo rechaza aunque los permisos ' +
             'estén bien.',
      arreglo: 'Hay que mover la carpeta a una Unidad Compartida. En Drive: crea una ' +
               'Unidad Compartida, arrastra la carpeta ahí, y agrega a ' + correoCuenta() +
               ' como Administrador de contenido. La carpeta que se está usando es ' +
               carpetaEnUso() + '.'
    };
  }
  if (/File not found|notFound|404/i.test(m)) {
    return {
      causa: 'Drive no encuentra la carpeta madre.',
      arreglo: 'Revisa el id de la carpeta (' + carpetaEnUso() + ') y que esté compartida con ' + correoCuenta() + '.'
    };
  }
  if (/insufficient|permission|forbidden|403/i.test(m)) {
    return {
      causa: 'La cuenta de servicio no tiene permiso de escritura en la carpeta.',
      arreglo: 'Comparte la carpeta ' + carpetaEnUso() + ' como Editor con ' + correoCuenta() + '.'
    };
  }
  return { causa: 'Drive devolvió un error.', arreglo: '' };
}

async function buscarCarpeta(drive, padre, nombre) {
  const seguro = String(nombre).replace(/'/g, "\\'");
  const r = await drive.files.list({
    q: "name = '" + seguro + "' and mimeType = 'application/vnd.google-apps.folder' and '" +
       padre + "' in parents and trashed = false",
    fields: 'files(id, name, webViewLink)', pageSize: 1,
    supportsAllDrives: true, includeItemsFromAllDrives: true
  });
  return (r.data.files && r.data.files[0]) || null;
}
async function carpeta(drive, padre, nombre) {
  const n = limpia(nombre);
  const ya = await buscarCarpeta(drive, padre, n);
  if (ya) return ya;
  const nueva = await drive.files.create({
    requestBody: { name: n, mimeType: 'application/vnd.google-apps.folder', parents: [padre] },
    fields: 'id, name, webViewLink', supportsAllDrives: true
  });
  return nueva.data;
}

// Sube (o reemplaza si ya existe uno con el mismo nombre) dentro de una carpeta
async function subir(drive, carpetaId, nombre, mime, buffer) {
  const n = limpia(nombre);
  const seguro = n.replace(/'/g, "\\'");
  const previos = await drive.files.list({
    q: "name = '" + seguro + "' and '" + carpetaId + "' in parents and trashed = false",
    fields: 'files(id)', pageSize: 1, supportsAllDrives: true, includeItemsFromAllDrives: true
  });
  const media = { mimeType: mime, body: Readable.from(buffer) };
  if (previos.data.files && previos.data.files.length) {
    const up = await drive.files.update({
      fileId: previos.data.files[0].id, media,
      fields: 'id, name, webViewLink', supportsAllDrives: true
    });
    return up.data;
  }
  const nuevo = await drive.files.create({
    requestBody: { name: n, parents: [carpetaId] }, media,
    fields: 'id, name, webViewLink', supportsAllDrives: true
  });
  return nuevo.data;
}

const MESES_CARPETA = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
                       'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

// El mes sale del folio, que ya lo trae: MY9-26 es mayo, AG3-26 agosto.
// Si no se puede deducir, se usa el mes de la fecha que se pase, y si tampoco,
// el mes actual.
const PREFIJOS = { E: 1, EN: 1, F: 2, FEB: 2, M: 3, MAR: 3, A: 4, AB: 4, ABR: 4,
                   MY: 5, MAY: 5, J: 6, JUN: 6, JL: 7, JUL: 7, AG: 8, AGO: 8,
                   S: 9, SEP: 9, O: 10, OCT: 10, N: 11, NOV: 11, D: 12, DIC: 12 };
function mesDelFolio(folio, fecha) {
  const m = String(folio || '').trim().toUpperCase().match(/^([A-Z]+)\s*\d/);
  if (m && PREFIJOS[m[1]]) return PREFIJOS[m[1]];
  if (fecha instanceof Date) return fecha.getMonth() + 1;
  return new Date().getMonth() + 1;
}

/**
 * Devuelve la carpeta donde va una venta o cotización.
 * Respeta la estructura que ya usa el equipo en Drive:
 *
 *   CARPETA DE VENTAS / AGOSTO / AG3-26 Ana Maria
 *
 * Una carpeta por mes y dentro una por folio con el nombre del cliente. Si la
 * carpeta del mes o la del folio no existen, se crean; si ya existen, se usan.
 */
async function carpetaDestino(esVenta, folio, cliente, fecha) {
  const drive = core.getDrive();
  const raizVentas = CFG.ARCHIVOS.DRIVE_VENTAS || CARPETA_MADRE;
  if (!esVenta) {
    // Las cotizaciones van todas juntas, no por mes
    const raiz = await carpeta(drive, raizVentas, 'Cotizaciones');
    return { drive, carpeta: raiz };
  }
  const mes = MESES_CARPETA[mesDelFolio(folio, fecha) - 1];
  const carpetaMes = await carpeta(drive, raizVentas, mes);
  const propia = await carpeta(drive, carpetaMes.id,
    ((folio || '') + ' ' + (cliente || '')).trim());
  return { drive, carpeta: propia, mes: mes };
}

/**
 * La carpeta del EXPEDIENTE de un folio: "<carpeta madre> / O7-26 MARIA MORALES".
 *
 * Es la que ve el panel en "Archivos y cobros" y la que crea `upload.js` al
 * subir una constancia o un comprobante. El PDF de la cotización iba por otro
 * camino —`carpetaDestino`, que arma "<ventas>/OCTUBRE/O7-26 ..."—, así que
 * terminaba en otro árbol y el expediente seguía diciendo "Todavía no hay:
 * Cotización" aunque se hubiera generado. Ahora todo lo de un folio cae en el
 * mismo lugar.
 *
 * Se prueban las carpetas configuradas en orden: si la primera no deja escribir
 * —porque vive en "Mi unidad" y una cuenta de servicio no tiene cuota— se
 * intenta con la siguiente, igual que al subir un archivo.
 */
// 27 nov. Esto buscaba la carpeta por su NOMBRE EXACTO, `folio + cliente`, y si
// no la encontraba la creaba. Pero **el nombre del cliente cambia** y el folio
// no. La AG8-26 lo enseña entero, y las tres carpetas las creó el panel:
//
//   11 ago  "AG8-26 VALERIA AMBROSI"
//   17 ago  "AG8-26 Jose"
//   11 nov  "AG8-26 Jose Cuevas"
//
// Cada vez que alguien corrigió el nombre del cliente en la hoja, el ERP dejó
// de reconocer la carpeta anterior y se hizo una nueva. Por eso Dan no
// encontraba el comprobante: estaba en la de agosto.
//
// La carpeta de un folio se identifica por el FOLIO, nunca por el cliente. Eso
// ya lo sabe `lib/carpeta-folio.js` desde la 560 — lo que faltaba era que este
// camino, el de guardar la cotización en PDF, también pasara por ahí.
async function carpetaDelFolio(folio, cliente) {
  const drive = core.getDrive();
  if (!String(folio || '').trim()) return null;
  const madres = carpetasEnUso();
  const resolver = require('./carpeta-folio').resolver;
  let ultimo = null;
  for (const madre of madres) {
    try {
      const elegida = await resolver(drive, String(folio).trim(), cliente,
                                     { crear: true, parentId: madre });
      if (elegida && elegida.carpeta) {
        return { drive, carpeta: elegida.carpeta, creada: elegida.creada,
                 porque: elegida.deDonde, otras: elegida.otras };
      }
    } catch (e) { ultimo = e; }   // la madre no deja escribir: se prueba la siguiente
  }
  if (ultimo) throw ultimo;
  return null;
}

module.exports = {
  carpetasEnUso, carpetaParaGuardar, CARPETA_MADRE, carpetaEnUso, correoCuenta, carpeta, carpetaDestino,
                   carpetaDelFolio, subir, limpia, esCuota,
                   explicar, mesDelFolio, MESES_CARPETA };
