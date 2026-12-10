// ===== Comisiones de los representantes de venta =====
//
// Val, 12 nov: *"me gustaría que en este apartado de ventas se incluyan las
// comisiones a los representantes de venta… es importante que este despliegue
// solo lo puedan visualizar los admin, ya que es info sensible"*.
//
// **Úrsula**, al mes:
//   de $1 a $1,100,000 → 1%
//   al alcanzar $1,100,000 → 2%
//   al superar $1,500,000 → 3%
// El escalón se aplica **sobre todas sus ventas del mes**, no solo sobre el
// excedente (confirmado por Val). O sea que vender $1,100,000 paga $22,000 y
// vender $1,099,999 paga $11,000: cruzar la raya vale $11,000. Está hecho así
// a propósito.
//
// **Nico**: 1% de **las ventas que él cerró**, y se le paga por trimestre. Más
// un bono trimestral que captura un admin, topado a $15,000.
//
// La base de cálculo es el **total sin IVA y sin envío**: lo que de verdad entra
// a la empresa por el mueble. Sale de `Total Pedido − Impuestos`, que ya viene
// con el descuento aplicado.
//
// Las cotizaciones y las ventas canceladas no cuentan.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
               'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const txt = (v) => String(v == null ? '' : v).trim();
function norm(s) {
  return txt(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}
function num(v) {
  if (typeof v === 'number') return v;
  const s = String(v == null ? '' : v).replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function fechaMs(v) {
  const t = txt(v);
  if (!t) return 0;
  if (/^\d+(\.\d+)?$/.test(t)) {
    const n = parseFloat(t);
    if (n > 20000 && n < 80000) return Date.UTC(1899, 11, 30) + n * 86400000;
  }
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
  if (m) { let a = +m[3]; if (a < 100) a += 2000; return Date.UTC(a, +m[2] - 1, +m[1]); }
  m = norm(t).match(/^(\d{1,2})\s*(?:de\s+)?([a-z]+)\s*(?:de\s+)?(\d{4})/);
  if (m) { const i = MESES.indexOf(m[2]); if (i >= 0) return Date.UTC(+m[3], i, +m[1]); }
  const d = new Date(t);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

// ===== Quién cobra comisión y con qué regla =====
//
// Se identifica por el nombre que trae la columna Vendedor, sin acentos ni
// mayúsculas, y por cualquier apodo con el que lo capturen. Si mañana entra
// alguien más, se agrega aquí y en ningún otro lado.
// `usuarios` son las cuentas del ERP con las que esa persona entra. Sirven para
// que cada quien vea SOLO lo suyo cuando se prenda COMISIONES_CADA_QUIEN.
//
// Hoy Úrsula y Nico entran con cuentas **compartidas** (`comercialperch`,
// `operativoperch`), y Camila usa la misma que Úrsula. Con un usuario compartido
// no hay manera de saber quién está del otro lado, así que esas cuentas NO se
// listan aquí a propósito: haría que Camila viera las comisiones de Úrsula.
// Cuando cada quien tenga su usuario, se agrega aquí y ya.
const REGLAS = [
  {
    quien: 'Ursula Garcia',
    comoLoEscriben: ['ursula garcia', 'ursula', 'úrsula', 'ursula g', 'ursula garcía'],
    usuarios: ['ursula', 'ursula.garcia', 'ursulaperch'],
    periodo: 'mes',
    // Pau, 9 dic: *"la de Úrsula se mide por ingresos, ya sean anticipos o
    // finiquitos, y no por la 'venta' del mes"*. Tenía razón en el fondo: se le
    // paga de lo que entró, no de lo que se firmó.
    //
    // Val eligió el criterio mixto: **el escalón lo fija la venta cerrada del
    // mes y el pago se calcula sobre lo cobrado**. Así una venta grande sigue
    // valiendo el escalón que ganó —que es el incentivo— pero no se paga
    // comisión de dinero que todavía no entra.
    //
    // Noviembre 2026, con los tres criterios, para que se vea qué está en juego:
    //   · venta del mes $1,507,047.41 → 3% → $45,211.42  (como estaba)
    //   · cobrado del mes $1,327,116.44 sin IVA → 2% → $26,542.33
    //   · **mixto: escalón 3% sobre lo cobrado → $39,813.49**  ← este
    //
    // Lo cobrado se mide SIN IVA, con la proporción de cada venta (base/total),
    // no con un 1.16 parejo: así un pedido con envío exento no paga de más.
    pagaSobre: 'cobrado',
    // Se evalúan de abajo hacia arriba: gana el último que se cumpla.
    escalones: [
      { desde: 0, pct: 1 },
      { desde: 1100000, pct: 2 },                  // "al ALCANZAR": entra en 1,100,000
      { desde: 1500000, pct: 3, estricto: true }   // "al SUPERAR": entra arriba de 1,500,000
    ]
  },
  {
    quien: 'Nico Mendez',
    comoLoEscriben: ['nico mendez', 'nico', 'nicolas mendez', 'nico méndez'],
    usuarios: ['nico', 'nico.mendez', 'nicoperch'],
    // Val, 13 nov: *"para las comisiones de Nico considerar la venta total para
    // él (del mes)"*. O sea **toda la venta de Perch**, no solo los folios que
    // él cerró — que era casi nada, porque Nico es de operación. Se calcula por
    // mes, siempre al 1%, y se le paga por trimestre: por eso el desglose
    // mensual lleva abajo el total del trimestre, que es lo que se deposita.
    base: 'todas',
    periodo: 'mes',
    agrupaEn: 'trimestre',
    escalones: [{ desde: 0, pct: 1 }],
    // Val, 13 nov: *"el tope es 15 mil mensual, pero el pago se hace de manera
    // trimestral"*. O sea que el tope **no** es de un bono aparte: es del 1%, y
    // se mide **mes por mes**. Un mes de $2,000,000 de venta daría $20,000 de
    // 1%, pero se pagan $15,000. Y el trimestre no se vuelve a topar: es la
    // suma de los tres meses ya topados, así que puede llegar a $45,000.
    topeComision: 15000
  }
];

function reglaDe(vendedor) {
  const v = norm(vendedor);
  if (!v) return null;
  for (const r of REGLAS) {
    if (r.comoLoEscriben.some(x => norm(x) === v)) return r;
  }
  return null;
}

// ¿De quién es esta cuenta del ERP? Null si es una cuenta compartida o de
// cualquier otra persona: entonces no ve comisiones de nadie.
function vendedorDeUsuario(usuario) {
  const u = norm(usuario);
  if (!u) return null;
  for (const r of REGLAS) {
    if ((r.usuarios || []).some(x => norm(x) === u)) return r.quien;
  }
  return null;
}

// El porcentaje que toca, según cuánto vendió en el periodo
function pctDe(regla, total) {
  let pct = 0;
  for (const e of regla.escalones) {
    const entra = e.estricto ? total > e.desde : total >= e.desde;
    if (entra) pct = e.pct;
  }
  return pct;
}

// Cuánto falta para el siguiente escalón. Sirve para que el vendedor sepa qué
// tan cerca está: en esta regla, $1 puede valer $11,000.
function siguienteEscalon(regla, total) {
  for (const e of regla.escalones) {
    const entra = e.estricto ? total > e.desde : total >= e.desde;
    if (!entra) {
      return { desde: e.desde, pct: e.pct, falta: Math.max(0, e.desde - total) +
               (e.estricto ? 0.01 : 0) };
    }
  }
  return null;
}

// La base de una venta: total sin IVA y sin envío
function baseDeVenta(r, col) {
  const total = num(r[col.total]);
  const imp = col.impuestos ? num(r[col.impuestos]) : 0;
  if (total && imp) return total - imp;
  if (total) return total / 1.16;                // sin columna de impuestos
  // Último recurso: precio sin IVA menos descuentos
  const sinIva = col.sinIva ? num(r[col.sinIva]) * num(r[col.cantidad] || 1) : 0;
  const desc = col.descuentos ? num(r[col.descuentos]) : 0;
  return Math.max(0, sinIva - desc);
}

const periodoDe = (ms, tipo) => {
  const d = new Date(ms);
  const a = d.getUTCFullYear(), m = d.getUTCMonth();
  return tipo === 'trimestre'
    ? { clave: a + '-T' + (Math.floor(m / 3) + 1),
        nombre: 'T' + (Math.floor(m / 3) + 1) + ' ' + a, anio: a }
    : { clave: a + '-' + String(m + 1).padStart(2, '0'),
        nombre: MESES[m] + ' ' + a, anio: a };
};

// ===== El cálculo =====
//
// `filas` son los renglones de Ventas ya leídos; `col` dice cómo se llama cada
// columna; `bonos` es lo que el admin capturó, por vendedor y periodo.
function calcular(filas, col, bonos, opciones) {
  const op = opciones || {};
  const esCotizacion = op.esCotizacion || (() => false);
  const porVendedor = {};

  // Primero se limpian las ventas una sola vez, y luego cada regla toma las
  // suyas: unas miran solo lo que esa persona cerró, otras **toda** la venta.
  const limpias = [];
  (filas || []).forEach(r => {
    const status = col.status ? txt(r[col.status]) : '';
    const folio = col.folio ? txt(r[col.folio]) : '';
    if (esCotizacion(folio, status)) return;              // una cotización no es venta
    if (/cancelad|anulad/i.test(status)) return;          // lo cancelado no se comisiona
    const ms = fechaMs(r[col.fecha]);
    if (!ms) return;
    limpias.push({
      ms, folio, quien: reglaDe(txt(r[col.vendedor])),
      base: baseDeVenta(r, col), total: num(r[col.total]),
      piezas: col.cantidad ? num(r[col.cantidad]) : 0
    });
  });

  // El grupo de un vendedor en un periodo. Se saca aparte porque ahora hay dos
  // cosas que pueden crearlo: una venta cerrada y un cobro recibido, y un mes
  // puede traer lo uno sin lo otro.
  const grupoDe = (regla, per) => {
    const k = regla.quien + '|' + per.clave;
    return porVendedor[k] = porVendedor[k] || {
      vendedor: regla.quien, periodo: per.clave, periodoNombre: per.nombre,
      tipo: regla.periodo, anio: per.anio, ventas: 0, base: 0, piezas: 0, folios: {},
      cobrado: 0, cobradoBruto: 0, nCobros: 0
    };
  };

  REGLAS.forEach(regla => {
    const suyas = regla.base === 'todas'
      ? limpias                                           // toda la venta de Perch
      : limpias.filter(x => x.quien && x.quien.quien === regla.quien);
    suyas.forEach(x => {
      const g = grupoDe(regla, periodoDe(x.ms, regla.periodo));
      g.base += x.base;
      g.ventas += x.total;
      g.piezas += x.piezas;
      if (x.folio) g.folios[x.folio] = 1;
    });
  });

  // ===== Lo cobrado, para las reglas que pagan sobre ingresos =====
  //
  // Cada cobro entra en el periodo de SU fecha de pago, no en el de la venta:
  // un finiquito de noviembre de una venta de septiembre cuenta en noviembre.
  // De quién es el cobro lo dice el folio: el vendedor que cerró esa venta.
  const deFolio = {};
  limpias.forEach(x => {
    if (!x.folio) return;
    const k = norm(x.folio);
    const f = deFolio[k] = deFolio[k] || { quien: null, base: 0, total: 0 };
    if (!f.quien && x.quien) f.quien = x.quien;
    f.base += x.base;
    f.total += x.total;
  });
  (op.cobros || []).forEach(c => {
    const f = deFolio[norm(c.folio)];
    if (!f || !f.quien || f.quien.pagaSobre !== 'cobrado') return;
    const monto = num(c.monto);
    if (!monto || !c.ms) return;
    const g = grupoDe(f.quien, periodoDe(c.ms, f.quien.periodo));
    // Sin IVA, con la proporción real de esa venta
    g.cobrado += f.total > 0 ? monto * (f.base / f.total) : monto / 1.16;
    g.cobradoBruto += monto;
    g.nCobros++;
  });

  const bonoDe = (vendedor, periodo) => {
    const k = norm(vendedor) + '|' + txt(periodo);
    const b = (bonos || {})[k];
    return b ? num(b.bono) : 0;
  };

  const salida = Object.keys(porVendedor).map(k => {
    const g = porVendedor[k];
    const regla = reglaDe(g.vendedor);
    // El escalón SIEMPRE lo fija la venta cerrada del mes. Lo que cambia según
    // la regla es sobre qué se aplica: la venta, o lo que de verdad se cobró.
    const pct = pctDe(regla, g.base);
    const porCobros = regla.pagaSobre === 'cobrado';
    const sobre = porCobros ? g.cobrado : g.base;
    const sinTope = sobre * pct / 100;
    const topeCom = regla.topeComision || 0;
    const comision = topeCom ? Math.min(sinTope, topeCom) : sinTope;
    // El bono se paga en el periodo que diga la regla. Si la comisión se calcula
    // por mes pero el bono es del trimestre, el renglón del mes NO lleva bono:
    // iría tres veces. Va en el resumen del trimestre.
    const tope = (regla.bonoTope && !regla.agrupaEn) ? regla.bonoTope : 0;
    // Solo cobra bono quien lo tiene en su regla. Si no, un renglón capturado
    // por error en la pestaña Comisiones le pagaría un bono a quien no le toca.
    const bonoCrudo = tope ? bonoDe(g.vendedor, g.periodo) : 0;
    const bono = tope ? Math.min(bonoCrudo, tope) : bonoCrudo;
    return {
      vendedor: g.vendedor, periodo: g.periodo, periodoNombre: g.periodoNombre,
      tipo: g.tipo, anio: g.anio,
      ventas: Math.round(g.ventas * 100) / 100,
      base: Math.round(g.base * 100) / 100,
      folios: Object.keys(g.folios).length,
      piezas: Math.round(g.piezas),
      // Lo cobrado en el mes, que es sobre lo que se paga cuando la regla lo dice
      pagaSobre: porCobros ? 'cobrado' : 'venta',
      cobrado: Math.round(g.cobrado * 100) / 100,
      cobradoBruto: Math.round(g.cobradoBruto * 100) / 100,
      nCobros: g.nCobros,
      sobre: Math.round(sobre * 100) / 100,
      pct,
      comision: Math.round(comision * 100) / 100,
      comisionSinTope: Math.round(sinTope * 100) / 100,
      topeComision: topeCom,
      comisionTopada: topeCom > 0 && sinTope > topeCom,
      bono: Math.round(bono * 100) / 100,
      bonoTope: tope,
      bonoRecortado: tope > 0 && bonoCrudo > tope,
      total: Math.round((comision + bono) * 100) / 100,
      siguiente: siguienteEscalon(regla, g.base)
    };
  });

  salida.sort((a, b) => a.vendedor === b.vendedor
    ? (a.periodo < b.periodo ? 1 : -1)
    : (a.vendedor < b.vendedor ? -1 : 1));
  return salida;
}

// ===== El total que de verdad se deposita =====
//
// A Nico la comisión se le calcula por mes pero se le paga por trimestre. Esto
// junta sus meses y le suma el bono, que es del trimestre y no de cada mes.
function resumenes(filasCalculadas, bonos) {
  const out = [];
  REGLAS.forEach(regla => {
    if (!regla.agrupaEn) return;
    const suyas = (filasCalculadas || []).filter(f => f.vendedor === regla.quien);
    const porGrupo = {};
    suyas.forEach(f => {
      // Se reconstruye el trimestre a partir del mes (clave "2026-11")
      const m = String(f.periodo).match(/^(\d{4})-(\d{2})$/);
      if (!m) return;
      const t = Math.floor((+m[2] - 1) / 3) + 1;
      const clave = m[1] + '-T' + t;
      const g = porGrupo[clave] = porGrupo[clave] || {
        vendedor: regla.quien, periodo: clave, periodoNombre: 'T' + t + ' ' + m[1],
        tipo: regla.agrupaEn, anio: +m[1], base: 0, comision: 0, meses: [],
        topados: 0
      };
      g.base += f.base;
      // Ya vienen topados mes por mes. El trimestre NO se vuelve a topar.
      g.comision += f.comision;
      if (f.comisionTopada) g.topados++;
      g.meses.push(f.periodoNombre);
    });
    const tope = regla.bonoTope || 0;
    Object.keys(porGrupo).sort().reverse().forEach(k => {
      const g = porGrupo[k];
      const crudo = tope ? num(((bonos || {})[norm(regla.quien) + '|' + k] || {}).bono) : 0;
      const bono = tope ? Math.min(crudo, tope) : 0;
      out.push(Object.assign(g, {
        base: Math.round(g.base * 100) / 100,
        comision: Math.round(g.comision * 100) / 100,
        bono: Math.round(bono * 100) / 100,
        bonoTope: tope,
        bonoRecortado: tope > 0 && crudo > tope,
        total: Math.round((g.comision + bono) * 100) / 100
      }));
    });
  });
  return out;
}

module.exports = { calcular, resumenes, reglaDe, vendedorDeUsuario, pctDe,
                   siguienteEscalon, baseDeVenta, periodoDe, fechaMs, norm,
                   REGLAS, MESES };
