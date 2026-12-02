// El cierre del mes como tablero.
//
// El PDF de cierre es un documento: se manda, se archiva, se firma. Esto es para
// leerlo en pantalla, así que muestra otra cosa —pesos relativos, cómo se movió
// contra el mes pasado, de dónde vino cada peso— y deja el detalle largo para el
// PDF. Los dos salen del mismo cálculo.
//
//   ?action=cierre-html&mes=8&anio=2026
const cierre = require('./cierre');
const CFG = require('../config');
const T = require('../tablero');
const { notasDe } = require('./notas');

const MESL = ['enero','febrero','marzo','abril','mayo','junio','julio',
              'agosto','septiembre','octubre','noviembre','diciembre'];

module.exports = async (req, res) => {
  const q = req.query || {};
  let d = null, err = null;
  const captura = { status: (c) => ({ json: (o) => { if (c === 200) d = o; else err = o; return o; } }) };
  // soloDatos: se pide el cálculo sin armar el PDF, que es lo caro
  await cierre({ _body: { token: q.token, mes: +q.mes || undefined,
                          anio: +q.anio || undefined, soloDatos: true } }, captura);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (err || !d || !d.datos) {
    return res.status(200).send(T.tableroError('No se pudo armar el cierre',
      (err && err.error) || '', (err && err.pista) || ''));
  }
  const x = d.datos;
  const v = x.ventas || {};
  const cmp = x.comparacion || {};
  const emb = x.embudo || {};

  // ---- las cuatro cifras ----
  const kpis = [];
  kpis.push({ k: 'Vendido en el mes', v: T.dinero(v.total),
    f: cmp.ventasPct === null || cmp.ventasPct === undefined ? ''
       : (cmp.ventasPct >= 0 ? '+' : '') + cmp.ventasPct.toFixed(0) + '% vs el mes pasado (' +
         T.dinero(cmp.ventasPrev) + ')' });
  kpis.push({ k: 'Operaciones', v: T.numero(v.operaciones),
    f: 'ticket promedio ' + T.dinero(v.ticket) });
  if (v.utilidad != null) {
    kpis.push({ k: 'Utilidad', v: T.dinero(v.utilidad), hi: v.utilidad > 0, mal: v.utilidad <= 0,
      f: v.margenPct != null ? v.margenPct.toFixed(1) + '% de margen' : '' });
  } else {
    kpis.push({ k: 'Piezas', v: T.numero(v.piezas), f: 'entregadas o por entregar' });
  }
  kpis.push({ k: 'Acumulado del año', v: T.dinero(x.acumulado),
    f: 'a ' + MESL[(x.mesNumero || 1) - 1] });

  const bloques = [];

  // De dónde vino la venta del mes
  if (v.total) {
    const tramos = [];
    if (v.costo) tramos.push({ n: 'Costo', v: v.costo, color: '#8a7f6a' });
    if (v.utilidad != null && v.utilidad > 0)
      tramos.push({ n: 'Utilidad', v: v.utilidad, color: '#2f4f3e', texto: '#fff' });
    if (v.envios) tramos.push({ n: 'Envíos', v: v.envios, color: '#d8cfb8' });
    if (tramos.length > 1) {
      bloques.push({ tipo: 'split', titulo: 'En qué se convierte la venta',
        nota: T.dinero(v.total) + ' vendidos', tramos });
    }
  }

  // El año mes a mes, con el mes del cierre marcado por el tamaño de su barra
  if ((x.historico || []).length) {
    const vals = new Array(12).fill(0);
    x.historico.forEach(h => { vals[h.mes - 1] = h.total; });
    bloques.push({ tipo: 'seccion', titulo: 'El año mes a mes',
      nota: T.dinero(x.acumulado) + ' acumulados', filas: [],
      barrasMes: { valores: vals, desde: 1, hasta: 12 } });
  }

  // El embudo: de dónde salieron las ventas del mes
  if (emb.leads || emb.cotizaciones) {
    bloques.push({ tipo: 'seccion', titulo: 'El embudo del mes',
      nota: emb.conversion != null ? emb.conversion.toFixed(0) + '% de las cotizaciones cerraron' : '',
      formato: 'numero',
      filas: [
        { nombre: 'Leads nuevos', valor: emb.leads || 0 },
        { nombre: 'Visitas al showroom', valor: emb.visitas || 0 },
        { nombre: 'Cotizaciones', valor: emb.cotizaciones || 0 },
        { nombre: 'Ventas cerradas', valor: emb.ventas || 0 }
      ].filter(f => f.valor) });
  }

  const conPeso = (lista, campo) => lista.map(p => ({
    nombre: p.nombre || p.canal, valor: p[campo],
    detalle: v.total ? ((p[campo] / v.total) * 100).toFixed(1) + '% de la venta' : '',
    extra: p.piezas ? T.numero(p.piezas) + ' pzs'
           : (p.n ? T.numero(p.n) + (p.n === 1 ? ' venta' : ' ventas') : '')
  }));

  if ((x.productos || []).length) {
    bloques.push({ tipo: 'seccion', titulo: 'Qué se vendió',
      nota: T.numero(x.productos.length) + ' productos distintos',
      filas: conPeso(x.productos.slice(0, 12), 'total') });
  }
  if ((x.clientes || []).length) {
    bloques.push({ tipo: 'seccion', titulo: 'Quién compró',
      nota: T.numero(x.clientes.length) + ' clientes' +
            ((x.clientesNuevos || []).length ? ' · ' + x.clientesNuevos.length + ' nuevos' : ''),
      filas: conPeso(x.clientes.slice(0, 12), 'total') });
  }
  if ((x.marketing || []).length) {
    bloques.push({ tipo: 'seccion', titulo: 'De dónde llegaron',
      nota: 'por canal · ' + T.numero(x.marketing.reduce((a, c) => a + (c.n || 0), 0)) +
            ' ventas del mes',
      filas: conPeso(x.marketing, 'total') });
    // "Sin especificar 92.6%" no le sirve a nadie para ir a llenarlo. Las ventas
    // a las que les falta el dato, con su nombre, sí.
    const falta = x.marketingSinCanal || [];
    if (falta.length) {
      bloques.push({ tipo: 'tabla', titulo: 'Ventas sin "de dónde llegó"',
        nota: T.numero(falta.length) + ' de ' + T.numero(v.operaciones || 0),
        columnas: ['Pedido', 'Cliente', 'Venta'],
        filas: falta.slice(0, 20).map(f => ({
          concepto: f.folio, celdas: [f.cliente || '', f.total] })),
        pie: 'Se captura con el botón "De dónde llegó" de la tarjeta de la venta.' });
    }
  }

  // ---- Marketing del mes: los demás cortes ----
  const cortesM = (x.ventasReporte || {}).marketingMes || [];
  if (cortesM.length) {
    cortesM.forEach(c => {
      bloques.push({ tipo: 'seccion', titulo: c.titulo,
        nota: T.numero(c.filas.reduce((a, f) => a + f.operaciones, 0)) + ' ventas del mes',
        filas: c.filas.map(f => ({
          nombre: f.nombre, valor: f.venta,
          detalle: v.total ? ((f.venta / v.total) * 100).toFixed(1) + '% de la venta' : '',
          extra: T.numero(f.operaciones) + (f.operaciones === 1 ? ' venta' : ' ventas')
        })) });
    });
    if (cortesM.some(c => c.titulo === 'Happening')) {
      bloques.push({ tipo: 'nota', titulo: 'Sobre el Happening',
        texto: '"NA" quiere decir que esa venta no vino de un happening. No es un dato ' +
               'que falte por capturar.' });
    }
  }

  // ---- Cobranza: lo que entró y lo que falta ----
  const cb = x.cobranza || {};
  if (cb.hayCobros || cb.hayCxc) {
    const filas = [];
    if (cb.hayCobros) {
      filas.push({ concepto: 'Cobrado en el mes', nivel: 0, fuerte: true,
                   celdas: [T.numero(cb.n) + (cb.n === 1 ? ' cobro' : ' cobros'), cb.cobrado] });
      filas.push({ concepto: 'de ventas de este mes', nivel: 1, celdas: ['', cb.deEsteMes] });
      filas.push({ concepto: 'de ventas de meses anteriores', nivel: 1,
                   celdas: ['', cb.deAntes] });
    }
    if (cb.hayCxc) {
      filas.push({ concepto: 'Cuentas por cobrar (saldo de hoy)', nivel: 0, fuerte: true,
                   celdas: [T.numero(cb.pedidos) +
                            (cb.pedidos === 1 ? ' pedido' : ' pedidos'), cb.porCobrar] });
    }
    bloques.push({ tipo: 'tabla', titulo: 'Cobranza',
      nota: 'el cobrado es del mes · el saldo es de hoy',
      columnas: ['', '', 'Monto'], filas,
      pie: 'El cobrado sale de los cobros capturados, que son los únicos con fecha de ' +
           'pago. El saldo por cobrar sale de Cuentas por Cobrar, folio por folio.' });

    if ((cb.top || []).length) {
      bloques.push({ tipo: 'tabla', titulo: 'Lo que más falta por cobrar',
        nota: 'los ' + T.numero(cb.top.length) + ' saldos más grandes',
        columnas: ['Pedido', 'Cliente', 'Total', 'Pagado', 'Por cobrar'],
        filas: cb.top.map(p => ({ concepto: p.folio,
          celdas: [p.cliente || '', p.total, p.pagado, p.saldo] })) });
    }
    if (cb.pedidosAFavor) {
      bloques.push({ tipo: 'tabla', titulo: 'Pedidos con saldo a favor',
        nota: T.numero(cb.pedidosAFavor) + ' · ' + T.dinero(Math.abs(cb.aFavor)),
        columnas: ['Pedido', 'Cliente', 'Total', 'Pagado', 'A favor'],
        filas: (cb.aFavorDet || []).map(p => ({ concepto: p.folio,
          celdas: [p.cliente || '', p.total, p.pagado, p.saldo] })),
        pie: 'Pagado de más. Casi siempre es un cobro colgado del folio equivocado o un ' +
             'Total que no bajó en la hoja. No se resta del total por cobrar: hay que ' +
             'revisarlo uno por uno.' });
    }
  }
  if ((x.clientesNuevos || []).length) {
    bloques.push({ tipo: 'seccion', titulo: 'Clientes nuevos del mes',
      nota: T.numero(x.clientesNuevos.length), sinBarra: true,
      filas: x.clientesNuevos.slice(0, 20).map(c => ({
        nombre: typeof c === 'string' ? c : (c.nombre || ''),
        valor: 0, texto: '' })) });
  }

  // Las notas que alguien escribió sobre este reporte
  let notas = {};
  try {
    notas = await notasDe('cierre', x.anio, (x.mesNumero || 0));
  } catch (e) { notas = {}; }

  return res.status(200).send(T.tablero({
    notas,
    eyebrow: (CFG.EMPRESA && CFG.EMPRESA.nombre) || '',
    titulo: 'Cierre de ' + MESL[(x.mesNumero || 1) - 1],
    subtitulo: MESL[(x.mesNumero || 1) - 1] + ' de ' + x.anio +
               ' · comparado contra el mes anterior',
    kpis, bloques,
    pie: 'Sale de las ventas del mes con su fecha de cierre. El PDF del cierre trae ' +
         'el mismo cálculo con el detalle completo.'
  }));
};
