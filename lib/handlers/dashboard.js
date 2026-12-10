const core = require('../core');

function norm(s) {
  return String(s == null ? '' : s).trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function num(v) {
  let t = String(v == null ? '' : v).trim();
  // Formato contable de las hojas:  -$ 1,234.00-  (los guiones de los extremos son formato)
  if (/^-\s*\$/.test(t)) { t = t.replace(/^-\s*/, '').replace(/-\s*$/, ''); }
  const s = t.replace(/[^0-9.,\-]/g, '').replace(/,/g, '');
  if (!s || s === '-' || s === '.') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}
const MESES = { ene:1, feb:2, mar:3, abr:4, may:5, jun:6, jul:7, ago:8, sep:9, sept:9, oct:10, nov:11, dic:12, enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,
  septiembre:9,setiembre:9,octubre:10,noviembre:11,diciembre:12 };
function fechaNum(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return (+m[3]) * 10000 + (+m[2]) * 100 + (+m[1]);
  m = s.match(/^(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\.?\s+(?:de\s+)?(\d{4})$/);
  if (m && MESES[m[2]]) return (+m[3]) * 10000 + MESES[m[2]] * 100 + (+m[1]);
  return null;
}
async function leer(key) {
  // Si core.js quedara desactualizado (sin areaCfg), se usa la config directa
  const cfg = core.areaCfg ? await core.areaCfg(key) : core.SHEETS[key];
  if (!cfg) return { headers: [], rows: [] };
  let values;
  // Los reportes que miran varios años necesitan también el histórico: las
  // ventas de 2026 están en un archivo y lo anterior en el Dashboard Comercial.
  if (core.readRangeUnion && (core.AREAS_UNIDAS || {})[key]) {
    try { values = await core.readRangeUnion(key); }
    catch (e) { values = null; }
  }
  if (!values) try { values = await core.readRange(cfg.id, cfg.sheetName); }
  catch (e) { return { headers: [], rows: [] }; }
  if (!values.length) return { headers: [], rows: [] };
  const hr = (cfg.headerRow && cfg.headerRow > 1) ? (cfg.headerRow - 1) : 0;
  const headers = (values[hr] || []).map(h => String(h));
  const rows = [];
  for (let i = hr + 1; i < values.length; i++) {
    const hasData = headers.some((_, j) => values[i][j] != null && String(values[i][j]).trim() !== '');
    if (!hasData) continue;
    const o = {};
    headers.forEach((h, j) => { o[h] = (values[i][j] != null) ? values[i][j] : ''; });
    rows.push(o);
  }
  return { headers, rows };
}
function col(headers, ...nombres) {
  for (const n of nombres) {
    const h = headers.find(x => norm(x) === norm(n));
    if (h) return h;
  }
  return null;
}
function txt(v) { return String(v == null ? '' : v).trim(); }
// Estandariza las respuestas de sí o no. Se usa en marketing, en el funnel y en
// cotizaciones: si cada quien escribe "SI", "Si", "x" o "1", el conteo se parte
// en cuatro categorías que en realidad son la misma.
function siNoGlobal(v) {
  const n = norm(v);
  if (!n || n === 'na' || n === 'n/a' || n === '-' || n === 'sin especificar') return 'Sin especificar';
  if (/^(si|s|x|true|verdadero|1|yes|ya)$/.test(n)) return 'Sí';
  if (/^(no|n|false|falso|0|ninguno|nunca)$/.test(n)) return 'No';
  return txt(v);
}

// Entre TODAS las columnas cuyo encabezado coincide (por nombre), elige la que tenga más celdas con texto.
// Sirve cuando hay dos columnas casi iguales (ej. "Tipo de Producto" y "Tipo de producto").
function colConDatos(H, rows, nombres) {
  const cands = H.filter(h => nombres.some(n => norm(h) === norm(n)));
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];
  let best = cands[0], bestN = -1;
  cands.forEach(h => {
    let c = 0; rows.forEach(r => { if (String(r[h] == null ? '' : r[h]).trim() !== '') c++; });
    if (c > bestN) { bestN = c; best = h; }
  });
  return best;
}
// Palabras que delatan un MATERIAL, no un tipo de mueble. Hay hojas donde la
// columna "Tipo de producto" o "Categoría" quedó llena de maderas, y entonces la
// gráfica de ventas por tipo salía diciendo "Nogal, Encino Negro, Tzalam" en vez
// de "Sillas, Mesas, Bancas".
const SUENA_A_MATERIAL = /nogal|encino|tzalam|parota|caoba|cedro|pino|marmol|mármol|laca|tela|piel|latón|laton|acero|cristal|vidrio|mdf|chapa|rattan|ratán|travertino|onix|ónix|granito|bronce|hierro|mimbre|bejuco|entintad|natural|blanco|negro/i;
const SUENA_A_MUEBLE = /silla|sillon|sillón|mesa|banca|banco|buro|burÓ|burô|taburete|consola|reposet|cama|librero|reposapies|espejo|repisa|cabecera|comedor|escritorio|mueble|decorativ|accesorio|atril|perchero|coffee|lateral|cómoda|comoda|vitrina|barra|puff|sofa|sofá/i;

// Elige la columna que de verdad trae TIPOS DE MUEBLE. Si varias se llaman
// parecido, gana la que más valores de mueble tenga y menos de material.
function colTipoMueble(H, rows, nombres) {
  const cands = H.filter(h => nombres.some(n => norm(h) === norm(n)));
  if (!cands.length) return null;
  let mejor = null, mejorPunto = -1e9;
  cands.forEach(h => {
    let mueble = 0, material = 0, llenos = 0;
    rows.forEach(r => {
      const v = txt(r[h]);
      if (!v) return;
      llenos++;
      if (SUENA_A_MUEBLE.test(v)) mueble++;
      else if (SUENA_A_MATERIAL.test(v)) material++;
    });
    if (!llenos) return;
    // Se premia lo que parece mueble y se castiga fuerte lo que parece material
    const punto = (mueble * 2) - (material * 3) + llenos * 0.01;
    if (punto > mejorPunto) { mejorPunto = punto; mejor = h; }
  });
  return mejor || cands[0];
}

// Entre columnas candidatas, elige la que sume MÁS (en valor absoluto): distingue pesos (~2M) de margen (~0.55).
function colMonto(H, rows, nombres) {
  const cands = H.filter(h => nombres.some(n => norm(h) === norm(n)));
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];
  let best = cands[0], bestSum = -1;
  cands.forEach(h => {
    let s = 0; rows.forEach(r => { const n = num(r[h]); if (n !== null) s += Math.abs(n); });
    if (s > bestSum) { bestSum = s; best = h; }
  });
  return best;
}

// Días transcurridos desde una fecha AAAAMMDD
function _diasDesde(d) {
  const a = Math.floor(d / 10000), m = Math.floor(d / 100) % 100, dd = d % 100;
  const t = Date.UTC(a, m - 1, dd);
  const hoy = new Date();
  const h = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((h - t) / 86400000);
}

// ===== Funnel de ventas (pestaña "Montse 2026") =====
// La hoja es una BITÁCORA DE CONTACTOS, no un listado de cotizaciones:
//   MES · Prioridad · Cliente · Despacho · TIPO CLIENTE · Forma de Contacto · Mail · NOTAS ·
//   Fecha contacto · Visito Showroom · Cotización · Estatus · Valor Venta · Valor Cotización
// "Cotización" = qué se le mandó (Información / Cotizacion / Catálogo). "Estatus" = texto libre.
const F_ETAPA = [
  { cat: 'cotizacion', re: /cotizacion|enviada/ },      // se le mandó una cotización
  { cat: 'catalogo',   re: /catalogo|price ?list/ },
  { cat: 'info',       re: /informacion|por enviar/ }
];
const F_RESULT = [
  { cat: 'perdida', re: /cancelad|decidio otra|no se cerro|no interesad|declin|rebot/ },
  { cat: 'ganada',  re: /venta cerrada|venta exitosa|cliente exitos|clienta exitos|exitosa|exitoso|pagada|pagado|por pagar|cerrada|cerrado/ },
  { cat: 'perdida', re: /sin respuesta|sin respuestra|no dio respuesta|no ha dado respuesta|no respondio|sin repuesta/ },
  { cat: 'abierta', re: /esperando|espera|seguimiento|en proceso|en contacto|pendiente|si responde|nos tendra|nos tiene|revisar|volver a buscar|por visitar|escogimos|va tarde|darle seguimiento|confrimar|confirmar|cita/ }
];
function clasifPor(lista, v) {
  const n = norm(v);
  if (!n || n === 'na' || n === 'n/a' || n === '-' || n === '--') return null;   // "NA" = sin dato
  for (const g of lista) if (g.re.test(n)) return g.cat;
  return 'otro';
}
// Fecha: usa "Fecha contacto" en cualquiera de sus formas; si no, el mes de la columna MES.
function fechaFunnel(v, mesFallback, anio) {
  const base = fechaNum(v);
  if (base !== null) return base;
  const s = norm(v);
  let m = s.match(/^(\d{1,2})\s*[-\/]\s*(\d{1,2})\s*[-\/]\s*(\d{2})$/);        // 02-03-26
  if (m) return (2000 + (+m[3])) * 10000 + (+m[2]) * 100 + (+m[1]);
  m = s.match(/^(\d{1,2})\s*(?:de\s+)?([a-z]+)$/);                             // "13 abril" / "18 de marzo"
  if (m && MESES[m[2]]) return anio * 10000 + MESES[m[2]] * 100 + (+m[1]);
  m = s.match(/^([a-z]+)\s*(\d{1,2})$/);                                       // "20 marzo" invertido
  if (m && MESES[m[1]]) return anio * 10000 + MESES[m[1]] * 100 + (+m[2]);
  m = s.match(/^([a-z]+)$/);                                                   // "Enero"
  if (m && MESES[m[1]]) return anio * 10000 + MESES[m[1]] * 100 + 1;
  if (mesFallback) return anio * 10000 + mesFallback * 100 + 1;
  return null;
}
function mesDeTexto(v) {
  const s = norm(v);
  const n = parseInt(s, 10);                       // CxC guarda el mes como número (1..12)
  if (!isNaN(n) && n >= 1 && n <= 12 && /^\d+$/.test(s)) return n;
  for (const k in MESES) if (s === k || s.indexOf(k + ' ') === 0 || s.indexOf(k) === 0) return MESES[k];
  return null;
}

async function leerDe(id, hoja) {
  let values;
  try { values = await core.readRange(id, hoja); } catch (e) { return { headers: [], rows: [] }; }
  if (!values.length) return { headers: [], rows: [] };
  const headers = (values[0] || []).map(h => String(h).trim());
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const f = values[i] || [];
    if (!headers.some((_, j) => txt(f[j]) !== '')) continue;
    const o = {};
    headers.forEach((h, j) => { o[h] = (f[j] != null) ? f[j] : ''; });
    rows.push(o);
  }
  return { headers, rows };
}

module.exports = async (req, res) => {
  try {
    const { token } = await core.readBody(req);
    if (!core.verifyToken(token)) return res.status(401).json({ error: 'Sesión no válida.' });

    const ventas = await leer('ventas_registro');
    const H = ventas.headers;
    const R = ventas.rows;

    const cFecha = col(H, 'Fecha del Cierre', 'Fecha');
    const cRef   = col(H, 'No. de Referencia', 'Folio', 'Referencia');
    const cProd  = col(H, 'Producto');
    const cCli   = col(H, 'Cliente');
    const cTipo  = colTipoMueble(H, R, ['Tipo de producto', 'Tipo de Producto',
                                        'Categoria producto', 'Categoría', 'Categoria']);
    const cVend  = col(H, 'Vendedor');
    const cCant  = col(H, 'Cantidad', 'Unidades');
    // La VENTA NETA es lo que va al estado de resultados: subtotal menos
    // descuentos más envíos, sin IVA. Si la hoja ya la trae calculada se usa esa;
    // si no, se arma. Antes se tomaba una sola columna y podía ser la bruta, así
    // que el dashboard no cuadraba contra el estado de resultados.
    const cNeta  = col(H, 'Total Venta Neta', 'Venta Neta', 'Total venta neta');
    const cVenta = col(H, 'Total con envio sin impuestos', 'Total con envío sin impuestos');
    const cSub   = col(H, 'Subtotal', 'Subtotales');
    const cDescM = col(H, 'Descuentos', 'Descuento');
    const cEnvM  = col(H, 'Envio', 'Envío', 'Costo Envío', 'Costo Envio');
    const ventaNetaDe = (r) => {
      if (cNeta && txt(r[cNeta]) !== '') return num(r[cNeta]);
      if (cVenta && txt(r[cVenta]) !== '') return num(r[cVenta]);
      // Último recurso: se arma con lo que haya
      const sub = cSub ? num(r[cSub]) : 0;
      const des = cDescM ? num(r[cDescM]) : 0;
      const env = cEnvM ? num(r[cEnvM]) : 0;
      return sub - des + env;
    };
    // El descuento otorgado: calculado, no copiado de la hoja.
    //
    // La columna "Descuentos" es una fórmula y no siempre baja a los renglones
    // nuevos; cuando no bajó, el tablero decía que no se dio ningún descuento.
    // Se arma con lo que sí está capturado —el % y el precio—, todo sin IVA. La
    // columna de la hoja queda de respaldo para el renglón que traiga un monto a
    // mano y ningún porcentaje.
    const cPctD = col(H, '% descuento', '% Descuento', 'Descuento %', 'Porcentaje de descuento');
    const cPUd = col(H, 'Precio Unitario');
    const cSinIVAd = col(H, 'Precio sin IVA');
    const IVAD = 1.16;
    const brutaDe = (r) => {
      if (cSub && txt(r[cSub]) !== '') return num(r[cSub]);
      if (cSinIVAd && num(r[cSinIVAd])) return num(r[cSinIVAd]);
      const b = ((cPUd ? num(r[cPUd]) : 0) * (cCant ? num(r[cCant]) : 0)) / IVAD;
      return b || null;
    };
    const descDe = (r) => {
      let pct = cPctD ? num(r[cPctD]) : 0;
      if (pct > 0 && pct < 1) pct = pct * 100;
      if (pct) return (brutaDe(r) || 0) * pct / 100;
      return cDescM ? num(r[cDescM]) : 0;
    };
    const cUtil  = colMonto(H, R, ['Utilidad', 'Utilidad Final', 'Utilidad Bruta']);

    // 9 dic. Pau: *"la Utilidad de los muebles es la misma que el monto vendido"*.
    //
    // Tenía razón, y la causa está en la hoja: la columna **Costo Unitario** no
    // se captura, se importa. La celda **AF2** de *Registros de Venta 2026* trae
    // un solo `IMPORTRANGE(... "Registros de Venta 2026!AF2:AH")` del archivo
    // viejo de Operación, y hoy devuelve **#REF!**. Como es un spill, al caerse
    // esa celda se vacían de un golpe las TRES columnas de costo (Costo
    // Unitario, Costo total, Costo Envío) en los 427 renglones de 2026.
    //
    // Y la Utilidad de la hoja es `=Total Pedido/1.16 − Costo total`: sin costo,
    // la utilidad **es** la venta completa y el margen sale en 100%. Medido el
    // 9 dic: 426 de 427 renglones sin costo, $11,754,069.86 de los
    // $11,784,794.00 vendidos, margen falso del 97.3%.
    //
    // Decisión de Val, el mismo día: **mejor en blanco que un 97% falso.** Un
    // renglón sin costo no aporta `util` —se manda en `null`, que es lo que ya
    // sabe leer el margen por categoría— y la pantalla dice cuántos faltan. Se
    // vuelve a llenar solo en cuanto alguien repare esa celda.
    const cCostoU = col(H, 'Costo Unitario', 'Costo unitario');
    const cCostoT = col(H, 'Costo total', 'Costo Total');
    const malCosto = (s) => {
      const t = txt(s);
      return t === '' || t === '-' || /^#(REF|N\/A|VALUE|ERROR|NAME|DIV)/i.test(t) || num(t) === 0;
    };
    const sinCostoDe = (r) =>
      malCosto(cCostoU ? r[cCostoU] : '') && malCosto(cCostoT ? r[cCostoT] : '');

    // Filas compactas: d(fecha num) f(fecha texto) venta util u(unidades) prod cli tipo vend
    const out = ventas.rows.map(r => ({
      d:     cFecha ? fechaNum(r[cFecha]) : null,
      f:     cFecha ? txt(r[cFecha]) : '',
      venta: ventaNetaDe(r),
      // La bruta se manda aparte, para poder mostrar el descuento otorgado
      bruta: brutaDe(r),
      desc:  descDe(r),
      env:   cEnvM ? num(r[cEnvM]) : 0,
      // Sin costo capturado no hay utilidad que valga: null, no la venta entera
      sc:    sinCostoDe(r),
      util:  (cUtil && !sinCostoDe(r)) ? num(r[cUtil]) : null,
      u:     cCant ? (num(r[cCant]) || 0) : 0,
      prod:  cProd ? (txt(r[cProd]) || 'Sin nombre') : 'Sin nombre',
      cli:   cCli ? txt(r[cCli]) : '',
      tipo:  cTipo ? (txt(r[cTipo]) || 'Sin categorizar') : 'Sin categorizar',
      vend:  cVend ? txt(r[cVend]) : '',
      ref:   cRef ? txt(r[cRef]) : ''
    }));

    // Cuánto de lo que se está viendo no tiene costo. Es lo que la pantalla
    // necesita para decir "faltan N renglones" en vez de enseñar un margen falso.
    const sinCosto = {
      n: out.filter(x => x.sc).length,
      monto: Math.round(out.filter(x => x.sc).reduce((s, x) => s + (x.venta || 0), 0) * 100) / 100,
      total: out.length
    };

    // La venta neta de cada folio, para que marketing no tenga que volver a
    // sumarla de otra hoja (ver el bloque de abajo).
    const ventaPorFolio = {};
    out.forEach(x => {
      const k = norm(x.ref);
      if (!k) return;
      ventaPorFolio[k] = (ventaPorFolio[k] || 0) + (x.venta || 0);
    });

    // ===== Marketing (misma base, otra pestaña; por pedido) =====
    let marketing = [];
    try {
      const mk = await leer('marketing');
      const Hm = mk.headers;
      const mF   = col(Hm, 'Fecha del Cierre', 'Fecha');
      const mRef = col(Hm, 'No. de Referencia', 'Folio', 'Referencia');
      const mTot = colMonto(Hm, mk.rows, ['Total con envio sin impuestos', 'Total con envío sin impuestos', 'Total Pedido', 'Total']);
      const mCli = col(Hm, 'Cliente');
      const mCity = col(Hm, 'Ciudad');
      const mProy = col(Hm, 'Proyecto');
      const mComo = col(Hm, 'Cómo Llego', 'Cómo Llegó', 'Como Llego', 'Como Llegó');
      const mLin  = col(Hm, 'Línea de Negocio', 'Linea de Negocio');
      const mTL   = col(Hm, 'Tipo de Línea', 'Tipo de Linea');
      const mShow = col(Hm, 'Showroom');
      const mHap  = col(Hm, 'Happening');
      const lim  = (v) => { const s = txt(v); return s ? s : 'Sin especificar'; };
      const limH = (v) => { const s = txt(v); const n = s.toLowerCase(); return (!s || n === 'na' || n === 'n/a' || n === '-') ? 'Sin especificar' : s; };
      // "SI", "Si", "sí", "SÍ", "x", "TRUE" y "1" son la misma respuesta. Sin
      // estandarizarlas, cada forma de escribirla salía como una categoría
      // distinta en las gráficas y el conteo quedaba repartido entre cinco.
      const siNo = (v) => {
        const n = norm(v);
        if (!n || n === 'na' || n === 'n/a' || n === '-' || n === 'sin especificar') return 'Sin especificar';
        if (/^(si|s|x|true|verdadero|1|yes|ya)$/.test(n)) return 'Sí';
        if (/^(no|n|false|falso|0|ninguno|nunca)$/.test(n)) return 'No';
        return txt(v);        // si dice otra cosa, se respeta tal cual
      };
      // 9 dic. Pau: *"en el resumen de marketing las ventas tipo son mayores a
      // las ventas Reales"*. Eran dos cosas sumándose, las dos reales:
      //
      // 1. **La pestaña Marketing trae el mismo folio varias veces.** Medido el
      //    9 dic: 18 folios repetidos en 2026, 20 renglones de más,
      //    $1,534,632.50 contados dos veces. La N5-26 está dos veces y la N1-26
      //    cuatro. Son los renglones duplicados del 19 nov (filas 384–403 y
      //    975–1004) que siguen en la hoja; el panel ya no los crea.
      // 2. **El total de esa pestaña trae IVA y el KPI de ventas va sin IVA.**
      //    Comparar $13,942,223.89 contra $11,784,794.00 iba a dar de más
      //    aunque no hubiera un solo repetido.
      //
      // Las dos se arreglan igual, y es el mismo criterio del cierre (585):
      // **se cuenta una vez por folio y el monto se toma de la venta**, no de la
      // pestaña. Así el resumen de marketing suma exactamente lo mismo que la
      // tarjeta de Ventas netas, que es lo que Pau esperaba.
      const vistos = {};
      marketing = mk.rows.map(r => {
        const folio = mRef ? norm(r[mRef]) : '';
        // De un folio repetido manda el primer renglón que traiga respuestas
        if (folio) {
          if (vistos[folio]) return null;
          vistos[folio] = true;
        }
        const propio = mTot ? num(r[mTot]) : null;
        // La venta de verdad, sin IVA. Si el folio no está en ventas (una
        // cotización, o un folio viejo), se usa el de la pestaña como respaldo.
        const real = folio && ventaPorFolio[folio] != null ? ventaPorFolio[folio] : null;
        return { r, folio, tot: real != null ? real : propio, propio };
      }).filter(Boolean).map(({ r, folio, tot, propio }) => ({
        d:    mF ? fechaNum(r[mF]) : null,
        folio: folio,
        tot:  tot,
        // Lo que decía la pestaña, para poder reportar el descuadre sin
        // esconderlo: no se usa para sumar.
        totHoja: propio,
        city: mCity ? lim(r[mCity]) : 'Sin especificar',
        proy: mProy ? lim(r[mProy]) : 'Sin especificar',
        como: mComo ? lim(r[mComo]) : 'Sin especificar',
        lin:  mLin ? lim(r[mLin]) : 'Sin especificar',
        tl:   mTL ? lim(r[mTL]) : 'Sin especificar',
        show: mShow ? siNo(r[mShow]) : 'Sin especificar',
        hap:  mHap ? siNo(r[mHap]) : 'Sin especificar',
        cli:  mCli ? txt(r[mCli]) : ''
      })).filter(x => x.d !== null && x.tot !== null);
    } catch (e) { marketing = []; }

    // ===== Metas mensuales =====
    let metas = [];
    try {
      const mt = await leer('metas');
      const Ht = mt.headers;
      const tPer = col(Ht, 'Periodo', 'Fecha del Cierre', 'Fecha');
      const tMes = col(Ht, 'Mes');
      const tMV  = col(Ht, 'Meta Ventas', 'Meta de Ventas', 'Meta ventas');
      const tMU  = col(Ht, 'Meta Utilidad Bruta', 'Meta Utilidad', 'Meta de Utilidad');
      const numG = (v) => { const s = String(v == null ? '' : v).replace(/[^0-9.]/g, ''); const n = parseFloat(s); return isNaN(n) ? 0 : n; };
      metas = mt.rows.map(r => {
        const f = tPer ? fechaNum(r[tPer]) : null;
        let anio = null, mes = null;
        if (f !== null) { anio = Math.floor(f / 10000); mes = Math.floor(f / 100) % 100; }
        if ((!mes) && tMes) mes = parseInt(numG(r[tMes]), 10) || null;
        return { anio: anio, mes: mes, mv: tMV ? numG(r[tMV]) : 0, mu: tMU ? numG(r[tMU]) : 0 };
      }).filter(x => x.anio && x.mes && (x.mv || x.mu));
    } catch (e) { metas = []; }

    // ===== Cuentas por Cobrar — el PEDIDO completo (pestaña CxC) =====
    // Aquí cada fila es un pedido entero (en VENTAS cada fila es un producto).
    // Se mandan las filas con fecha para que el dashboard respete el filtro de periodo.
    let cxc = { ok: false, motivo: '', cols: {}, headers: [], rows: [] };
    try {
      const cx = await leer('fin_cxc');
      const Hc = cx.headers;
      if (!Hc.length) throw new Error('No se pudo leer la pestaña CxC (¿compartida con la cuenta de servicio?).');

      // Los montos vienen como  -$ 1,234.00-  ; los sobrepagos como  -$ -930.00-
      const numCx = (v) => {
        let t = String(v == null ? '' : v).replace(/[$\s]/g, '');
        if (t.charAt(0) === '-') t = t.slice(1);
        if (t.charAt(t.length - 1) === '-') t = t.slice(0, -1);
        const neg = t.charAt(0) === '-';
        const n = parseFloat(t.replace(/[^0-9.]/g, ''));
        return isNaN(n) ? 0 : (neg ? -n : n);
      };
      const cRef  = col(Hc, 'No. de Referencia', 'No de Referencia', 'Referencia', 'Folio');
      const cCli  = col(Hc, 'Cliente');
      const cDesp = col(Hc, 'Despacho');
      const cProd = col(Hc, 'Productos', 'Producto');
      const cTot  = col(Hc, 'Total con envío', 'Total con envio') || col(Hc, 'Total Pedido', 'Total');
      const cPzs  = col(Hc, 'Productos', 'Piezas', 'Cantidad');       // número de piezas del pedido
      const cComo = col(Hc, 'Cómo entró la venta', 'Como entro la venta', 'Cómo Llegó');
      const cEnv  = col(Hc, 'Envio', 'Envío');
      const cPag  = col(Hc, 'Pagado');
      const cPC   = col(Hc, 'Por cobrar', 'Por Cobrar', 'Saldo');
      const cAnt  = col(Hc, 'Anticipo');
      const cFin  = col(Hc, 'Finiquito');
      const cFac  = col(Hc, 'Factura Si/No', 'Factura', 'Factura Si / No');
      const cFP   = col(Hc, 'Forma de pago', 'Forma de Pago', 'Método de pago');
      const cF    = col(Hc, 'Fecha del Cierre', 'Fecha');
      const cFE   = col(Hc, 'Fecha de Entrega', 'Fecha de entrega');
      const cMes  = col(Hc, 'Mes', 'MES');
      if (!cTot) throw new Error('No se encontró la columna de total del pedido. Encabezados: ' + Hc.filter(Boolean).join(' | '));

      // ===== Cobros reales desde la pestaña INGRESOS, ligados por folio =====
      const cobros = {};          // folio -> { monto, n }
      let ingresosOk = false, ingresosMotivo = '';
      try {
        const ing = await leer('fin_ingresos');
        if (!ing.headers.length) throw new Error('No se pudo leer la pestaña INGRESOS.');
        const Hi = ing.headers;
        const iDesc = col(Hi, 'Descripción', 'Descripcion', 'Concepto', 'Referencia', 'No. de Referencia');
        const iTot  = colMonto(Hi, ing.rows, ['Total', 'Monto', 'Importe', 'Pago']);
        if (!iDesc || !iTot) throw new Error('INGRESOS necesita una columna de descripción/folio y una de total.');
        ing.rows.forEach(r => {
          const d = txt(r[iDesc]);
          if (!d) return;
          // El folio puede venir solo o dentro de un texto ("Anticipo E12-26")
          const m = d.toUpperCase().match(/\b(COT-)?[A-Z]{1,2}\d+-\d{2}\b/);
          const f = m ? m[0] : d.toUpperCase();
          const monto = num(r[iTot]);
          if (monto === null) return;
          if (!cobros[f]) cobros[f] = { monto: 0, n: 0 };
          cobros[f].monto += monto;
          cobros[f].n++;
        });
        ingresosOk = true;
      } catch (e) { ingresosMotivo = String(e && e.message ? e.message : e); }

      const anioCx = new Date().getFullYear();
      const rows = [];
      let cancelados = 0;
      cx.rows.forEach(r => {
        const ref = cRef ? txt(r[cRef]) : '';
        const tot = numCx(r[cTot]);
        if (!ref && !tot) return;                        // fila vacía o de relleno
        // Pedidos cancelados: se cuentan aparte, no suman a facturado ni a cobranza
        const marca = norm((cPC ? txt(r[cPC]) : '') + ' ' + (cFE ? txt(r[cFE]) : ''));
        if (/cancelad/.test(marca)) { cancelados++; return; }
        const pagHoja = cPag ? numCx(r[cPag]) : 0;
        // Si hay cobros registrados en INGRESOS para este folio, ésos mandan
        const cob = cobros[String(ref).toUpperCase()];
        const pag = (ingresosOk && cob) ? cob.monto : pagHoja;
        const pc  = (ingresosOk && cob) ? (tot - cob.monto)
                                        : (cPC ? numCx(r[cPC]) : (tot - pagHoja));
        let d = cF ? fechaNum(r[cF]) : null;
        if (d === null && cMes) {                        // sin fecha: se usa el mes (día 1)
          const m = mesDeTexto(r[cMes]);
          if (m) d = anioCx * 10000 + m * 100 + 1;
        }
        rows.push({
          d: d,
          dias: d !== null ? _diasDesde(d) : null,
          f:    cF ? txt(r[cF]) : '',
          fe:   cFE ? txt(r[cFE]) : '',
          ref:  ref,
          cli:  cCli ? txt(r[cCli]) : '',
          desp: cDesp ? txt(r[cDesp]) : '',
          prod: cProd ? txt(r[cProd]) : '',
          tot:  tot,
          env:  cEnv ? numCx(r[cEnv]) : 0,
          pzs:  cPzs ? (parseInt(String(r[cPzs]).replace(/[^0-9]/g, ''), 10) || 0) : 0,
          pag:  pag,
          pc:   pc,
          pagHoja: pagHoja,
          cobros: (cob ? cob.n : 0),
          difiere: (ingresosOk && cob && Math.abs(cob.monto - pagHoja) > 1),
          ant:  cAnt ? numCx(r[cAnt]) : 0,
          fin:  cFin ? numCx(r[cFin]) : 0,
          como: cComo ? (txt(r[cComo]) || 'Sin especificar') : 'Sin especificar',
          fac:  cFac ? (txt(r[cFac]) || 'Sin especificar') : 'Sin especificar',
          fp:   cFP ? (txt(r[cFP]) || 'Sin especificar') : 'Sin especificar'
        });
      });

      cxc = {
        ok: true, motivo: '',
        cols: { ref: cRef || '', total: cTot, pagado: cPag || '', porCobrar: cPC || '',
                fecha: cF || '', mes: cMes || '', piezas: cPzs || '', como: cComo || '' },
        headers: Hc.filter(Boolean),
        cancelados: cancelados,
        ingresosOk: ingresosOk,
        ingresosMotivo: ingresosMotivo,
        conDiferencia: rows.filter(x => x.difiere).length,
        conFecha: rows.filter(x => x.d !== null).length,
        rows: rows
      };
    } catch (e) {
      cxc = { ok: false, motivo: String(e && e.message ? e.message : e), cols: {}, headers: [], rows: [] };
    }

    // ===== Embudo nuevo: leads -> cotizaciones -> ventas =====
    let embudo = { ok: false, motivo: '' };
    try {
      const [cot, lds, shw] = await Promise.all([leer('cotizaciones'), leer('leads'), leer('showroom')]);
      const Hq = cot.headers;
      if (!Hq.length) throw new Error('Todavía no hay pestaña de COTIZACIONES con datos.');
      const qRef = col(Hq, 'No. de Referencia', 'Folio');
      const qSt  = col(Hq, 'Status');
      const qF   = col(Hq, 'Fecha del Cierre', 'Fecha');
      const qCli = col(Hq, 'Cliente');
      const qTipo = col(Hq, 'TIPO CLIENTE', 'Tipo Cliente');
      const qVia = col(Hq, 'Forma de Contacto');
      const qSR  = col(Hq, 'Visito Showroom', 'Visitó Showroom');
      const qCant = col(Hq, 'Cantidad'), qPU = col(Hq, 'Precio Unitario'), qEnv = col(Hq, 'Envio', 'Envío');

      // Una cotización = un folio, aunque tenga varios productos
      const porFolio = {};
      cot.rows.forEach(r => {
        const f = qRef ? txt(r[qRef]) : '';
        if (!f) return;
        if (!porFolio[f]) porFolio[f] = { total: 0, st: '', d: null, cli: '', tipo: '', via: '', sr: '' };
        const q = porFolio[f];
        q.total += (num(r[qCant]) || 0) * (num(r[qPU]) || 0) + (qEnv ? (num(r[qEnv]) || 0) : 0);
        if (!q.st && qSt) q.st = txt(r[qSt]);
        if (q.d === null && qF) q.d = fechaNum(r[qF]);
        if (!q.cli && qCli) q.cli = txt(r[qCli]);
        if (!q.tipo && qTipo) q.tipo = txt(r[qTipo]);
        if (!q.via && qVia) q.via = txt(r[qVia]);
        if (!q.sr && qSR) q.sr = txt(r[qSR]);
      });

      const lF = lds.headers.length ? col(lds.headers, 'Fecha') : null;
      const lVia = lds.headers.length ? col(lds.headers, 'Cómo llegó', 'Como llego') : null;
      const sF = shw.headers.length ? col(shw.headers, 'Fecha') : null;

      embudo = {
        ok: true, motivo: '',
        cotizaciones: Object.keys(porFolio).map(f => ({
          folio: f, d: porFolio[f].d, cli: porFolio[f].cli, total: porFolio[f].total,
          st: porFolio[f].st || 'Pendiente',
          cat: /vendida/i.test(porFolio[f].st) ? 'vendida'
             : (/rechazad/i.test(porFolio[f].st) ? 'rechazada' : 'abierta'),
          tipo: porFolio[f].tipo || 'Sin especificar',
          via: porFolio[f].via || 'Sin especificar',
          sr: siNoGlobal(porFolio[f].sr)
        })),
        leads: lds.rows.map(r => ({
          d: lF ? fechaNum(r[lF]) : null,
          via: lVia ? (txt(r[lVia]) || 'Sin especificar') : 'Sin especificar'
        })).filter(x => x.d !== null || lF === null),
        showroom: shw.rows.map(r => ({ d: sF ? fechaNum(r[sF]) : null })).filter(x => x.d !== null || sF === null)
      };
    } catch (e) {
      embudo = { ok: false, motivo: String(e && e.message ? e.message : e),
                 cotizaciones: [], leads: [], showroom: [] };
    }

    // ===== Funnel de ventas (bitácora de contactos "Montse 2026") =====
    let funnel = { ok: false, motivo: '', rows: [], cols: {}, headers: [], estatus: [], descartadas: 0 };
    try {
      const cfgF = core.areaCfg ? await core.areaCfg('funnel') : core.SHEETS.funnel;
      if (!cfgF || !cfgF.id) throw new Error('El área "funnel" no tiene archivo configurado en lib/core.js.');
      let raw;
      try { raw = await core.readRange(cfgF.id, cfgF.sheetName); }
      catch (e) {
        throw new Error('No se pudo leer "' + cfgF.sheetName + '". Comparte el archivo con la cuenta de servicio ' +
          'y revisa el nombre de la pestaña. (' + (e.message || e) + ')');
      }
      if (!raw || !raw.length) throw new Error('La pestaña "' + cfgF.sheetName + '" está vacía.');

      const hrF = (cfgF.headerRow && cfgF.headerRow > 1) ? (cfgF.headerRow - 1) : 0;
      const Hf = (raw[hrF] || []).map(h => String(h).trim());
      const Rf = [];
      for (let i = hrF + 1; i < raw.length; i++) {
        const fila = raw[i] || [];
        if (!Hf.some((_, j) => txt(fila[j]) !== '')) continue;
        const o = {};
        Hf.forEach((h, j) => { o[h] = (fila[j] != null) ? fila[j] : ''; });
        Rf.push(o);
      }

      // Año de la pestaña ("Montse 2026") para las fechas que solo traen día y mes
      const mAnio = String(cfgF.sheetName).match(/(20\d{2})/);
      const anioF = mAnio ? +mAnio[1] : new Date().getFullYear();

      const cMes  = col(Hf, 'MES', 'Mes');
      const cPrio = col(Hf, 'Prioridad');
      const cCliF = col(Hf, 'Cliente');
      const cDesp = col(Hf, 'Despacho');
      const cTipo = col(Hf, 'TIPO CLIENTE', 'Tipo Cliente', 'Tipo de Cliente');
      const cVia  = col(Hf, 'Forma de Contacto', 'Forma de contacto');
      const cFcon = col(Hf, 'Fecha contacto', 'Fecha de contacto', 'Fecha');
      const cSR   = col(Hf, 'Visito Showroom', 'Visitó Showroom', 'Visito showroom');
      const cEtap = col(Hf, 'Cotización', 'Cotizacion');
      const cEst  = col(Hf, 'Estatus', 'Status', 'Estado');
      const cVV   = col(Hf, 'Valor Venta', 'Valor venta');
      const cVC   = col(Hf, 'Valor Cotización', 'Valor Cotizacion', 'Valor cotización');
      if (!cMes || !cCliF) throw new Error('No se encontraron las columnas MES / Cliente. Encabezados leídos: ' + Hf.filter(Boolean).join(' | '));

      const est = {};
      let descartadas = 0;
      const rowsF = [];
      Rf.forEach(r => {
        const mes = mesDeTexto(r[cMes]);
        const cli = txt(r[cCliF]);
        // Filas de sección ("ABRIL (pautas)", "SHOWROOM VISITAS", "JUNIO") y filas incompletas
        if (!mes || !cli) { descartadas++; return; }

        const lbl  = cEst ? txt(r[cEst]) : '';
        const prio = cPrio ? txt(r[cPrio]) : '';
        let res = clasifPor(F_RESULT, lbl) || 'sin';
        if (res === 'sin' && /no interesad/.test(norm(prio))) res = 'perdida';
        const etapa = (cEtap ? clasifPor(F_ETAPA, r[cEtap]) : null) || 'sin';

        if (lbl) { if (!est[lbl]) est[lbl] = { lbl: lbl, cat: res, n: 0 }; est[lbl].n++; }

        rowsF.push({
          d:     fechaFunnel(cFcon ? r[cFcon] : '', mes, anioF),
          mes:   mes,
          cli:   cli,
          desp:  cDesp ? txt(r[cDesp]) : '',
          tipo:  cTipo ? (txt(r[cTipo]) || 'Sin especificar') : 'Sin especificar',
          via:   cVia ? (txt(r[cVia]) || 'Sin especificar') : 'Sin especificar',
          sr:    cSR ? (txt(r[cSR]) || 'Sin especificar') : 'Sin especificar',
          prio:  prio || 'Sin especificar',
          etapa: etapa,
          res:   res,
          lbl:   lbl || 'Sin estatus',
          vv:    cVV ? num(r[cVV]) : null,
          vc:    cVC ? num(r[cVC]) : null
        });
      });

      funnel = {
        ok: true, motivo: '',
        pestana: cfgF.sheetName, filaEncabezados: hrF + 1, anio: anioF,
        headers: Hf.filter(Boolean),
        cols: { mes: cMes, cliente: cCliF, etapa: cEtap || '', estatus: cEst || '',
                valorVenta: cVV || '', valorCotizacion: cVC || '', fecha: cFcon || '' },
        descartadas: descartadas,
        estatus: Object.keys(est).map(k => est[k]).sort((a, b) => b.n - a.n),
        rows: rowsF
      };
    } catch (e) {
      funnel = { ok: false, motivo: String(e && e.message ? e.message : e), rows: [], cols: {}, headers: [], estatus: [], descartadas: 0 };
    }

    // ===== Flujo del año: qué entró y qué salió, por concepto =====
    // Los traspasos entre cuentas propias no son ingreso ni gasto: solo mueven dinero.
    let flujo = null;
    try {
      // No son flujo real: mueven dinero entre cuentas propias.
      // Pagar la tarjeta no es un gasto (el gasto fue cuando se usó la tarjeta).
      const NO_ES_FLUJO = /traspaso|transferencia entre cuentas|entre cuentas|movimiento interno|pago de tarjeta|pago a tarjeta|pago tarjeta|pago de tarjetas|tarjeta de credito|tarjeta de credito/i;
      const anioF2 = new Date().getFullYear();

      // INGRESOS y EGRESOS viven SOLO en el archivo de finanzas. Leer también
      // Operación 2026 duplicaba cada movimiento y disparaba los totales.
      const [a1, a2] = await Promise.all([leer('fin_ingresos'), leer('fin_egresos')]);
      const partesIng = a1.headers.length ? [a1] : [];
      const partesEgr = a2.headers.length ? [a2] : [];

      const resumir = (partes) => {
        const porConcepto = {}, porMes = {}, vistos = {};
        let total = 0, traspasos = 0, nTraspasos = 0, sinFecha = 0, repetidos = 0, montoRepetido = 0;
        partes.forEach(P => {
          const Hf2 = P.headers;
          const cCon = col(Hf2, 'Concepto');
          const cCat = col(Hf2, 'Categoría', 'Categoria');
          const cTot2 = col(Hf2, 'Total', 'Monto', 'Importe');
          const cFec2 = col(Hf2, 'Fecha');
          const cDes2 = col(Hf2, 'Descripción', 'Descripcion');
          if (!cTot2) return;
          P.rows.forEach(r => {
            const m = num(r[cTot2]);
            if (m === null || !m) return;
            const d = cFec2 ? fechaNum(r[cFec2]) : null;
            if (d === null) { sinFecha++; return; }
            if (Math.floor(d / 10000) !== anioF2) return;
            const etiqueta = txt(cCon ? r[cCon] : '') || txt(cCat ? r[cCat] : '') || 'Sin concepto';
            const texto = norm(etiqueta + ' ' + txt(cDes2 ? r[cDes2] : '') + ' ' +
                               txt(cCat ? r[cCat] : ''));
            if (NO_ES_FLUJO.test(texto)) { traspasos += m; nTraspasos++; return; }
            // Mismo día, mismo monto y mismo texto: es el mismo movimiento capturado dos veces
            const huella = d + '|' + m.toFixed(2) + '|' + norm(texto).slice(0, 60);
            if (vistos[huella]) { repetidos++; montoRepetido += m; return; }
            vistos[huella] = true;
            total += m;
            if (!porConcepto[etiqueta]) porConcepto[etiqueta] = { concepto: etiqueta, monto: 0, n: 0 };
            porConcepto[etiqueta].monto += m;
            porConcepto[etiqueta].n++;
            const mm = Math.floor(d / 100) % 100;
            porMes[mm] = (porMes[mm] || 0) + m;
          });
        });
        const lista = Object.keys(porConcepto).map(k => porConcepto[k])
          .map(x => ({ concepto: x.concepto, monto: Math.round(x.monto * 100) / 100, n: x.n }))
          .sort((a, b) => b.monto - a.monto);
        return {
          total: Math.round(total * 100) / 100,
          traspasos: Math.round(traspasos * 100) / 100, nTraspasos,
          repetidos, montoRepetido: Math.round(montoRepetido * 100) / 100,
          conceptos: lista,
          porMes: Array.from({ length: 12 }, (_, i) => ({
            mes: i + 1, monto: Math.round((porMes[i + 1] || 0) * 100) / 100
          }))
        };
      };

      const ingresos = resumir(partesIng);
      const egresos = resumir(partesEgr);
      flujo = {
        anio: anioF2,
        ingresos, egresos,
        resultado: Math.round((ingresos.total - egresos.total) * 100) / 100,
        porMes: Array.from({ length: 12 }, (_, i) => ({
          mes: i + 1,
          ingresos: ingresos.porMes[i].monto,
          egresos: egresos.porMes[i].monto,
          resultado: Math.round((ingresos.porMes[i].monto - egresos.porMes[i].monto) * 100) / 100
        })).filter(x => x.ingresos || x.egresos)
      };
    } catch (e) {
      flujo = { error: String(e && e.message ? e.message : e) };
    }

    return res.status(200).json({ ventas: out, marketing: marketing, metas: metas, cxc: cxc, funnel: funnel, embudo: embudo, flujo: flujo, sinCosto: sinCosto });
  } catch (e) { return res.status(500).json({ error: e.message }); }
};
