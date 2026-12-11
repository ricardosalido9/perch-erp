// Sube un archivo (la CSF) a Drive, dentro de la carpeta del pedido "{folio} {cliente}".
// La carpeta madre se configura en la variable de entorno GOOGLE_DRIVE_PARENT_ID
// y debe estar compartida como Editor con la cuenta de servicio.
//
// IMPORTANTE: si la carpeta madre está en "Mi unidad" de una persona, Google rechaza la
// subida porque las cuentas de servicio no tienen cuota de almacenamiento propia. La carpeta
// tiene que vivir en una UNIDAD COMPARTIDA (Shared Drive). El error se explica al usuario.
const core = require('../core');
const { Readable } = require('stream');

const MAX_BYTES = 4 * 1024 * 1024;   // 4 MB (límite práctico de la función serverless)

function limpiaNombre(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}
const txtFolio = (v) => String(v == null ? '' : v).trim();

async function buscarOCrearCarpeta(drive, parentId, nombre) {
  const seguro = nombre.replace(/'/g, "\\'");
  const q = "name = '" + seguro + "' and mimeType = 'application/vnd.google-apps.folder' and '" +
            parentId + "' in parents and trashed = false";
  const encontrada = await drive.files.list({
    q, fields: 'files(id, name, webViewLink)', pageSize: 1,
    supportsAllDrives: true, includeItemsFromAllDrives: true
  });
  if (encontrada.data.files && encontrada.data.files.length) return encontrada.data.files[0];
  const creada = await drive.files.create({
    requestBody: { name: nombre, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] },
    fields: 'id, name, webViewLink', supportsAllDrives: true
  });
  return creada.data;
}

module.exports = async (req, res) => {
  try {
    const body = await core.readBody(req);
    if (!core.verifyWriter(body.token)) return res.status(401).json({ error: 'Sesión no válida.' });

    // La MISMA carpeta que usan las cotizaciones: así todo lo de un folio —la
    // cotización, la CSF, los comprobantes— queda junto.
    // Las carpetas candidatas, en orden: si la primera no deja escribir —porque
    // vive en "Mi unidad"— se intenta con la siguiente.
    // 7 dic. Ya no manda el orden de las variables de entorno: manda **cuál de
    // las carpetas madre vive de verdad en una unidad compartida**, que es la
    // única donde la cuenta de servicio puede guardar un archivo. El 30 de
    // noviembre se cayó `GOOGLE_DRIVE_PARENT_ID` en Vercel, el código se fue al
    // respaldo —una carpeta de Mi unidad— y todo lo que nació ahí quedó
    // inservible para subir. Con esto, una variable mal puesta ya no rompe nada.
    const drive = core.getDrive();
    const madre = await require('../drive').carpetaParaGuardar(drive);
    const parentId = madre && madre.id;
    if (!parentId) {
      return res.status(400).json({
        error: 'Drive todavía no está configurado.',
        detalle: 'Falta la variable DRIVE_VENTAS en Vercel con el id de la carpeta, ' +
                 'y compartir esa carpeta como Editor con la cuenta de servicio.'
      });
    }

    const nombre = limpiaNombre(body.nombre || 'CSF.pdf');
    const mime = body.mime || 'application/octet-stream';
    const b64 = String(body.data || '');
    if (!b64) return res.status(400).json({ error: 'No llegó el archivo.' });

    const buf = Buffer.from(b64, 'base64');
    if (!buf.length) return res.status(400).json({ error: 'El archivo llegó vacío.' });
    if (buf.length > MAX_BYTES) {
      return res.status(413).json({ error: 'El archivo pesa más de 4 MB. Comprímelo o súbelo a mano.' });
    }

    // O una carpeta por nombre (fotos del catálogo), o la del pedido "{folio} {cliente}"
    const carpetaNombre = limpiaNombre(body.carpetaNombre ||
      ((body.folio || '') + ' ' + (body.cliente || ''))) || 'Sin folio';

    // Si esto es de un folio, la carpeta NO se decide por el nombre que arma el
    // ERP: se decide como la decide la gente (ver lib/carpeta-folio.js). Si no,
    // el panel se crea una carpeta paralela y los archivos de antes parecen
    // borrados — es lo que le pasó a Camila el 12 de noviembre con la S15-26.
    if (!body.carpetaNombre && txtFolio(body.folio)) {
      const elegida = await require('../carpeta-folio')
        .resolver(drive, txtFolio(body.folio), body.cliente, { crear: true, parentId });
      if (elegida.carpeta) {
        try {
          const subida = await drive.files.create({
            requestBody: { name: nombre, parents: [elegida.carpeta.id] },
            media: { mimeType: mime, body: Readable.from(buf) },
            fields: 'id, name, webViewLink', supportsAllDrives: true
          });
          return res.status(200).json({
            ok: true,
            carpeta: elegida.carpeta.webViewLink ||
              ('https://drive.google.com/drive/folders/' + elegida.carpeta.id),
            carpetaNombre: elegida.carpeta.name,
            carpetaNueva: elegida.creada,
            porque: elegida.deDonde,
            // El archivo sí se guardó, y en la carpeta correcta. Pero si el link
            // de CxC apunta al expediente de otro folio hay que decirlo igual:
            // el archivo quedó bien **a pesar** de la hoja, no gracias a ella.
            linkMalPuesto: elegida.linkDeOtroFolio ? {
              nombre: elegida.linkDeOtroFolio.carpeta.name,
              folio: elegida.linkDeOtroFolio.folioDelNombre,
              fila: elegida.linkDeOtroFolio.fila || null
            } : null,
            // El archivo sí se subió, pero la carpeta donde la gente ha estado
            // guardando a mano está en un Drive personal y el panel no la puede
            // usar. Hay que decir cuál es y que sus archivos se muevan, o el
            // expediente se queda partido sin que nadie se entere.
            huerfanas: elegida.huerfanas || null,
            archivo: subida.data.webViewLink || '',
            imagen: 'https://drive.google.com/thumbnail?id=' + subida.data.id + '&sz=w800',
            id: subida.data.id,
            nombre: subida.data.name || nombre
          });
        } catch (e) {
          // Si no se pudo escribir en la carpeta buena, NO se sigue por el
          // camino de abajo: ése busca por `folio + cliente` y crea una carpeta
          // nueva cuando no encuentra ese nombre exacto. Eso es lo que partió
          // el expediente de la AG8-26 en tres (27 nov). Mejor decirlo.
          const msg = (e && e.message) || String(e);
          // El caso de la N22-26 (30 nov): la carpeta vive en el Drive personal
          // de alguien. Se explica en español en vez de pegar el error de
          // Google, que habla de cuotas y de OAuth y no le dice nada a nadie.
          const esPersonal = elegida.sinCuota || /storage quota|quotaExceeded/i.test(msg);
          return res.status(502).json({
            error: esPersonal
              ? 'Esa carpeta está en un Drive personal y el panel no puede subir ahí.'
              : 'No se pudo guardar el archivo en la carpeta del pedido.',
            pista: esPersonal
              ? 'La carpeta "' + (elegida.carpeta.name || '') + '" (' +
                (elegida.deDonde || '') + ') no está en la unidad compartida de Pērch, ' +
                'sino en el Drive de una persona. El panel entra con una cuenta de ' +
                'servicio, que puede leer ahí pero no tiene espacio propio para guardar ' +
                'archivos. Arréglalo así: mueve esa carpeta a la unidad compartida ' +
                '(la misma donde están las demás carpetas de pedidos) y vuelve a pegar ' +
                'su link en la columna Link de CxC. No se creó ninguna carpeta nueva.'
              : 'La carpeta es "' + (elegida.carpeta.name || '') + '" (' +
                (elegida.deDonde || '') + '). Drive contestó: ' + msg +
                '. No se creó ninguna carpeta nueva.',
            drivePersonal: esPersonal,
            carpeta: elegida.carpeta.webViewLink ||
              ('https://drive.google.com/drive/folders/' + elegida.carpeta.id)
          });
        }
      }
      // No hubo carpeta y tampoco se pudo crear: tampoco se cae al camino de
      // abajo, por lo mismo.
      return res.status(502).json({
        error: 'No se encontró la carpeta del pedido y no se pudo crear.',
        pista: elegida.falla
          ? elegida.falla + ' Vuelve a intentarlo en un momento.'
          : 'Revisa que la cuenta de servicio sea Editor en la carpeta de Ventas.'
      });
    }

    // 11 dic. Aquí se recorría una lista de carpetas candidatas, `carpetas`. Esa
    // lista dejó de existir el 7 de diciembre, cuando la carpeta madre pasó a
    // elegirse por cuál vive de verdad en la unidad compartida — pero el
    // recorrido se quedó, apuntando a una variable que ya no existía. Todo lo que
    // sube SIN folio (las fotos del catálogo) moría con un 500 que no decía nada,
    // y `node --check` no lo veía porque no es un error de sintaxis. Ahora se usa
    // la misma carpeta que ya se eligió arriba.
    let carpeta = null, archivo = null, ultimoError = '';
    try {
      carpeta = await buscarOCrearCarpeta(drive, parentId, carpetaNombre);
      const subida = await drive.files.create({
        requestBody: { name: nombre, parents: [carpeta.id] },
        media: { mimeType: mime, body: Readable.from(buf) },
        fields: 'id, name, webViewLink', supportsAllDrives: true
      });
      archivo = subida.data;
    } catch (e) {
      ultimoError = (e && e.message) || String(e);
      archivo = null;
    }
    if (!archivo) {
      const sinCuota = /storage quota|quotaExceeded/i.test(ultimoError);
      return res.status(500).json({
        error: sinCuota
          ? 'La carpeta configurada no deja guardar archivos.'
          : 'No se pudo subir el archivo.',
        detalle: ultimoError,
        carpetaMadre: (madre && madre.nombre) || parentId,
        pista: sinCuota
          ? 'Está en "Mi unidad" y las cuentas de servicio no tienen almacenamiento propio. ' +
            'Muévela a una Unidad Compartida y agrega ahí a la cuenta de servicio como ' +
            'Administrador de contenido.'
          : undefined
      });
    }

    return res.status(200).json({
      ok: true,
      carpeta: carpeta.webViewLink || ('https://drive.google.com/drive/folders/' + carpeta.id),
      archivo: archivo.webViewLink || '',
      imagen: 'https://drive.google.com/thumbnail?id=' + archivo.id + '&sz=w800',
      id: archivo.id,
      nombre: archivo.name || nombre
    });
  } catch (e) {
    return res.status(500).json({ error: (e && e.message) || String(e) });
  }
};
