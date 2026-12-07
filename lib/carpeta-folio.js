// ¿Cuál es LA carpeta de un folio?
//
// 12 nov. Camila subió el comprobante de finiquito de la S15-26 y le
// "desaparecieron" la factura y el primer comprobante. No se borró nada: el ERP
// se había creado **otra** carpeta.
//
// La de ella se llama `S15-26 Judith Gonzalez`. El ERP armaba el nombre con el
// cliente como está escrito en Ventas —en MAYÚSCULAS— y buscaba un nombre
// idéntico: `S15-26 JUDITH GONZALEZ`. Para Drive, al crear, no es el mismo
// nombre. Así que no lo encontraba, creaba una carpeta nueva, y a partir de ese
// momento el panel enseñaba la nueva —con un solo archivo— mientras los demás
// seguían en la de siempre. Pasó con S13-26, S15-26 y S19-26 el mismo día.
//
// La carpeta buena ya estaba escrita: la hoja **CxC** tiene una columna **Link**,
// una por folio. En los folios de enero trae la URL completa
// (`drive.google.com/drive/folders/16AfTZ…`); de cierto punto en adelante
// dejaron de pegar el link y quedó solo el nombre, como texto. Y algunas, como
// la S14-26, están vacías.
//
// Entonces el orden para decidir es:
//
//   1. La URL de la columna Link de CxC. Si está, ésa es, sin discusión.
//   2. El nombre de esa columna, comparado **sin acentos y sin mayúsculas**.
//   3. El nombre que arma el ERP (`folio + cliente`), igual de flexible.
//   4. Cualquier carpeta que EMPIECE con el folio.
//   5. Solo si no hay ninguna, se crea — y se anota su link en CxC para que de
//      ahí en adelante todos abran la misma.
const core = require('./core');

const txt = (v) => String(v == null ? '' : v).trim();
// Para comparar nombres de carpeta como los compara una persona: sin acentos,
// sin mayúsculas y sin dobles espacios.
function norm(s) {
  return txt(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}
function limpiaNombre(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}
// El folio con el que EMPIEZA el nombre de una carpeta, si es que empieza con
// uno. "N21-26 RENATA GLEZU" → "N21-26"; "Fer Osorio" → "". Es la misma forma
// que usa el reporte de carpetas repetidas, para que las dos cuenten igual.
function folioDelNombre(nombre) {
  const m = txt(nombre).match(/^([A-Za-z]{1,3}\d{1,3}-\d{2})(?=$|[\s\-_])/);
  return m ? m[1] : '';
}
// El id de carpeta que viene dentro de un link de Drive
function idDeCarpeta(s) {
  const m = txt(s).match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  // A veces pegan solo el id
  const solo = txt(s);
  return /^[A-Za-z0-9_-]{25,}$/.test(solo) ? solo : '';
}

// Lo que CxC dice de este folio: { valor, fila, col } — valor puede ser una URL
// o un nombre, y la fila sirve para poder escribir el link de vuelta.
async function loQueDiceCxC(folio) {
  try {
    const cfg = core.areaCfg ? await core.areaCfg('fin_cxc') : core.SHEETS.fin_cxc;
    if (!cfg || !cfg.id) return null;
    const hoja = await core.resolveSheetName(cfg);
    const values = await core.readRange(cfg.id, hoja);
    if (!values || !values.length) return null;
    const H = (values[0] || []).map(h => txt(h));
    const iRef = H.findIndex(h => /^(no\.? de referencia|folio)$/i.test(norm(h)));
    const iLink = H.findIndex(h => norm(h) === 'link');
    if (iRef === -1 || iLink === -1) return null;
    const f = norm(folio);
    for (let r = 1; r < values.length; r++) {
      if (norm((values[r] || [])[iRef]) === f) {
        return { valor: txt((values[r] || [])[iLink]), fila: r + 1,
                 col: iLink, id: cfg.id, hoja };
      }
    }
    return null;
  } catch (e) { return null; }
}

// Deja anotado el link de la carpeta en CxC, para que el resto del equipo abra
// la misma. **Solo si la celda está vacía**: si ya dice algo —un nombre, otra
// liga, una fórmula— no se toca.
async function anotarEnCxC(donde, url) {
  if (!donde || !url || txt(donde.valor) !== '') return false;
  try {
    const letra = (i) => {
      let s = '', n = i + 1;
      while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
      return s;
    };
    const celda = "'" + donde.hoja + "'!" + letra(donde.col) + donde.fila;
    await core.writeCells(donde.id, [{ range: celda, values: [[url]] }]);
    return true;
  } catch (e) { return false; }
}

// Busca carpetas cuyo nombre EMPIECE con el folio y devuelve todas, para poder
// elegir con calma y para poder avisar cuando hay más de una.
async function candidatas(drive, folio) {
  const f = norm(folio);
  const esDelFolio = (nombre) => {
    const n = norm(nombre);
    if (!f || n.indexOf(f) !== 0) return false;
    const sig = n.charAt(f.length);
    return sig === '' || sig === ' ' || sig === '-' || sig === '_';
  };
  try {
    const r = await drive.files.list({
      q: "name contains '" + folio.replace(/'/g, "\\'") + "' and mimeType = " +
         "'application/vnd.google-apps.folder' and trashed = false",
      fields: 'files(id, name, webViewLink, driveId)', pageSize: 50,
      supportsAllDrives: true, includeItemsFromAllDrives: true
    });
    return (r.data.files || []).filter(x => esDelFolio(x.name));
  } catch (e) {
    // OJO: antes esto devolvía [] y el que llama entendía "no existe ninguna
    // carpeta para este folio" — y creaba otra. Un tropiezo de Drive (el tope
    // de consultas por minuto, un 500) se volvía una carpeta nueva y el
    // expediente partido en dos. Si la búsqueda no se pudo hacer, se dice.
    const err = new Error('No se pudo buscar las carpetas del folio ' + folio +
                          ': ' + ((e && e.message) || e));
    err.busquedaFallida = true;
    throw err;
  }
}

// El corazón: decidir la carpeta. `crear` solo lo pide quien va a subir algo.
async function resolver(drive, folio, cliente, opciones) {
  const r = await decidir(drive, folio, cliente, opciones);
  // Una carpeta sin `driveId` vive en el Drive personal de alguien, y ahí la
  // cuenta de servicio NO puede subir archivos aunque sea editora. Quien llama
  // necesita saberlo para decirlo con palabras, no con el error de Google.
  r.sinCuota = !!(r.carpeta && !r.carpeta.driveId);
  return r;
}
async function decidir(drive, folio, cliente, opciones) {
  const op = opciones || {};
  const resultado = { carpeta: null, creada: false, deDonde: '', otras: [], cxc: null };
  if (!folio) return resultado;

  const dice = await loQueDiceCxC(folio);
  resultado.cxc = dice;

  // 1) La URL escrita en CxC manda
  const idEscrito = dice ? idDeCarpeta(dice.valor) : '';
  if (idEscrito) {
    try {
      const r = await drive.files.get({
        fileId: idEscrito, fields: 'id, name, webViewLink, trashed, driveId',
        supportsAllDrives: true
      });
      if (r.data && !r.data.trashed) {
        // 30 nov. Camila, en la N22-26: *"no me deja subir archivos"*, y Drive
        // contestando **"Service Accounts do not have storage quota"**. El link
        // de CxC apuntaba a una carpeta que NO está en la unidad compartida,
        // sino en el Drive personal de alguien. La cuenta de servicio puede ser
        // editora ahí y hasta crear carpetas, pero **no puede subir archivos**:
        // en un Drive personal el que sube es el dueño del archivo, y una
        // cuenta de servicio no tiene espacio propio.
        //
        // Esto es lo que venía multiplicando carpetas: la subida a la carpeta
        // del link tronaba, el código se iba al respaldo y creaba otra en la
        // unidad compartida. Cada archivo, una carpeta.
        //
        // Así que si el link apunta fuera de la unidad compartida, se anota y
        // se sigue buscando una donde el ERP sí pueda escribir.
        //
        // Ojo: esto solo aplica cuando se va a SUBIR algo (`crear`). Para solo
        // mirar el expediente, el link de CxC sigue mandando: es donde alguien
        // dijo que están los archivos, y enseñar otra carpeta sería mentir.
        // 7 dic. Camila, en la D1-26: *"abrí la carpeta de archivos y cobros de
        // D1-26, pero me ingresa los archivos en una que no corresponde"*. El
        // panel enseñaba **"Carpeta N21-26 RENATA GLEZU"** dentro de la D1-26.
        //
        // El link de CxC estaba en el renglón equivocado. En esa hoja los folios
        // viven en las columnas A:N y el link en la O; cuando alguien reacomoda
        // renglones arrastrando A:N, la columna O se queda donde estaba y cada
        // link queda colgado de otro folio. Se ve en la hoja: la N21-26, la
        // N22-26 y la N23-26 quedaron fuera de orden y sin link, y los links
        // aparecieron en los renglones de abajo.
        //
        // La regla 1 —"la URL de CxC manda, sin discusión"— es buena mientras la
        // URL hable del mismo folio. Si la carpeta se llama con OTRO folio, la
        // hoja se está equivocando y seguirla significa meter los archivos de un
        // cliente en el expediente de otro. Eso no se puede hacer en silencio.
        //
        // Solo se rechaza cuando el nombre de la carpeta EMPIEZA con un folio y
        // ese folio es distinto. Una carpeta llamada "Fer Osorio", sin folio
        // adelante, se sigue respetando: ahí la hoja no se está contradiciendo.
        const otroFolio = folioDelNombre(r.data.name);
        if (otroFolio && norm(otroFolio) !== norm(folio)) {
          resultado.linkDeOtroFolio = {
            carpeta: r.data, folioDelNombre: otroFolio,
            fila: dice && dice.fila, hoja: dice && dice.hoja
          };
        } else if (!r.data.driveId && op.crear) {
          resultado.cxcFueraDeUnidad = r.data;
        } else {
          resultado.carpeta = r.data;
          resultado.deDonde = 'el link que trae CxC';
          return resultado;
        }
      }
    } catch (e) { /* el link ya no sirve: se sigue buscando */ }
  }

  // Si la búsqueda no se pudo hacer, se devuelve SIN carpeta y sin crear nada:
  // más vale un aviso que un expediente partido en dos.
  let lista;
  try { lista = await candidatas(drive, folio); }
  catch (e) {
    resultado.falla = (e && e.message) || String(e);
    return resultado;
  }
  resultado.otras = lista;

  // Entre dos carpetas que se llaman igual, manda la que está en la unidad
  // compartida: es la única donde el ERP puede subir archivos.
  const sirve = (x) => !!x.driveId;

  // 7 dic. Camila, con la D1-26: creó la carpeta a mano en Drive para poder
  // guardar su archivo, y el panel se seguía negando. Tenía razón en quejarse:
  // devolver una carpeta donde el panel NO puede escribir deja a todo el mundo
  // parado, y el aviso —por bien explicado que esté— no sube nada.
  //
  // Así que cuando se va a SUBIR algo, una carpeta que vive en el Drive de una
  // persona no cuenta como carpeta: se apunta como huérfana y se sigue buscando.
  // Si al final no hay ninguna buena, se crea en la unidad compartida (paso 5) y
  // la pantalla dice en rojo cuál es la vieja y que hay que mover sus archivos.
  //
  // No es el enredo de las carpetas repetidas (582): aquélla se creaba en
  // silencio y una por archivo; ésta se crea una sola vez, se anota su link en
  // CxC y se avisa. Un expediente partido que se ve y se puede juntar es mejor
  // que un panel que no deja trabajar.
  //
  // Ojo: esto solo aplica al subir. Para solo MIRAR el expediente se sigue
  // enseñando la carpeta que existe, aunque sea personal: es donde están los
  // archivos, y esconderla sería mentir.
  const subiendo = !!(op.crear && op.parentId);
  const huerfanas = [];
  const apuntaHuerfana = (c) => {
    if (!huerfanas.some(h => h.id === c.id)) {
      huerfanas.push({ id: c.id, name: c.name,
        liga: c.webViewLink || ('https://drive.google.com/drive/folders/' + c.id) });
    }
  };
  // De un montón de carpetas, la que de verdad se puede usar.
  const laQueSirve = (iguales) => {
    const buena = iguales.filter(sirve)[0];
    if (buena) return buena;
    if (!iguales.length) return null;
    if (subiendo) { iguales.forEach(apuntaHuerfana); return null; }
    return iguales[0];
  };
  const elige = (nombre) => {
    const n = norm(nombre);
    return laQueSirve(lista.filter(x => norm(x.name) === n));
  };

  // 2) El NOMBRE que trae CxC, comparado sin mayúsculas ni acentos
  if (dice && txt(dice.valor) && !idEscrito) {
    const porNombre = elige(dice.valor);
    if (porNombre) {
      resultado.carpeta = porNombre;
      resultado.deDonde = 'el nombre que trae CxC';
      return resultado;
    }
  }

  // 3) El nombre que arma el ERP
  const nombreErp = limpiaNombre(folio + ' ' + (cliente || '')) || folio;
  const porErp = elige(nombreErp);
  if (porErp) {
    resultado.carpeta = porErp;
    resultado.deDonde = 'su nombre';
    return resultado;
  }

  // 4) Cualquiera que empiece con el folio. Si hay varias, la que tenga más
  //    archivos: la que la gente ha estado usando.
  // Solo entre las que el ERP puede usar de verdad; si se va a subir y ninguna
  // sirve, `laQueSirve` las apunta como huérfanas y esto queda vacío, así que se
  // pasa al paso 5 y se crea la buena.
  const mirar = (() => {
    const buenas = lista.filter(sirve);
    if (buenas.length) return buenas;
    if (!lista.length) return [];
    if (subiendo) { lista.forEach(apuntaHuerfana); return []; }
    return lista;
  })();
  if (mirar.length) {
    let mejor = mirar[0], masArchivos = -1;
    for (const c of mirar) {
      let cuantos = 0;
      try {
        const r = await drive.files.list({
          q: "'" + c.id + "' in parents and trashed = false",
          fields: 'files(id)', pageSize: 100,
          supportsAllDrives: true, includeItemsFromAllDrives: true
        });
        cuantos = (r.data.files || []).length;
      } catch (e) { cuantos = 0; }
      if (cuantos > masArchivos) { masArchivos = cuantos; mejor = c; }
    }
    resultado.carpeta = mejor;
    resultado.deDonde = mirar.length > 1
      ? 'es la que más archivos tiene de las ' + mirar.length + ' que empiezan con ' + folio
      : 'empieza con el folio';
    return resultado;
  }

  // 5) No hay ninguna —o las que hay están en un Drive personal y se va a subir.
  //    Se crea solo si alguien va a subir algo.
  if (!op.crear || !op.parentId) return resultado;
  // Si el link de CxC apuntaba a una carpeta personal, ésa también hay que
  // nombrarla: puede llamarse distinto y no haber salido en la búsqueda.
  if (resultado.cxcFueraDeUnidad) apuntaHuerfana(resultado.cxcFueraDeUnidad);
  if (huerfanas.length) resultado.huerfanas = huerfanas;
  const creada = await drive.files.create({
    requestBody: {
      name: limpiaNombre(dice && txt(dice.valor) && !idEscrito ? dice.valor : nombreErp),
      mimeType: 'application/vnd.google-apps.folder', parents: [op.parentId]
    },
    fields: 'id, name, webViewLink', supportsAllDrives: true
  });
  resultado.carpeta = creada.data;
  resultado.creada = true;
  resultado.deDonde = (resultado.huerfanas || []).length
    ? 'se acaba de crear en la unidad compartida, porque la que existía está en un Drive personal'
    : 'se acaba de crear';
  // Que quede anotada para todos
  const url = creada.data.webViewLink ||
    ('https://drive.google.com/drive/folders/' + creada.data.id);
  resultado.anotada = await anotarEnCxC(dice, url);
  return resultado;
}

module.exports = { resolver, candidatas, loQueDiceCxC, anotarEnCxC, idDeCarpeta,
                   norm, folioDelNombre };
