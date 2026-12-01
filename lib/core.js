const CFG = require('./config');
const crypto = require('crypto');
const { google } = require('googleapis');

const SECRET = process.env.SESSION_SECRET || 'cambia-este-secreto';
const SESSION_MS = 6 * 60 * 60 * 1000; // 6 horas

// ===== Menú de áreas (barra lateral) =====
const MENU = [
  { key:'inicio',      label:'Inicio',      icon:'home' },
  { key:'dashboard',   label:'Dashboard',   icon:'grid' },
  { key:'ventas',      label:'Ventas',      icon:'tag', children:[
      // Cada venta en una tarjeta, con todo lo suyo junto: el cliente, lo que
      // se vendió, quién lo está haciendo y en qué va, el envío y el margen.
      // Es la misma venta vista desde las cuatro áreas a la vez, y la ven
      // Comercial, Producción y admin.
      { key:'venta_tablero',   label:'Tablero de la venta' },
      { key:'ventas_registro', label:'Ventas' },
      { key:'cotizaciones',    label:'Cotizaciones' },
      // "Surtir ventas" ya no está en el menú.
      //
      // "Ya no es necesario tener el apartado de Surtir Ventas si ya lo podemos
      // ver en el Tablero de ventas" (Nico, 6 nov). Y es cierto: el Tablero trae
      // el mismo botón de "Surtir o pedir" por componente, que abre el mismo
      // diálogo con la bodega, los lotes y los proveedores.
      // El área sigue existiendo y sigue en los permisos, porque es la que
      // atiende `api('surtir')` —el diálogo del Tablero escribe por ahí—; lo
      // único que se quitó es el renglón del menú.
      // Las piezas del showroom, con el mismo tablero que las ventas pero
      // aparte: no se le vendieron a nadie y no deben contar como venta.
      { key:'exhibicion',      label:'Exhibición' },
      { key:'leads',           label:'Leads' },
      { key:'showroom',        label:'Showroom' },

      { key:'ventas_clientes', label:'Clientes' },
      { key:'ventas_despachos', label:'Despachos' },
      // Las comisiones de los representantes de venta. Solo admin: es lo que
      // gana cada quien y el panel lo abre todo el equipo (ver SOLO_ADMIN).
      { key:'ventas_comisiones', label:'Comisiones' },
      // El corte de B2B/B2C y lo demás que se captura al cerrar. Camila lo
      // llenaba cada venta y no tenía dónde verlo.
      { key:'ventas_marketing', label:'Reporte de marketing' }
  ] },
  { key:'produccion',  label:'Producción',  icon:'tool', children:[
      { key:'op_stock',      label:'Stock' },
      { key:'op_traza',      label:'Historial de productos' },
      { key:'prov_pedidos',  label:'Pedidos a proveedores' },
      { key:'prov_entradas', label:'Entradas' },
      { key:'prov_salidas',  label:'Salidas' },
      { key:'proveedores',   label:'Estado de cuenta proveedores' },
      { key:'inv_prov',      label:'Qué tiene cada proveedor' },
      { key:'costos',        label:'Comparativo de costos' },
      { key:'op_envios',     label:'Envíos' },
      { key:'pagos_pedidos', label:'Pagos por hacer' },
      // El cierre de operación: el mes visto desde producción. El cierre que ya
      // existía es el comercial y vive en Ventas y en el Dashboard, que este rol
      // no tiene.
      { key:'op_cierre',     label:'Cierre operativo del mes' },
  ] },

  { key:'inventario',  label:'Catálogo',    icon:'box' },
  { key:'funnel',      label:'Funnel de ventas', icon:'layers' },
  { key:'facturacion', label:'Facturación e impuestos', icon:'receipt', children:[
      { key:'fac_emision', label:'Emisión', children:[
          { key:'fac_control',  label:'Facturas y complementos' },
          { key:'fac_pendientes', label:'Qué falta facturar' },
          { key:'cfdi_control', label:'CFDIs y complementos' },
          { key:'fac_emitidos', label:'Emitidos vs ingresos' },
          // La pestaña COMPLEMENTOS EMITIDOS ya existe en el archivo de CFDIs
          { key:'fac_comp_emitidos', label:'Complementos emitidos' }
      ] },
      { key:'fac_recibidos', label:'Recibidos', children:[
          { key:'cfdi_prov',  label:'Qué me deben los proveedores' },
          // El mismo cruce que en emisión, del otro lado: qué factura recibida
          // sigue sin que el proveedor nos mande su complemento.
          { key:'cfdi_comp_rec', label:'CFDIs y complementos recibidos' },
          { key:'prov_razon', label:'Lista de Proveedores' }
      ] },
      { key:'fac_imp', label:'Impuestos', children:[
          { key:'fac_impuestos', label:'Impuestos por mes' }
      ] }
  ] },
  { key:'logistica', label:'Entregas', icon:'truck', children:[
      { key:'log_calendario', label:'Calendario' }
  ] },
  { key:'rh', label:'Nómina y RH', icon:'users', children:[
      { key:'rh_resumen',  label:'Resumen' },
      { key:'rh_personal', label:'Colaboradores' },
      { key:'rh_nomina',   label:'Nómina quincenal' }
  ] },
  // Finanzas se agrupa por el estado financiero al que alimenta cada área, no por
  // el tipo de pantalla. Así, quien captura sabe a dónde va lo que está capturando:
  // los saldos arman el balance, los movimientos arman el flujo, y el resultado
  // sale de los dos.
  { key:'finanzas',    label:'Finanzas',    icon:'dollar', children:[
      { key:'fin_g_balance', label:'Balance', children:[
          { key:'fin_balance',  label:'Balance general' },
          { key:'fin_bancos',   label:'Bancos y Cajas' },
          { key:'cxc_cotejo', label:'Cobros contra banco' },
          { key:'fin_cobros',   label:'Historial de cobros' },
          { key:'fin_cxc',      label:'Cuentas por Cobrar' },
          // Cuentas por pagar es lo mismo que "Pagos por hacer" de Producción:
          // lo que se le debe a proveedores. Es la misma pantalla, puesta también
          // aquí porque es un renglón del balance.
          { key:'pagos_pedidos', label:'Cuentas por Pagar a proveedores' },
          { key:'cta_clientes', label:'Estado de cuenta clientes' }
      ] },
      // Efectivo y Bancos: resumen, una pestaña por cuenta y flujo de efectivo.
      // Las cuentas se descubren del archivo de Efectivo, no están escritas aquí.
      { key:'fin_caja', label:'Efectivo y Bancos' },
      { key:'fin_g_flujo', label:'Flujo de Efectivo', children:[
          { key:'fin_flujo',    label:'Flujo de efectivo' },
          { key:'fin_ingresos', label:'Ingresos' },
          { key:'fin_egresos',  label:'Egresos' },
          { key:'fin_banco',    label:'Subir banco' },
          { key:'fin_efectivo', label:'Efectivo' },
          { key:'fin_gastos_op',label:'Gastos operativos' }
      ] },
      { key:'fin_estados', label:'Estado de Resultados' }
  ] }
];

// ===== Hojas conectadas (key del menú -> archivo y pestaña) =====
// Completá `id` (lo que va entre /d/ y /edit de la URL del archivo de Google Sheets)
// y `sheetName` (nombre EXACTO de la pestaña). Compartí ese archivo como Editor con
// la cuenta de servicio. Las áreas sin `id` aparecen como "por conectar".
const SHEETS = {
  // --- Ventas (submenú: Ventas + Clientes) ---
  // Las ventas de 2026 salen del archivo nuevo; lo de años anteriores sigue en el
  // Dashboard Comercial, que queda como histórico hasta terminar la migración.
  ventas_historico:{ id: CFG.ARCHIVOS.VENTAS, sheetName: 'VENTAS' },
  ventas_registro:{ id: CFG.ARCHIVOS.VENTAS_2026, sheetName: 'Registros de Venta 2026' },
  // Leads: quien escribe pero todavía no pide cotización. Captura mínima a propósito.
  leads:           { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.leads },
  // Showroom: la visita existe por sí sola, venga o no de una cotización
  showroom:        { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.showroom },
  // Cotizaciones: MISMA estructura que VENTAS (duplicar la pestaña y renombrarla)
  cotizaciones:    { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.cotizaciones },
  ventas_clientes: { id: CFG.ARCHIVOS.CLIENTES, sheetName: CFG.PESTANAS.clientes },
  // Los despachos: los que ya trabajan con Perch y los que todavía son prospectos.
  // Es la misma lista que alimenta el campo Despacho de cotizaciones y ventas.
  ventas_despachos:{ id: CFG.ARCHIVOS.CLIENTES, sheetName: 'Despachos' },
  // --- Proyectos: desactivado por ahora (quitado del menú) ---
  // proyectos_registro: { id: '', sheetName: 'Proyectos' },
  // proyectos_partidas: { id: '', sheetName: 'Partidas' },
  // --- Producción / Taller ---
  prod_ordenes:    { id: '', sheetName: 'Ordenes de Taller' },
  prod_materiales: { id: '', sheetName: 'Materiales' },
  // --- Compras (submenú: Compras + Proveedores) ---
  compras_registro:    { id: '', sheetName: 'Compras' },
  compras_proveedores: { id: CFG.ARCHIVOS.PROVEEDORES, sheetName: CFG.PESTANAS.proveedores },
  // --- Catálogo de mobiliario (inventario) ---
  // La fila 1 es un título; los encabezados reales están en la FILA 2.
  // sheetNamePattern: cada año usa automáticamente la pestaña de ese año ("Lista de Precios 2027", etc.).
  // Si la del año en curso todavía no existe, usa la más reciente que sí exista.
  inventario: { id: CFG.ARCHIVOS.CATALOGO, sheetName: 'Lista de Precios 2026',
                sheetNamePattern: 'Lista de Precios {AAAA}', headerRow: 2 },
  // --- Marketing (misma base de Ventas, otra pestaña; se usa en el Dashboard) ---
  marketing: { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.marketing },
  // --- Metas mensuales (se usa en el Dashboard) ---
  metas: { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.metas },
  // --- Funnel de ventas / cotizaciones ---
  // La fila 1 de esta pestaña trae una celda suelta ("q"); los encabezados reales están en la FILA 2.
  funnel: { id: CFG.ARCHIVOS.FUNNEL, sheetName: CFG.PESTANAS.funnel, headerRow: 2 },
  // --- Finanzas (conectar cuando estén las hojas) ---
  // Bancos y Cajas no lee una hoja: calcula el saldo de cada cuenta desde
  // INGRESOS y EGRESOS más el arranque capturado en BG Datos.
  surtir:        { id: CFG.ARCHIVOS.VENTAS_2026, sheetName: 'Registros de Venta 2026' },
  cxc_cotejo:    { id: CFG.ARCHIVOS.VENTAS, sheetName: 'Pagos de clientes' },
  fac_pendientes:{ id: CFG.ARCHIVOS.VENTAS, sheetName: 'Pagos de clientes' },
  fin_cxc:      { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.cxc },
  // Historial de cobros: pantalla propia, lee 'Pagos de clientes' del mismo archivo
  fin_cobros:   { id: CFG.ARCHIVOS.VENTAS, sheetName: CFG.PESTANAS.cxc },
  // fin_cxp:      { id: '', sheetName: 'Cuentas por Pagar' },
  fin_ingresos: { id: CFG.ARCHIVOS.FINANZAS, sheetName: CFG.PESTANAS.ingresos },
  // Ingresos y Egresos viven en el archivo histórico de finanzas
  fin_egresos:  { id: CFG.ARCHIVOS.FINANZAS, sheetName: CFG.PESTANAS.egresos },

  // ===== Producción =====
  // TODO producción en el archivo consolidado: pedidos, entradas, salidas, stock y
  // revisar. Una sola fuente, para que una salida registrada desde el ERP se vea en
  // el mismo archivo donde se capturó el pedido.
  prov_pedidos:  { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.pedidos },
  // La pestaña de entradas se llama "Entradas" en el Consolidado, pero en otros
  // clientes viene como "Entradas de Inventario". Se prueban los dos nombres.
  prov_entradas: { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.entradas,
                   sheetNameAlt: ['Entradas', 'Entradas de Inventario', 'ENTRADAS'] },
  prov_salidas:  { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.salidas },
  op_stock:      { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.stock },
  op_traza:      { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.pedidos },
  // La libreta de la vigilancia: cómo se veía cada folio la última vez que el
  // ERP lo miró. No es un área del menú, es memoria del propio sistema.
  vigilancia:    { id: CFG.ARCHIVOS.PRODUCCION, sheetName: 'Vigilancia' },
  // Los bonos por trimestre que captura un admin. La comisión NO se guarda: se
  // calcula de las ventas cada vez, para que nunca se quede vieja.
  comisiones:    { id: CFG.ARCHIVOS.PRODUCCION, sheetName: 'Comisiones' },
  // El piso de cada hoja: el renglón más abajo que el ERP ha escrito. Nunca
  // escribe arriba de eso. Ver _pisoDe / _subePiso.
  pisos:         { id: CFG.ARCHIVOS.PRODUCCION, sheetName: 'Pisos' },
  op_revisar:    { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.revisar },
  // Pantalla propia: sube el PDF del banco y propone la captura. No lee una
  // hoja directa, pero necesita existir para que el menú y los permisos la vean.
  fin_banco:     { id: CFG.ARCHIVOS.FINANZAS, sheetName: CFG.PESTANAS.ingresos },
  // Pantalla propia: facturas emitidas contra complementos y contra ingresos
  // Los tres juegos de CFDIs viven en el mismo archivo, cada uno en su pestaña.
  // Los nombres viejos se dejan como alternativa: si el archivo todavía no está
  // migrado, el ERP los encuentra igual en vez de salir vacío.
  fac_emitidos:  { id: CFG.ARCHIVOS.CFDI_EMITIDOS, sheetName: CFG.PESTANAS.cfdiEmitidos,
                   sheetNameAlt: ['EMITIDOS', 'VIGENTES'] },
  // CFDIs emitidos: la verdad del SAT sobre facturas y complementos
  cfdi_vigentes: { id: CFG.ARCHIVOS.CFDI_EMITIDOS, sheetName: CFG.PESTANAS.cfdiEmitidos,
                   sheetNameAlt: ['EMITIDOS', 'VIGENTES'] },
  // CFDIs que nos emiten los proveedores
  cfdi_recibidos: { id: CFG.ARCHIVOS.CFDI_RECIBIDOS, sheetName: CFG.PESTANAS.cfdiRecibidos,
                   sheetNameAlt: ['RECIBIDOS', 'VIGENTES'] },

  // Envíos: qué se mandó, con quién, a dónde y cuánto costó
  op_envios:     { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.envios },
  // Bitácora de entregas y recolecciones: lo que marca logística
  log_movimientos: { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.logistica },

  // El calendario de entregas y recolecciones: vista calculada, no una hoja
  log_calendario: { id: '', sheetName: '' },

  // Lo que Nico pide pagar. **Se mudó el 11 de noviembre** al archivo del ERP.
  //
  // Hasta ese día esto apuntaba a *Gastos Manuales* de **Operación 2026**, que es
  // el histórico que lleva Pau a mano. El panel le escribía encima: el 10 nov un
  // pago de TANDEM por $49,279.70 cayó en el renglón 420, a media hoja, entre
  // gastos de octubre, y de paso borró las tres fórmulas de ese renglón (Mes,
  // Confirmación Con Egresos y Correcto). Val: *"nunca teníamos que mover el de
  // Operación 2026, por eso hicimos uno nuevo"*. Tiene razón.
  //
  // Ahora vive en *Pagos por hacer*, dentro de Operacion_PERCH_consolidado, con
  // las mismas columnas y con los 435 renglones de pagos que ya existían, copiados
  // tal cual. El histórico de Operación 2026 se quedó intacto y el ERP no lo
  // vuelve a tocar.
  pagos_pedidos: { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.pagosPorHacer },

  // La lista de costos por proveedor: sirve para saber quién puede fabricar un mueble
  costos_unitarios: { id: CFG.ARCHIVOS.CATALOGO, sheetName: CFG.PESTANAS.costosUnitarios },
  // Revisión manual de estados de cuenta: la hoja que lleva Vale a mano.
  // Vive en el CONSOLIDADO, no en Operación 2026.
  prov_revision: { id: CFG.ARCHIVOS.PRODUCCION, sheetName: CFG.PESTANAS.revision },

  // ===== Facturación e impuestos =====
  // Pendientes de ligar: pega el id del archivo cuando existan las pestañas.
  fac_complementos: { id: '', sheetName: 'Complementos de Pago' },
  fac_proveedores:  { id: '', sheetName: 'Facturas de Proveedores' },
  fac_impuestos:    { id: '', sheetName: 'Impuestos' },

  // ===== Finanzas =====
  fin_efectivo:  { id: '', sheetName: 'Efectivo' },
  fin_gastos_op: { id: '', sheetName: 'Gastos Operativos' },
  // Un renglón por año, mes y concepto. La estructura del estado (qué es dato,
  // qué es suma y qué es fórmula) vive en la pestaña EF Conceptos del mismo archivo.
  fin_estados:      { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.erDatos },
  fin_er_conceptos: { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.erConceptos },
  fin_flujo:        { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.efDatos },
  fin_ef_conceptos: { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.efConceptos },
  // El balance usa las mismas dos pestañas por estado. Todavía no existen: el área
  // lo dice en pantalla en vez de salir vacía.
  fin_balance:      { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.bgDatos },
  fin_bg_conceptos: { id: CFG.ARCHIVOS.ESTADOS, sheetName: CFG.PESTANAS.bgConceptos },

  // ===== Nómina y RH =====
  // Lista de colaboradores: quién trabaja aquí, con su sueldo y datos fiscales
  // Un renglón sin nombre en Colaboradores no es una persona: es un resto de la
  // hoja, una fórmula que devolvió vacío o un renglón de separación. Se esconden
  // para que la lista sea la gente y nada más.
  rh_personal:   { id: CFG.ARCHIVOS.COLABORADORES, sheetName: CFG.PESTANAS.colaboradores,
                   requiere: ['Nombre', 'Colaborador', 'Nombre del colaborador'] },
  // Nómina corriente: lo que se paga cada semana
  // La pestaña se llama NOMINA a secas. Se aceptan los nombres viejos con año
  // por si algún archivo todavía no se ha migrado.
  rh_nomina:     { id: CFG.ARCHIVOS.NOMINA, sheetName: CFG.PESTANAS.nomina,
                   sheetNameAlt: ['NOMINA', 'Nómina', 'Nomina',
                                  'Nómina 2026', 'Nomina 2026', 'Nómina 2027'] },
  // Los complementos de pago, cada lado en su pestaña. Todavía no existen: hasta
  // que se creen, quien las lea recibe vacío y lo dice en pantalla.
  // Las facturas que nos emitieron, para el cruce contra sus complementos
  cfdi_prov_vigentes: { id: CFG.ARCHIVOS.CFDI_RECIBIDOS, sheetName: CFG.PESTANAS.cfdiRecibidos,
                        sheetNameAlt: ['RECIBIDOS', 'Recibidos', 'RECIBIDAS'] },
  fac_comp_emitidos:  { id: CFG.ARCHIVOS.CFDI_EMITIDOS, sheetName: CFG.PESTANAS.compEmitidos,
                        sheetNameAlt: ['COMPLEMENTOS EMITIDOS', 'COMPLEMENTOS DE PAGO'] },
  fac_comp_recibidos: { id: CFG.ARCHIVOS.CFDI_RECIBIDOS, sheetName: CFG.PESTANAS.compRecibidos,
                        sheetNameAlt: ['COMPLEMENTOS RECIBIDOS', 'COMPLEMENTOS DE PAGO'] },
};

// Columnas que conviene que tenga cada pestaña nueva. Se muestran en pantalla
// mientras el área no esté ligada a un archivo.
const COLUMNAS_SUGERIDAS = {
  op_envios: ['Fecha', 'Mes', 'Año', 'Pedido', 'Cliente', 'Status',
              'Fecha Estimada de Entrega', 'Fecha de Entrega Real',
              'Paqueteria', 'Origen', 'Destino', 'Ciudad', 'Zona', 'Piezas',
              'Costo del Envío', 'Costo del Envío c / IVA',
              'Cobrado al Cliente', 'Utilidad del Envío', '% Margen del Envío',
              'Guía', 'Ticket de Remisión', 'Quién lo paga', 'Comentarios'],
  fac_complementos: ['Fecha', 'No. de Referencia', 'Cliente', 'Factura', 'UUID de la factura',
                     'Monto del pago', 'Fecha del pago', 'Forma de pago', 'Complemento emitido',
                     'UUID del complemento', 'Fecha del complemento', 'Comentarios'],
  fac_proveedores:  ['Fecha', 'Proveedor', 'Pedido', 'Concepto', 'Monto', 'Requiere factura',
                     'Factura recibida', 'UUID', 'Fecha de la factura', 'Link', 'Comentarios'],
  fac_impuestos:    ['Mes', 'Año', 'Impuesto', 'Base', 'Tasa', 'A cargo', 'A favor',
                     'Fecha de pago', 'Pagado', 'Línea de captura', 'Comentarios'],
  fin_efectivo:     ['Fecha', 'Mes', 'Tipo', 'Concepto', 'Descripción', 'Monto',
                     'Quién lo recibió', 'Cliente o Proveedor', 'Folio', 'Pasado a Ingresos/Egresos',
                     'Comentarios'],
  fin_gastos_op:    ['Fecha', 'Mes', 'Año', 'Categoría', 'Subcategoría', 'Concepto', 'Proveedor',
                     'Monto', 'IVA', 'Total', 'Forma de pago', 'Cuenta', 'Factura', 'Comentarios'],
  fin_estados:      ['Año', 'Mes', 'Estado', 'Concepto', 'Monto', 'Origen', 'Notas'],
  fin_flujo:        ['Año', 'Mes', 'Estado', 'Concepto', 'Monto', 'Origen', 'Notas'],
  fin_balance:      ['Año', 'Mes', 'Estado', 'Concepto', 'Monto', 'Origen', 'Notas'],
  fin_bg_conceptos: ['Orden', 'Estado', 'Concepto', 'Nivel', 'Padre', 'Tipo',
                     'Cómo se calcula', 'Signo'],
  fin_er_conceptos: ['Orden', 'Estado', 'Concepto', 'Nivel', 'Padre', 'Tipo',
                     'Cómo se calcula', 'Signo'],
  fin_ef_conceptos: ['Orden', 'Estado', 'Concepto', 'Nivel', 'Padre', 'Tipo',
                     'Cómo se calcula', 'Signo'],
  rh_personal:      ['Nombre', 'Puesto', 'Área', 'Fecha de ingreso', 'Tipo de contrato',
                     'Sueldo bruto', 'Sueldo neto', 'Forma de pago', 'Cuenta', 'RFC', 'CURP',
                     'NSS', 'Status', 'Comentarios'],
  rh_nomina:        ['Periodo', 'Fecha de pago', 'Nombre', 'Puesto', 'Sueldo bruto', 'Deducciones',
                     'Sueldo neto', 'IMSS', 'ISR', 'Bonos', 'Total pagado', 'Cuenta', 'Comentarios']
};

// Filtros de fila por área: el área solo muestra los registros que cumplen la condición.
// gt0 = el valor numérico de la columna debe ser mayor a cero.
const AREA_ROW_FILTERS = {
  // Ej: fin_cxc: { field: 'Por Cobrar', op: 'gt0' }
  // Ej: proyectos_registro: { field: 'Saldo', op: 'gt0' }
};

// Los menús desplegables se leen de una pestaña "CATEGORIAS" dentro del MISMO
// archivo de cada área. Los encabezados de esa pestaña = nombre del campo a poblar.

// Hoja de usuarios (usuario | contraseña | nombre | rol). ID en variable de entorno
// (GOOGLE_USERS_SHEET_ID) o completá el id acá.
const USERS_SHEET = { id: process.env.GOOGLE_USERS_SHEET_ID || '1jUIUIPqwU4_N0u_jvY8No1SQH07aicVNGv9_O_zz9NM', sheetName: 'Usuarios ERP' };

// ===== Google Sheets (cuenta de servicio) =====
// Opción fácil: pegar el JSON completo en GOOGLE_CREDENTIALS.
// Alternativa: GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY por separado.
function getCredentials() {
  if (process.env.GOOGLE_CREDENTIALS) {
    const c = JSON.parse(process.env.GOOGLE_CREDENTIALS);
    return { email: c.client_email, key: c.private_key };
  }
  let key = process.env.GOOGLE_PRIVATE_KEY || '';
  if (key.charAt(0) === '"' && key.charAt(key.length - 1) === '"') key = key.slice(1, -1);
  key = key.replace(/\\n/g, '\n');
  return { email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key: key };
}
// Cliente de Drive (para subir la CSF y crear la carpeta del pedido).
// Requiere que la carpeta madre esté compartida como Editor con la cuenta de servicio.
function getDrive() {
  const c = getCredentials();
  const auth = new google.auth.JWT(c.email, null, c.key, ['https://www.googleapis.com/auth/drive']);
  return google.drive({ version: 'v3', auth });
}
function getSheets() {
  const c = getCredentials();
  const auth = new google.auth.JWT(c.email, null, c.key, ['https://www.googleapis.com/auth/spreadsheets']);
  return google.sheets({ version: 'v4', auth });
}
// ===== Pestañas por año (ej. "Lista de Precios 2026" -> "Lista de Precios 2027") =====
const _tabsCache = {};
async function listTabs(spreadsheetId) {
  if (_tabsCache[spreadsheetId]) return _tabsCache[spreadsheetId];
  const sheets = getSheets();
  const r = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
  const titles = (r.data.sheets || []).map(x => x.properties.title);
  _tabsCache[spreadsheetId] = titles;
  return titles;
}
const _resolvedCache = {};
// Devuelve el nombre real de la pestaña. Si la config trae sheetNamePattern con {AAAA},
// busca la del año en curso; si no existe, la del año más reciente disponible.
async function resolveSheetName(cfg) {
  if (!cfg) return null;
  // La misma pestaña se llama distinto según el cliente ("Entradas" o "Entradas de
  // Inventario"). Se busca cuál de los nombres existe de verdad y se usa ese, tanto
  // para leer como para escribir. Si no existe ninguno, se deja el de siempre para
  // que el error diga qué pestañas SÍ hay.
  if (cfg.sheetNameAlt && cfg.sheetNameAlt.length && cfg.id) {
    const cka = cfg.id + '|alt|' + cfg.sheetName;
    if (_resolvedCache[cka]) return _resolvedCache[cka];
    let titulos;
    try { titulos = await listTabs(cfg.id); } catch (e) { return cfg.sheetName; }
    const posibles = [cfg.sheetName].concat(cfg.sheetNameAlt);
    for (const nombre of posibles) {
      const real = titulos.filter(t => _norm(t) === _norm(nombre))[0];
      if (real) { _resolvedCache[cka] = real; return real; }
    }
    return cfg.sheetName;
  }
  if (!cfg.sheetNamePattern || !cfg.id) return cfg.sheetName;
  const ck = cfg.id + '|' + cfg.sheetNamePattern;
  if (_resolvedCache[ck]) return _resolvedCache[ck];
  let titles;
  try { titles = await listTabs(cfg.id); }
  catch (e) { return cfg.sheetName; }                       // sin permisos para listar: usa la fija
  const esc = cfg.sheetNamePattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp('^' + esc.replace('\\{AAAA\\}', '(\\d{4})') + '$', 'i');
  const anios = [];
  titles.forEach(t => { const m = rx.exec(String(t).trim()); if (m) anios.push({ anio: +m[1], title: t }); });
  if (!anios.length) return cfg.sheetName;
  const hoy = new Date().getFullYear();
  const exacto = anios.filter(a => a.anio === hoy)[0];
  const previos = anios.filter(a => a.anio <= hoy).sort((a, b) => b.anio - a.anio);
  const elegido = exacto || previos[0] || anios.sort((a, b) => b.anio - a.anio)[0];
  _resolvedCache[ck] = elegido.title;
  return elegido.title;
}
// Config de un área con la pestaña ya resuelta.
async function areaCfg(key) {
  const cfg = SHEETS[key];
  if (!cfg) return null;
  return { id: cfg.id, sheetName: await resolveSheetName(cfg), headerRow: cfg.headerRow || 1 };
}

// Un tropiezo de Google NO es "la pestaña no existe".
//
// 20 nov. En el Tablero de la venta, la N6-26 de MARÍA PÍA URQUIZA salía con
// "No se pudo leer el estado de producción de la venta." y nada más. El camino
// era éste: si esta lectura fallaba por cualquier motivo, se daba por hecho que
// el nombre de la pestaña estaba mal, se buscaba el nombre real, no se
// encontraba otro, y se tiraba un error que decía "No se encontró la pestaña
// Registros de Venta 2026" — una pestaña que sí existe. Ese error lo tragaban
// después los dos `leer()` y lo que llegaba a la pantalla era el mensaje de
// arriba, sin una sola pista.
//
// Son dos cosas distintas y ahora se tratan distinto:
//   · el nombre está mal (404, rango que no se puede interpretar) → se busca.
//   · Google dijo "ahorita no" (429 demasiadas lecturas por minuto, 500, 502,
//     503, 504, conexión cortada) → se vuelve a intentar, y si sigue, el error
//     se devuelve TAL CUAL, marcado como pasajero.
// Un ERP que lee ocho hojas por pantalla pega en el límite de lecturas por
// minuto en cuanto hay tres personas trabajando, y eso no se arregla buscando
// nombres de pestañas.
const _ESPERA_REINTENTO = [300, 900];
function _esPasajero(e) {
  const c = (e && (e.code || e.status)) || (e && e.response && e.response.status) || 0;
  if ([429, 500, 502, 503, 504].indexOf(Number(c)) !== -1) return true;
  const m = String((e && e.message) || '');
  return /quota|rate limit|too many requests|timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|backend error|internal error/i.test(m);
}
function _marca(e, spreadsheetId, sheetName) {
  if (e && !e.hoja) { e.hoja = sheetName; e.archivo = spreadsheetId; }
  if (e) e.transitorio = _esPasajero(e);
  return e;
}
async function readRange(spreadsheetId, sheetName) {
  const sheets = getSheets();
  const pedir = () => sheets.spreadsheets.values.get(
    { spreadsheetId, range: "'" + sheetName + "'" });
  let ultimo = null;
  for (let intento = 0; intento <= _ESPERA_REINTENTO.length; intento++) {
    try {
      const r = await pedir();
      return r.data.values || [];
    } catch (e) {
      ultimo = e;
      if (!_esPasajero(e)) break;                       // no es tropiezo: es el nombre
      if (intento === _ESPERA_REINTENTO.length) break;  // ya se intentó de más
      await new Promise(r => setTimeout(r, _ESPERA_REINTENTO[intento]));
    }
  }
  if (_esPasajero(ultimo)) throw _marca(ultimo, spreadsheetId, sheetName);
  {
    // La pestaña puede estar escrita distinto (CXC vs CxC, espacios de más...): se busca el nombre real.
    let real = null;
    try {
      const titles = await listTabs(spreadsheetId);
      real = titles.filter(t => _norm(t) === _norm(sheetName))[0] || null;
    } catch (e2) { real = null; }
    if (!real || real === sheetName) {
      // Se dice cuáles pestañas SÍ existen: es lo que resuelve el problema en un vistazo
      let existentes = [];
      try { existentes = await listTabs(spreadsheetId); } catch (e3) { existentes = []; }
      const err = new Error(
        'No se encontró la pestaña "' + sheetName + '" en ese archivo.' +
        (existentes.length ? ' Las que hay son: ' + existentes.join(' · ') : ''));
      err.pestanas = existentes;
      throw _marca(err, spreadsheetId, sheetName);
    }
    const r2 = await sheets.spreadsheets.values.get({ spreadsheetId, range: "'" + real + "'" });
    return r2.data.values || [];
  }
}
// OJO con el rango: tiene que empezar en A.
//
// Con el nombre de la pestaña a secas, Google "detecta la tabla" y decide solo
// en qué columna empieza a escribir. El 22 de octubre un pedido a TANDEM salió
// corrido diez columnas: la fecha cayó en Proveedor, el folio en Cliente, y la
// cantidad y el costo en ningún lado. Desde el panel el renglón se veía como
// "(sin pedido) · 0 piezas · $0.00". Anclando en A1 no hay nada que detectar.
async function appendRow(spreadsheetId, sheetName, row) {
  const sheets = getSheets();
  const r = await sheets.spreadsheets.values.append({
    spreadsheetId, range: "'" + sheetName + "'!A1",
    valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] }
  });
  // "Hoja'!A57:Z57" -> columna A y fila 57. La columna importa: Google contesta
  // dónde escribió de verdad, así que si por lo que sea no empezó en A, se
  // reescribe el renglón completo en su lugar en vez de dejarlo corrido.
  const rango = (r.data && r.data.updates && r.data.updates.updatedRange) || '';
  const m = rango.match(/!([A-Z]+)(\d+)/);
  if (!m) return null;
  const fila = parseInt(m[2], 10);
  if (m[1] !== 'A') {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: "'" + sheetName + "'!A" + fila + ':' + _colLetter(row.length - 1) + fila,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [row] }
    });
  }
  return fila;
}

// ===== Fórmulas de la hoja =====
// Google Sheets NO continúa solo las fórmulas cuando una fila se escribe por API.
// Por eso, después de agregar una fila, se copian las fórmulas de la fila anterior
// (con PASTE_FORMULA, que ajusta las referencias) SOLO en las columnas calculadas.
const _sheetIdCache = {};
async function _sheetIdDe(spreadsheetId, sheetName) {
  const ck = spreadsheetId + '|' + sheetName;
  if (_sheetIdCache[ck] != null) return _sheetIdCache[ck];
  const sheets = getSheets();
  const r = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title)' });
  let id = null;
  (r.data.sheets || []).forEach(x => {
    if (_norm(x.properties.title) === _norm(sheetName)) id = x.properties.sheetId;
  });
  _sheetIdCache[ck] = id;
  return id;
}
// La cuadrícula de una hoja tiene un número fijo de filas. Escribir más allá del límite
// falla con "exceeds grid limits", así que primero se agregan las filas que hagan falta.
const _gridCache = {};
async function _asegurarFilas(spreadsheetId, sheetName, filaNecesaria) {
  const ck = spreadsheetId + '|' + _norm(sheetName);
  const sheets = getSheets();
  if (_gridCache[ck] == null) {
    const r = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties)' });
    (r.data.sheets || []).forEach(x => {
      if (_norm(x.properties.title) === _norm(sheetName)) {
        _gridCache[ck] = { sheetId: x.properties.sheetId,
                           filas: (x.properties.gridProperties || {}).rowCount || 0,
                           columnas: (x.properties.gridProperties || {}).columnCount || 0 };
      }
    });
  }
  const g = _gridCache[ck];
  if (!g || filaNecesaria <= g.filas) return true;
  const faltan = (filaNecesaria - g.filas) + 50;      // margen para las próximas altas
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ appendDimension: { sheetId: g.sheetId, dimension: 'ROWS', length: faltan } }] }
  });
  g.filas += faltan;
  return true;
}

// Lo mismo, pero a lo ancho.
//
// Google rechaza cualquier escritura que se salga de la cuadrícula:
//   Invalid data[0]: Range ('Pagos de clientes'!N1:O1) exceeds grid limits.
//   Max rows: 1011, max columns: 13
// Es lo que le salía a Val al dejar una nota: el panel crea al final las
// columnas de seguimiento —"Revisado", "Nota de facturación"— y esa pestaña
// solo tenía 13 columnas, hasta la M. La hoja no está mal: es más angosta que
// lo que se le pide, así que primero se ensancha y luego se escribe.
async function _asegurarColumnas(spreadsheetId, sheetName, columnaNecesaria) {
  const ck = spreadsheetId + '|' + _norm(sheetName);
  const sheets = getSheets();
  if (_gridCache[ck] == null || _gridCache[ck].columnas == null) {
    const r = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties)' });
    (r.data.sheets || []).forEach(x => {
      if (_norm(x.properties.title) === _norm(sheetName)) {
        _gridCache[ck] = { sheetId: x.properties.sheetId,
                           filas: (x.properties.gridProperties || {}).rowCount || 0,
                           columnas: (x.properties.gridProperties || {}).columnCount || 0 };
      }
    });
  }
  const g = _gridCache[ck];
  if (!g || !g.columnas || columnaNecesaria <= g.columnas) return true;
  const faltan = (columnaNecesaria - g.columnas) + 3;   // margen para las próximas
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ appendDimension: { sheetId: g.sheetId, dimension: 'COLUMNS', length: faltan } }] }
  });
  g.columnas += faltan;
  return true;
}

// Busca hacia arriba la fila más cercana que realmente tenga fórmulas en esas columnas.
// (Si la fila de arriba quedó vacía, copiar de ahí no serviría de nada.)
async function _filaFuenteFormulas(spreadsheetId, sheetName, skipCols, antesDe, hr) {
  const sheets = getSheets();
  const r = await sheets.spreadsheets.values.get({
    spreadsheetId, range: "'" + sheetName + "'", valueRenderOption: 'FORMULA'
  });
  const vals = r.data.values || [];
  const cols = Array.from(skipCols);
  let best = null, bestN = 0;
  const desde = Math.min(antesDe - 1, vals.length);
  for (let i = desde - 1; i >= (hr || 1); i--) {
    const fila = vals[i] || [];
    let n = 0;
    cols.forEach(c => { const v = String(fila[c] == null ? '' : fila[c]); if (v.charAt(0) === '=') n++; });
    if (n > bestN) { bestN = n; best = i + 1; }
    if (bestN === cols.length) break;         // fila completa: no hace falta seguir buscando
  }
  // Si no encontró ninguna fila con fórmulas —la hoja es enorme y leerla
  // completa a veces se cae— se usa la de arriba, que es el caso normal.
  if (!best && antesDe - 1 > (hr || 1)) return antesDe - 1;
  return best;
}

// skipCols: Set con los índices de las columnas calculadas. srcRow/dstRow son filas reales (1-based).
async function copiarFormulas(spreadsheetId, sheetName, srcRow, dstRow, skipCols) {
  if (!skipCols || !skipCols.size || !srcRow || !dstRow || srcRow >= dstRow) return { ok: false };
  const sheetId = await _sheetIdDe(spreadsheetId, sheetName);
  if (sheetId == null) return { ok: false };
  // Rangos contiguos de columnas calculadas (una petición por bloque)
  const cols = Array.from(skipCols).sort((a, b) => a - b);
  const bloques = [];
  let ini = cols[0], prev = cols[0];
  for (let i = 1; i < cols.length; i++) {
    if (cols[i] === prev + 1) { prev = cols[i]; continue; }
    bloques.push([ini, prev]); ini = cols[i]; prev = cols[i];
  }
  bloques.push([ini, prev]);
  const requests = bloques.map(b => ({
    copyPaste: {
      source:      { sheetId, startRowIndex: srcRow - 1, endRowIndex: srcRow, startColumnIndex: b[0], endColumnIndex: b[1] + 1 },
      destination: { sheetId, startRowIndex: dstRow - 1, endRowIndex: dstRow, startColumnIndex: b[0], endColumnIndex: b[1] + 1 },
      pasteType: 'PASTE_FORMULA'
    }
  }));
  const sheets = getSheets();
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return { ok: true, bloques: bloques.length };
}

// Dónde escribir un renglón nuevo, sin pisar uno que ya existe.
//
// Esto escribió una cotización de octubre ENCIMA de la J19-26 de junio y la
// borró. La regla vieja era "el primer renglón cuyas columnas de captura estén
// vacías", y eso alcanza a renglones que no están libres: basta con que sus
// datos vivan en columnas que la regla no miraba, o que la lectura de la hoja
// venga recortada, para que el ERP lo tome por hueco y escriba encima.
//
// Ahora un renglón solo se considera libre si está vacío de verdad en TODAS sus
// columnas, o si lo único que trae es la marca que deja "Quitar" —que es el
// único hueco que el ERP crea a propósito—. Y antes de escribir se vuelve a leer
// ese renglón: si entre la lectura y la escritura alguien capturó algo ahí, se
// escribe al final en vez de pisarlo. Perder un renglón de datos no se nota el
// día que pasa; se nota meses después y ya no hay de dónde sacarlo.
const _MARCA_QUITADO = /^\s*quitad[oa] por/i;
// Una casilla sin palomear no es un dato.
//
// 11 nov. En *Pagos por hacer* las casillas (Pagado, Correcto, Factura) vienen
// arrastradas hasta el renglón 2,366: mil novecientos renglones vacíos que
// traen FALSE. Para el ERP eso era "aquí hay algo", así que ningún renglón del
// final estaba libre y el pago nuevo se iba a buscar hueco hacia arriba, entre
// los gastos de octubre. Una casilla apagada, sola, no es un registro: es
// formato. Se deja TRUE fuera de esta regla a propósito —alguien pudo palomear
// algo a mano y eso sí quiere decir una cosa.
function _soloRelleno(v) {
  const s = String(v == null ? '' : v).trim();
  if (s === '') return true;
  if (/^false$/i.test(s)) return true;            // casilla apagada
  if (_MARCA_QUITADO.test(s)) return true;        // el hueco que deja "Quitar"
  return false;
}
// Las columnas de FÓRMULA no cuentan para decidir si un renglón está libre.
//
// La hoja de ventas trae las fórmulas arrastradas miles de renglones abajo del
// último dato —Trimestre, Mes, Precio sin IVA, Total Pedido…—, así que con la
// regla de "vacío en TODAS sus columnas" no había un solo hueco libre entre el
// renglón 344 y el final: cada venta nueva se iba al fondo y la hoja quedaba
// con miles de renglones de diferencia entre un bloque y otro. Nico: los rangos
// de las fórmulas del archivo de Operación hay que estar persiguiéndolos.
// Un renglón que solo trae fórmulas arrastradas está libre: no hay nada que
// perder ahí. Y antes de escribir se vuelve a leer, como siempre.
function _filaLibreEn(values, r, headers, skip) {
  const fila = values[r] || [];
  const ancho = Math.max(fila.length, headers.length);
  for (let c = 0; c < ancho; c++) {
    if (skip && skip.has(c)) continue;            // columna calculada
    if (_soloRelleno(fila[c])) continue;          // vacío, casilla apagada o "Quitado por"
    return false;
  }
  return true;
}
// ¿Este renglón es un registro de verdad? Lo mismo, al revés: sirve para saber
// dónde termina la hoja.
function _filaConDatos(values, r, headers, skip) {
  return !_filaLibreEn(values, r, headers, skip);
}
// La columna que marca de verdad dónde termina la hoja: la del folio.
//
// 5 nov. Val: "¿cómo le hago para que el ERP siga apuntando después de la última
// celda que tiene número de orden de compra? Si no, se me desconfiguran todas".
// Tenía razón. Hasta aquí el ERP buscaba el PRIMER renglón libre desde arriba y
// escribía ahí, y "libre" era "sin nada más que fórmulas arrastradas". En una
// hoja que arrastra fórmulas miles de renglones, eso mete una venta nueva en
// cualquier hueco de en medio: la O27-26 del 29 de octubre acabó entre dos
// ventas de septiembre, y los rangos de las fórmulas del archivo de Operación
// hay que estar persiguiéndolos.
// Ahora el final es el renglón siguiente al ÚLTIMO QUE TIENE FOLIO, y no se
// rellenan huecos intermedios.
// Cuántos renglones seguidos sin folio hacen pensar que el bloque ya terminó.
// Por debajo de esto es un hueco de captura —dos o tres renglones que alguien
// borró— y el final sigue siendo el del bloque; por encima, lo que viene abajo
// son restos sueltos.
const HUECO_QUE_CORTA = 25;
const _COLS_FOLIO = ['no. de referencia', 'no de referencia', 'referencia', 'folio',
  'pedido proveedor', 'no. de pedido', 'numero de pedido', 'número de pedido',
  'orden de compra', 'no. de orden', 'folio cliente', 'id'];
function _colFolioIdx(headers) {
  for (const n of _COLS_FOLIO) {
    const i = headers.findIndex(h => _norm(h) === n);
    if (i !== -1) return i;
  }
  return -1;
}
async function _dondeEscribir(cfg, sheetName, values, hr, headers, cuantas, skip) {
  // El final es después del último renglón con datos DE VERDAD, no después de
  // la última celda que tenga cualquier cosa.
  //
  // La hoja de ventas llega al renglón 11,870 y arrastra fórmulas y restos miles
  // de renglones abajo del último dato. Tomando "la última celda con algo" como
  // el final, dos ventas de octubre acabaron por el renglón 5,900 —ocho mil
  // abajo del resto— y desde el ERP se veían bien pero en la hoja no aparecían
  // por ningún lado. Las columnas calculadas no cuentan: son las que arrastran.
  // Un renglón cuenta como "el final" si trae folio **o** si trae datos de
  // verdad, aunque no tenga folio.
  //
  // 11 nov. Antes mandaba SOLO la columna de folio, y eso es justo lo que rompió
  // los pagos: en *Gastos Manuales* la mayoría de los gastos no llevan Folio
  // Cliente, así que "el último renglón con folio" estaba a media hoja y el pago
  // nuevo se pegaba ahí, entre los gastos de octubre. Val: *"no puedes poner
  // datos arriba, lo mismo que en el de ventas"*.
  // El corte por hueco largo se queda igual: es lo que evita pegarse a los
  // restos sueltos que la hoja de ventas tiene por el renglón 3,482.
  const iFolio = _colFolioIdx(headers);
  let ultima = hr, muertosSeguidos = 0;
  for (let r = hr + 1; r < values.length; r++) {
    const f = values[r] || [];
    const conFolio = iFolio !== -1 &&
      String(f[iFolio] == null ? '' : f[iFolio]).trim() !== '';
    if (conFolio || _filaConDatos(values, r, headers, skip)) {
      ultima = r; muertosSeguidos = 0;
    } else if (++muertosSeguidos > HUECO_QUE_CORTA && ultima > hr) {
      // Aquí se acabó el bloque. Lo que haya más abajo son renglones sueltos
      // —la hoja de ventas tiene unos por el 3,482— y pegarse a ELLOS es lo
      // que dejaba las ventas con miles de filas de diferencia (Nico, 30 oct).
      // Un hueco corto no corta nada: ahí el final sigue siendo el del bloque.
      break;
    }
  }
  const alFinal = ultima + 2;
  let target = alFinal;
  {
    // **Nunca hacia arriba.** La búsqueda de hueco empieza SIEMPRE después del
    // último renglón con datos; los huecos de en medio no se rellenan, tenga la
    // hoja columna de folio o no. Hasta el 11 de noviembre, una hoja sin folio
    // buscaba "el primer renglón libre desde arriba", y así es como un pago del
    // 10 de noviembre acabó en el renglón 420, entre los gastos de octubre.
    //
    // El renglón de después del último dato casi siempre está vacío, pero no
    // siempre: alguien pudo capturar ahí algo a mano. Eso no se pisa; se baja
    // hasta el primer tramo libre. Un renglón de datos perdido no se nota el
    // día que pasa, se nota meses después.
    let idx = alFinal - 1;
    for (let intentos = 0; intentos < 5000; intentos++, idx++) {
      if (idx >= values.length) break;             // más abajo de lo leído: vacío
      let libres = true;
      for (let n = 0; n < cuantas; n++) {
        if (!_filaLibreEn(values, idx + n, headers, skip)) { libres = false; break; }
      }
      if (libres) break;
    }
    target = idx + 1;
  }
  if (target === alFinal) return target;
  // Releer justo antes de escribir: la hoja la mueven varias personas a la vez
  try {
    const sheets = getSheets();
    const rr = await sheets.spreadsheets.values.get({
      spreadsheetId: cfg.id,
      range: "'" + sheetName + "'!" + target + ':' + (target + cuantas - 1)
    });
    const ahora = rr.data.values || [];
    for (let n = 0; n < cuantas; n++) {
      // Si alguien capturó algo ahí entre la lectura y ahora, NO se escribe
      // encima: se baja hasta después de todo lo leído. Antes volvía a `alFinal`,
      // que es el final del bloque de arriba y podía estar ocupado — ese camino
      // pisaba un renglón en vez de salvarlo.
      if (!_filaLibreEn(ahora, n, headers, skip)) return values.length + 1;
    }
  } catch (e) { return values.length + 1; }       // sin poder comprobar, hasta abajo
  return target;
}

// Baja las fórmulas a las filas recién escritas y comprueba que de verdad
// bajaron. Comprobarlo cuesta una lectura más; vale la pena, porque el modo en
// que esto falla es callado y el daño aparece semanas después en el dashboard.
async function _continuaFormulas(spreadsheetId, sheetName, skip, target, hr, cuantas) {
  if (!skip || !skip.size) return { ok: true };
  let src = null;
  try { src = await _filaFuenteFormulas(spreadsheetId, sheetName, skip, target, hr + 1); }
  catch (e) { src = null; }
  if (!src) return { ok: false, filas: [], porque: 'no se encontró un renglón del cual copiar las fórmulas' };
  let err = '';
  for (let n = 0; n < cuantas; n++) {
    try { await copiarFormulas(spreadsheetId, sheetName, src, target + n, skip); }
    catch (e) { err = (e && e.message) || String(e); }
  }
  // Comprobar: se releen esas filas y se mira si las columnas calculadas tienen algo
  const faltan = [];
  try {
    const sheets = getSheets();
    const r = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "'" + sheetName + "'!" + target + ':' + (target + cuantas - 1)
    });
    const vals = r.data.values || [];
    const cols = Array.from(skip);
    for (let n = 0; n < cuantas; n++) {
      const fila = vals[n] || [];
      const conDato = cols.filter(c => String(fila[c] == null ? '' : fila[c]).trim() !== '').length;
      if (!conDato) faltan.push(target + n);
    }
  } catch (e) { return { ok: true }; }       // si no se puede comprobar, no se inventa una alarma
  if (!faltan.length) return { ok: true };
  return { ok: false, filas: faltan,
           porque: err || 'la hoja no copió las fórmulas a ese renglón' };
}

// Escribe una fila respetando las columnas calculadas (no las toca).
// rowNumber: fila real de la hoja. skipCols: índices de columnas a NO escribir.
// ===== El piso: nunca escribir en un renglón más arriba =====
//
// Val, 17 nov: *"¿o sea sí puede, por ejemplo, que nunca escriba en números
// menores al 392?"*. Sí, y es mejor idea que la mía.
//
// El panel ya calcula dónde termina la hoja cada vez que escribe. El problema
// es que ese cálculo **falló** el 13 de noviembre y nadie sabe por qué. Un piso
// que se guarda aparte no depende de ese cálculo: es un número que solo sube.
// Si el ERP escribió alguna vez en el 392, de ahí para arriba ya no vuelve,
// aunque mañana lea la hoja mal, aunque le fallen los encabezados, aunque
// alguien borre media hoja.
//
// Vive en la pestaña **Pisos** del archivo de Operación, una línea por hoja:
//   Área | Hoja | Piso | Actualizado
//
// Si la pestaña no existe o no se puede leer, el piso simplemente no aplica y
// quedan los demás candados: nunca estorba el alta.
const _pisoCache = {};
async function _pisoDe(key, sheetName) {
  const cfg = SHEETS.pisos;
  if (!cfg || !cfg.id) return 0;
  const ck = key + '|' + sheetName;
  if (_pisoCache[ck] != null) return _pisoCache[ck];
  try {
    const values = await readRange(cfg.id, cfg.sheetName);
    const H = (values[0] || []).map(h => String(h || '').trim());
    const iA = H.findIndex(h => _norm(h) === 'area' || _norm(h) === 'área');
    const iH = H.findIndex(h => _norm(h) === 'hoja');
    const iP = H.findIndex(h => _norm(h) === 'piso');
    if (iA === -1 || iP === -1) return 0;
    for (let r = 1; r < values.length; r++) {
      const f = values[r] || [];
      if (_norm(f[iA]) !== _norm(key)) continue;
      if (iH !== -1 && String(f[iH] || '').trim() &&
          _norm(f[iH]) !== _norm(sheetName)) continue;
      const n = parseInt(String(f[iP] || '').replace(/[^0-9]/g, ''), 10);
      _pisoCache[ck] = isNaN(n) ? 0 : n;
      return _pisoCache[ck];
    }
    _pisoCache[ck] = 0;
    return 0;
  } catch (e) { return 0; }
}
async function _subePiso(key, sheetName, fila) {
  const cfg = SHEETS.pisos;
  if (!cfg || !cfg.id || !fila) return;
  const ck = key + '|' + sheetName;
  try {
    const values = await readRange(cfg.id, cfg.sheetName);
    const H = (values[0] || []).map(h => String(h || '').trim());
    const iA = H.findIndex(h => _norm(h) === 'area' || _norm(h) === 'área');
    const iH = H.findIndex(h => _norm(h) === 'hoja');
    const iP = H.findIndex(h => _norm(h) === 'piso');
    const iU = H.findIndex(h => _norm(h) === 'actualizado');
    if (iA === -1 || iP === -1) return;
    let fila1 = -1, actual = 0;
    for (let r = 1; r < values.length; r++) {
      const f = values[r] || [];
      if (_norm(f[iA]) !== _norm(key)) continue;
      if (iH !== -1 && String(f[iH] || '').trim() &&
          _norm(f[iH]) !== _norm(sheetName)) continue;
      fila1 = r + 1;
      actual = parseInt(String(f[iP] || '').replace(/[^0-9]/g, ''), 10) || 0;
      break;
    }
    if (fila1 !== -1 && actual >= fila) return;        // el piso solo sube
    const destino = fila1 !== -1 ? fila1 : values.length + 1;
    const ancho = Math.max(H.length, 4);
    const row = new Array(ancho).fill('');
    row[iA] = key;
    if (iH !== -1) row[iH] = sheetName;
    row[iP] = fila;
    if (iU !== -1) row[iU] = _ahoraMx();
    await writeCells(cfg.id, [{
      range: "'" + cfg.sheetName + "'!A" + destino, values: [row]
    }]);
    _pisoCache[ck] = fila;
  } catch (e) { /* si no se pudo guardar, quedan los otros candados */ }
}

// ===== El candado de último momento =====
//
// 17 nov. Una cotización —COT-O54-26, de Paulina Nales— se escribió encima del
// renglón 286, que era *AG18-26 · Fernanda Haro · Porta Retratos Chico*. El
// sello del panel lo dice: `comercialperch / 13 noviembre 2026 14:17`. Según el
// código de la 558 eso **no debería poder pasar**: la búsqueda de renglón
// arranca después del último con datos. No encontré el hueco, y Val no puede
// trabajar con miedo mientras yo lo busco.
//
// Así que este candado **no depende de entender la causa**. Justo antes de
// escribir —no antes de elegir: antes de ESCRIBIR— se releen esos renglones en
// la hoja. Si alguno trae folio, cliente o producto, no se escribe nada y se
// avisa con el renglón exacto. Prefiero un alta que falla y lo dice, a un alta
// que se traga una venta de agosto.
async function _confirmaVacios(spreadsheetId, sheetName, rowNumber, cuantas, headers, skipCols) {
  const marcas = ['no. de referencia', 'folio', 'cliente', 'producto', 'productos',
                  'proveedor', 'concepto', 'descripcion', 'descripción'];
  const idx = [];
  (headers || []).forEach((h, i) => {
    if (marcas.indexOf(_norm(h)) !== -1 && !(skipCols && skipCols.has(i))) idx.push(i);
  });
  if (!idx.length) return;                       // sin columnas que reconocer, no se estorba
  const sheets = getSheets();
  const r = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "'" + sheetName + "'!" + rowNumber + ':' + (rowNumber + cuantas - 1)
  });
  const filas = (r.data && r.data.values) || [];
  for (let n = 0; n < cuantas; n++) {
    const f = filas[n] || [];
    const ocupadas = idx.filter(i => {
      const v = String(f[i] == null ? '' : f[i]).trim();
      return v !== '' && !_MARCA_QUITADO.test(v);
    });
    if (ocupadas.length) {
      const e = new Error(
        'No se guardó nada: el renglón ' + (rowNumber + n) + ' de "' + sheetName +
        '" ya tiene datos (' + ocupadas.map(i => headers[i] + ': ' +
          String(f[i]).trim()).slice(0, 3).join(' · ') + '). ' +
        'El panel se negó a escribir encima. Avísale a Val con este mensaje.');
      e.codigo = 'renglon-ocupado';
      throw e;
    }
  }
}

async function writeRowSkipping(spreadsheetId, sheetName, rowNumber, rowArr, skipCols) {
  const sheets = getSheets();
  const data = [];
  let i = 0;
  while (i < rowArr.length) {
    if (skipCols.has(i)) { i++; continue; }
    let j = i;
    while (j < rowArr.length && !skipCols.has(j)) j++;
    data.push({
      range: "'" + sheetName + "'!" + _colLetter(i) + rowNumber + ":" + _colLetter(j - 1) + rowNumber,
      values: [rowArr.slice(i, j)]
    });
    i = j;
  }
  if (!data.length) return { ok: true };
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: 'USER_ENTERED', data }
  });
  return { ok: true };
}

// ===== Categorías (listas para los desplegables) =====
function _colLetter(idx) {
  let s = '', n = idx + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
// La inversa: "A" → 0, "N" → 13, "AA" → 26.
function _colIdx(letras) {
  let n = 0;
  String(letras || '').toUpperCase().split('').forEach(c => {
    const v = c.charCodeAt(0) - 64;
    if (v >= 1 && v <= 26) n = n * 26 + v;
  });
  return n - 1;
}
// Fila de encabezados de un área (por defecto la 1). Índice 0-based dentro de values.
// La fila donde están los encabezados, en base 0.
//
// Si el área la declara, se usa esa. Si no, se busca: la primera fila con al
// menos tres celdas escritas. Hay hojas —la Lista de Clientes— que traen un
// bloque de título arriba y los encabezados más abajo; leerlos de la fila 1
// daba encabezados vacíos, y al guardar un cambio no había a qué columna
// escribirlo, así que la edición "no se guardaba" sin dar error.
//
// Lectura y escritura DEBEN usar esta misma función: si una encuentra la fila 19
// y la otra la 1, se lee una cosa y se escribe otra.
function _hrIdx(cfg, values) {
  if (cfg && cfg.headerRow && cfg.headerRow > 1) return cfg.headerRow - 1;
  if (!values || !values.length) return 0;
  const conDatos = (fila) => (fila || []).filter(c => String(c == null ? '' : c).trim() !== '').length;
  // La fila 1 con suficientes datos es el caso normal: se respeta
  if (conDatos(values[0]) >= 3) return 0;
  for (let i = 1; i < Math.min(values.length, 40); i++) {
    if (conDatos(values[i]) >= 3) return i;
  }
  return 0;
}
function _norm(s) { return String(s).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' '); }

// Un tel\u00e9fono no es un monto.
//
// Google Sheets convierte "5541350553" en N\u00daMERO al guardarlo, as\u00ed que la hoja
// lo devuelve con separador de miles: "5,541,350,553". As\u00ed sal\u00eda en los PDFs y
// en el panel. Los capturados con espacios ("52 55 5431 6018") se salvaron
// porque Google los dej\u00f3 como texto.
//
// Se agrupa como se lee en M\u00e9xico. Lo que no sean 10 d\u00edgitos \u2014ni 12/13 con lada
// 52\u2014 se devuelve en d\u00edgitos pelones: un tel\u00e9fono mal capturado se tiene que
// ver mal capturado, no se completa a la fuerza.
function telTexto(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/[\s\-()+]/.test(s)) return s;          // ya viene legible
  if (!/^[\d.,]+$/.test(s)) return s;         // trae letras o algo m\u00e1s: no se toca
  const d = s.replace(/[^\d]/g, '');
  if (d.length === 10) return d.slice(0, 2) + ' ' + d.slice(2, 6) + ' ' + d.slice(6);
  if (d.length === 12 && d.slice(0, 2) === '52')
    return '52 ' + d.slice(2, 4) + ' ' + d.slice(4, 8) + ' ' + d.slice(8);
  if (d.length === 13 && d.slice(0, 3) === '521')
    return '52 1 ' + d.slice(3, 5) + ' ' + d.slice(5, 9) + ' ' + d.slice(9);
  return d;
}
// Nombre de la pestaña de categorías por área (si no está listado, usa 'CATEGORIAS').
const CATEGORIES_SHEETS = {
  // Las respuestas de marketing salen de la pestaña "Categorías" del Dashboard Comercial
  ventas_registro:     'Categorías',
  cotizaciones:        'Categorías',
  leads:               'Categorías',
  showroom:            'Categorías',
  compras_registro:    'CATEGORIAS-COMPRAS',
  compras_proveedores: 'CATEGORIAS',
  proyectos_registro:  'CATEGORIAS-PROYECTOS',
  prod_ordenes:        'CATEGORIAS-PRODUCCION'
};
function _categoriesSheetFor(key) {
  const cfg = SHEETS[key];
  if (!cfg) return null;
  return { id: cfg.id, sheetName: CATEGORIES_SHEETS[key] || 'CATEGORIAS' };
}

// Listas que viven en OTRO archivo y se comparten entre pantallas.
//
// Los despachos son el caso: la lista está en la pestaña CATEGORIAS del archivo de
// Clientes, y hace falta igual al cotizar, al registrar una venta y al dar de alta
// un lead. Antes cada pantalla ofrecía los despachos que encontraba en sus propias
// filas, así que un interiorista nuevo no aparecía hasta que ya tuviera un cliente.
const CATEGORIAS_COMPARTIDAS = {
  Despacho: {
    id: () => (SHEETS.ventas_clientes || {}).id,
    // Primero la pestaña propia de despachos —ahí viven también los que todavía
    // son prospectos, con su correo y su teléfono—; si no existe, la columna de
    // CATEGORIAS, que es donde estaban hasta ahora.
    sheetName: ['Despachos', 'CATEGORIAS'],
    areas: ['leads', 'showroom', 'cotizaciones', 'ventas_registro', 'funnel', 'fin_cxc',
            'expediente', 'ventas_clientes']
  }
};
// La primera pestaña de la lista que exista y traiga la columna
async function _hojaCompartida(comp, campo) {
  const id = typeof comp.id === 'function' ? comp.id() : comp.id;
  if (!id) return null;
  const nombres = Array.isArray(comp.sheetName) ? comp.sheetName : [comp.sheetName];
  for (const n of nombres) {
    try {
      const vv = await readRange(id, n);
      const hh = (vv[0] || []).map(h => String(h).trim());
      if (hh.some(h => _norm(h) === _norm(campo))) return { id, sheetName: n, values: vv, headers: hh };
    } catch (e) { /* esa pestaña no existe: se prueba la siguiente */ }
  }
  return null;
}
async function _categoriaCompartida(campo) {
  const c = CATEGORIAS_COMPARTIDAS[Object.keys(CATEGORIAS_COMPARTIDAS)
    .filter(k => _norm(k) === _norm(campo))[0]];
  if (!c) return null;
  const id = typeof c.id === 'function' ? c.id() : c.id;
  return id ? { id, sheetName: c.sheetName, campo } : null;
}
async function getCategories(key) {
  const c = _categoriesSheetFor(key);
  if (!c) return {};
  let values;
  try { values = await readRange(c.id, c.sheetName); }
  catch (e) { return {}; } // si el archivo no tiene pestaña CATEGORIAS, sin desplegables
  if (!values.length) return {};
  const headers = values[0].map(h => String(h).trim());
  const out = {};
  headers.forEach((h, col) => {
    if (!h) return;
    const list = [];
    for (let i = 1; i < values.length; i++) {
      const v = values[i][col];
      if (v != null && String(v).trim() !== '') list.push(String(v).trim());
    }
    out[h] = list;
  });
  // Y las listas que viven en otro archivo, como los despachos
  for (const campo of Object.keys(CATEGORIAS_COMPARTIDAS)) {
    const comp = CATEGORIAS_COMPARTIDAS[campo];
    if ((comp.areas || []).indexOf(key) === -1) continue;
    try {
      const h = await _hojaCompartida(comp, campo);
      if (!h) continue;
      const col = h.headers.findIndex(x => _norm(x) === _norm(campo));
      const lista = out[campo] ? out[campo].slice() : [];
      for (let i = 1; i < h.values.length; i++) {
        const v = h.values[i][col];
        const t = v == null ? '' : String(v).trim();
        if (t && lista.indexOf(t) === -1) lista.push(t);
      }
      out[campo] = lista.sort((a, b) => a.localeCompare(b, 'es'));
    } catch (e) { /* si no se puede leer, se queda con lo de su propia hoja */ }
  }
  return out;
}
async function addCategory(key, categoria, valor) {
  // Si es una lista compartida —los despachos—, se escribe en su archivo, para
  // que el interiorista nuevo aparezca en todas las pantallas y no solo en ésta.
  const comp = CATEGORIAS_COMPARTIDAS[Object.keys(CATEGORIAS_COMPARTIDAS)
    .filter(k => _norm(k) === _norm(categoria))[0]];
  let c = _categoriesSheetFor(key);
  if (comp && (comp.areas || []).indexOf(key) !== -1) {
    const h = await _hojaCompartida(comp, categoria);
    if (h) c = { id: h.id, sheetName: h.sheetName };
  }
  if (!c) throw new Error('Área sin hoja de categorías.');
  const sheets = getSheets();
  const values = await readRange(c.id, c.sheetName);
  const headers = (values[0] || []).map(h => String(h).trim());
  let col = -1;
  for (let i = 0; i < headers.length; i++) {
    if (_norm(headers[i]) === _norm(categoria)) { col = i; break; }
  }
  if (col === -1) throw new Error('No existe la categoría "' + categoria + '" en la hoja CATEGORIAS.');
  let row = 1;
  while (row < values.length && values[row][col] != null && String(values[row][col]).trim() !== '') row++;
  const range = "'" + c.sheetName + "'!" + _colLetter(col) + (row + 1);
  await sheets.spreadsheets.values.update({
    spreadsheetId: c.id, range, valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[valor]] }
  });
  return { ok: true };
}

// ===== Tokens de sesión (HMAC firmado) =====
function signToken(payload) {
  const body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: Date.now() + SESSION_MS }))).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verifyToken(token) {
  try {
    if (!token) return null;
    const parts = String(token).split('.');
    const body = parts[0], sig = parts[1] || '';
    const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (Date.now() > data.exp) return null;
    // ===== El nombre del usuario, con el nombre que todos esperan =====
    //
    // El token guarda el usuario en `u`, pero CINCO handlers lo leían como
    // `ses.usuario` (add, update, anular, nomina-guardar, banco-aprobar). Como
    // esa propiedad no existía, `quien` salía vacío y `_sellar` se devolvía sin
    // escribir: la columna **Última actualización** llevaba en blanco desde que
    // se agregó. Comprobado el 10 nov en *Salidas de Inventario* (columna T,
    // puesta el 9 nov): ni un solo renglón sellado, con salidas capturadas de
    // por medio. Era justo lo que pidió Nico el 6 nov —"indicar quién hizo la
    // operación, para poder rastrear la salida y la entrada"— y nunca funcionó.
    //
    // Se arregla aquí, en la sesión, y no en cada handler: así vale también para
    // los tokens que ya están en la calle, sin obligar a nadie a volver a entrar.
    if (data && !data.usuario && data.u) data.usuario = data.u;
    return data;
  } catch (e) { return null; }
}

// Devuelve la sesión solo si el usuario puede escribir (no es lector)
function verifyWriter(token) {
  const s = verifyToken(token);
  if (!s) return null;
  const rol = String(s.rol || '').trim().toLowerCase();
  if (rol === 'lector' || rol === 'viewer' || rol === 'lectura') return null;
  return s;
}

// ===== Usuarios (contraseña en texto plano) =====
// Las columnas se localizan por nombre: así no importa si se agrega Correo en medio.
async function findUser(usuario) {
  const rows = await readRange(USERS_SHEET.id, USERS_SHEET.sheetName);
  if (!rows.length) return null;
  const head = (rows[0] || []).map(h => _norm(h));
  const idx = (...nombres) => {
    for (const n of nombres) {
      const i = head.indexOf(_norm(n));
      if (i !== -1) return i;
    }
    return -1;
  };
  const iU = idx('Usuario', 'User'), iC = idx('Contraseña', 'Contrasena', 'Password'),
        iN = idx('Nombre'), iR = idx('Rol', 'Perfil'), iM = idx('Correo', 'Email');
  for (let i = 1; i < rows.length; i++) {
    const f = rows[i] || [];
    const u = String(f[iU !== -1 ? iU : 0] || '');
    if (u.toLowerCase() !== String(usuario || '').toLowerCase()) continue;
    return {
      usuario: u,
      contrasena: f[iC !== -1 ? iC : 1],
      nombre: f[iN !== -1 ? iN : 2],
      correo: iM !== -1 ? f[iM] : '',
      rol: f[iR !== -1 ? iR : 3]
    };
  }
  return null;
}

// ===== Qué ve cada rol =====
// Admin ve todo. Los demás solo las áreas listadas.
const PERMISOS = {
  comercial: {
    // El catálogo es un menú propio, no un hijo de ventas: si no está aquí, no
    // aparece aunque el área esté permitida más abajo.
    // El calendario de entregas entra aquí: Comercial necesita mover fechas con el
    // cliente al teléfono, sin pasar por Logística para cada cambio.
    // Facturación entra al menú de Comercial: tenía permitida el área "Facturas y
    // complementos" pero no el menú que la contiene, así que la pantalla existía
    // y no había por dónde llegar a ella. Quien vende necesita comprobar que lo
    // que capturó ya está facturado, sin pedírselo a nadie. El menú se poda solo
    // con las áreas de abajo: de Facturación solo le sobreviven esas dos.
    menus: ['inicio', 'dashboard', 'ventas', 'inventario', 'logistica', 'facturacion', 'finanzas'],
    areas: ['inicio', 'dashboard',
            // El tablero de la venta: la misma tarjeta que ve Producción, con
            // el estado de cada pieza y su envío.
            'venta_tablero',
            'ventas_registro', 'cotizaciones', 'exhibicion', 'leads', 'showroom',
            'expediente', 'ventas_clientes', 'fin_cxc', 'fin_cobros', 'marketing', 'metas', 'inventario',
            // CFDIs y complementos: quien vende necesita saber qué factura PPD
            // sigue sin su complemento de pago, porque el plazo es el día 5 del
            // mes siguiente y a esa fecha ya no hay a quién preguntarle.
            'fac_control', 'fac_pendientes', 'cfdi_control', 'ventas_folios', 'surtir',
            'log_calendario',
            // El reporte de marketing lo pidió Camila: es ella quien llena esos
            // datos en cada cierre, así que es quien debe poder revisarlos.
            'ventas_despachos', 'ventas_marketing'],
    // No ve utilidad ni costos: son columnas de la hoja de ventas
    ocultarColumnas: ['Costo Unitario', 'Costo total', 'Costo Total', 'Costo real',
                      'Utilidad', '% Utilidad', 'Margen', 'Costos Total', 'Costo Envío']
  },
  operativo: {
    // Se le da el menú de facturación, pero dentro solo sobrevive "Qué me deben los
    // proveedores": el menú se poda solo con las áreas de abajo. Y esa pantalla, para
    // este rol, viene filtrada a los proveedores que aparecen en pedidos de producción,
    // así que no ve a los administrativos (renta, contador, software).
    // Ventas por folio sí la ve: la necesita para saber qué se vendió y qué falta
    // pedir. Va sin dinero —el handler le quita el total a este rol— porque el
    // precio de venta no es asunto de producción.
    // Entregas: el calendario ya existía, pero este rol no lo veía. Quien
    // despacha es él, así que pedía "un calendario de entregas" sin saber que
    // estaba hecho. Marcar entregado escribe la fecha de vuelta en VENTAS, que
    // es justo lo que hace al salir el camión.
    // El Catálogo es un menú de primer nivel, no un hijo de Producción: el área
    // `inventario` ya estaba permitida pero el menú se podaba antes de llegar a
    // ella, así que Nico pedía "habilitar el catálogo de productos" cuando el
    // permiso ya lo tenía.
    menus: ['inicio', 'produccion', 'inventario', 'facturacion', 'ventas', 'logistica'],
    areas: ['inicio', 'prov_pedidos', 'prov_entradas', 'prov_salidas', 'op_stock', 'op_revisar',
            'proveedores', 'inv_prov', 'inventario', 'op_envios', 'cfdi_prov', 'ventas_folios', 'surtir',
            // El showroom es trabajo de producción como cualquier otra pieza
            'exhibicion',
            // Comparativo de costos en vez del registro de ventas: ahí se ve qué
            // pidió cada venta, de dónde sale el costo de cada pieza, el valor de
            // la venta y el margen. Es lo mismo que necesitaba, mejor armado.
            'costos', 'op_traza',
            // Pagos por hacer: esa pantalla se hizo para que Nico pida los
            // anticipos y Pau los pague, y Nico nunca tuvo el permiso.
            'pagos_pedidos', 'log_calendario',
            // El tablero de la venta: lo mismo que ve Comercial, con el margen
            // y el estado de producción de cada pieza.
            'venta_tablero',
            // Su cierre de mes. El comercial vive en Ventas y en el Dashboard,
            // que este rol no tiene, así que pedía "el botón de cierre de mes"
            // sin que hubiera uno suyo.
            'op_cierre'],
    ocultarColumnas: []
  },
  // Logística: el calendario de su ruta. Marca lo revisado, lo entregado y lo
  // recogido, y deja comentarios. No ve precios ni costos.
  // (Estaba escrito dos veces: la segunda pisaba a la primera y se perdían tres
  // columnas de la lista de ocultas. Quedan unidas.)
  logistica: {
    menus: ['logistica'],
    areas: ['log_calendario'],
    ocultarColumnas: ['Precio Unitario', 'Costo Unitario', 'Costo total', 'Costo Total',
                      'Total con IVA', 'Total con envio sin impuestos', 'Utilidad',
                      '% Utilidad', 'Margen', 'Costos Total', '% descuento', 'Descuentos']
  },
  // Fiscal: facturación, impuestos, nómina y la cobranza. No ve producción ni costos.
  fiscal: {
    menus: ['inicio', 'facturacion', 'rh', 'finanzas'],
    areas: ['inicio',
            // "Qué falta facturar" es la pantalla de quien factura: es donde ve
            // qué cobro pide factura, con qué datos fiscales y si va PUE o PPD.
            // Estaba abierta para Comercial y cerrada para él, que es quien la usa.
            'fac_control', 'fac_pendientes', 'cfdi_control', 'cfdi_comp_rec', 'cfdi_prov',
            'prov_razon', 'fac_impuestos', 'fin_banco',
            'fac_emitidos',
            'rh_resumen', 'rh_personal', 'rh_nomina',
            'fin_cxc', 'fin_cobros', 'cta_clientes', 'fin_ingresos', 'fin_egresos', 'fin_efectivo',
            'fin_estados', 'fin_flujo', 'fin_balance', 'fin_gastos_op',
            'fac_comp_emitidos', 'fac_comp_recibidos', 'pagos_pedidos',
            'ventas_clientes', 'pagos_pedidos', 'ventas_folios'],
    ocultarColumnas: []
  }
};
function permisosDe(rol) {
  // Sin acentos y en minúsculas: "Logística" y "Logistica" son el mismo rol
  const r = String(rol || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!r || r === 'admin' || r === 'administrador') return null;   // null = ve todo
  return PERMISOS[r] || PERMISOS[r.replace(/s$/, '')] || null;
}
// Áreas que **solo** ve un administrador, pase lo que pase.
//
// No basta con dejarlas fuera de la lista de cada rol: los roles que no están
// en PERMISOS —staff, finanzas— ven todo por omisión, y las comisiones son el
// sueldo de dos personas. Aquí se pide admin explícito: un rol vacío o
// desconocido tampoco entra.
const SOLO_ADMIN = ['ventas_comisiones'];
function esAdminRol(rol) {
  const r = String(rol || '').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  return r === 'admin' || r === 'administrador';
}
// Val, 13 nov: *"¿podrías hacer que Úrsula vea solo el suyo y Nico solo el suyo
// y Pau los dos? o más bien ahorita Pau los dos y después que ya ellos vean el
// de cada quien"*.
//
// Pau ya es Admin, así que ella ve las dos desde hoy. Lo de "cada quien el suyo"
// queda **construido y apagado**: se prende poniendo COMISIONES_CADA_QUIEN=1 en
// Vercel, sin volver a subir código. Mientras esté apagado, Úrsula y Nico ni
// siquiera ven el renglón en el menú.
//
// Ojo: esto solo sirve cuando cada quien entre con SU usuario. Hoy comparten
// `comercialperch` y `operativoperch`, y con un usuario compartido no hay forma
// de saber quién está del otro lado.
const CADA_QUIEN_VE_LO_SUYO = /^(1|si|sí|true|on)$/i
  .test(String(process.env.COMISIONES_CADA_QUIEN || '').trim());
function vendedorDeUsuario(usuario) {
  try { return require('./comisiones').vendedorDeUsuario(usuario); }
  catch (e) { return null; }
}
function puedeVerArea(rol, key, usuario) {
  if (SOLO_ADMIN.indexOf(key) !== -1) {
    if (esAdminRol(rol)) return true;
    return CADA_QUIEN_VE_LO_SUYO && !!vendedorDeUsuario(usuario);
  }
  const p = permisosDe(rol);
  if (!p) return true;
  return p.areas.indexOf(key) !== -1;
}

// ===== Dónde captura cada rol =====
//
// Hasta ahora esto SOLO vivía en el navegador (`rolPuedeEditar` en index.html):
// el panel escondía el botón, pero `add` y `update` escribían en cualquier área
// conectada con tal de que el usuario no fuera lector. Esconder el botón no es
// un permiso. Es la misma lista, del lado del servidor, que es el que manda.
//
// El Catálogo lo editan los dos que lo usan: Comercial, que cotiza con él, y
// Producción, que es quien sabe el costo y las medidas reales del mueble
// ("que Nico también pueda editar el catálogo", Val, 10 nov).
// Es la MISMA lista que `rolPuedeEditar` en index.html, a propósito: si aquí se
// apretara más que allá, el panel enseñaría botones que el servidor rechaza, y
// quien lo sufre es quien captura. Los roles que no están aquí (staff, fiscal,
// logística, finanzas) escriben donde ya ven, igual que antes.
const EDITA_POR_ROL = {
  // 23 nov · `fin_cxc` faltaba, y con eso comercial no podía CERRAR una venta.
  // La ventana "¿Este pedido lleva factura?" —la que sale al pasar la
  // cotización a venta— guarda en Cuentas por Cobrar (`update`/`add` sobre
  // `fin_cxc`), así que desde que entró este candado (552) a Camila y a Úrsula
  // les contestaba "Tu usuario no captura en esta pantalla" justo en el último
  // paso. Veían la pantalla pero no podían escribir en ella, que es la
  // combinación que no tiene sentido: ahí es donde aterriza la venta que ellas
  // acaban de registrar, con su factura, su PUE/PPD y su uso de CFDI.
  comercial: ['ventas_registro', 'cotizaciones', 'leads', 'showroom', 'ventas_clientes',
              'ventas_despachos', 'inventario', 'log_calendario', 'fin_cxc'],
  operativo: ['prov_pedidos', 'prov_entradas', 'prov_salidas',
              'op_envios', 'pagos_pedidos', 'log_calendario', 'inventario']
};
// Áreas que el ERP calcula a partir de otras: no se escriben a mano ni siendo admin
const CALCULADAS = ['op_stock', 'op_revisar', 'op_traza', 'prov_revision',
                    'costos', 'inv_prov', 'ventas_folios',
                    // Las comisiones salen de las ventas. Lo único que se
                    // captura es el bono, y eso va por su propia pantalla.
                    'ventas_comisiones', 'ventas_marketing', 'fin_caja'];
// Cómo se llama un área en la pantalla. Un mensaje de permiso que dice
// "fin_cxc" no le sirve a nadie; uno que dice "Cuentas por cobrar" sí.
// Ojo: el menú tiene TRES niveles (Finanzas › Balance › Cuentas por Cobrar),
// así que esto va recursivo. La primera versión miraba dos y devolvía
// "fin_cxc", que es justo lo que no queremos enseñar.
function etiquetaArea(key) {
  let fuera = '';
  (function hurga(nodos) {
    (nodos || []).forEach(n => {
      if (n.key === key && !fuera) fuera = n.label || '';
      hurga(n.children);
    });
  })(MENU);
  return fuera || key;
}
function puedeEditarArea(rol, key) {
  const r = String(rol || '').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (CALCULADAS.indexOf(key) !== -1) return false;
  if (r === 'lector' || r === 'viewer' || r === 'lectura') return false;
  if (!r || r === 'admin' || r === 'administrador') return true;
  const lista = EDITA_POR_ROL[r] || EDITA_POR_ROL[r.replace(/s$/, '')];
  if (!lista) return true;                     // los demás roles, como hasta hoy
  // Y aunque esté en su lista, tiene que ser un área que ese rol vea
  return lista.indexOf(key) !== -1 && puedeVerArea(rol, key);
}

// ===== Utilidad: leer el body JSON =====
async function readBody(req) {
  if (req && req._body) return req._body;   // el router ya lo leyó
  if (req.body) {
    if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
    return req.body;
  }
  return await new Promise((resolve) => {
    let d = ''; req.on('data', c => d += c);
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); } });
  });
}

async function updateRow(spreadsheetId, sheetName, rowNumber, record) {
  const sheets = getSheets();
  const values = await readRange(spreadsheetId, sheetName);
  const headers = (values[0] || []).map(h => String(h));
  const rowArr = headers.map(h => (record && record[h] != null) ? record[h] : '');
  const lastCol = _colLetter(headers.length - 1);
  const range = "'" + sheetName + "'!A" + rowNumber + ":" + lastCol + rowNumber;
  await sheets.spreadsheets.values.update({
    spreadsheetId, range, valueInputOption: 'USER_ENTERED', requestBody: { values: [rowArr] }
  });
  return { ok: true };
}

// Columnas calculadas por fórmula en la hoja: el ERP NO las escribe (deja que la fórmula trabaje).
const FORMULA_FIELDS = {
  // Columnas calculadas por fórmula en la hoja: el panel NO las escribe (las deja intactas).
  // La hoja de 2026 calcula estas columnas sola: el ERP no las escribe, porque
  // sobreescribir una fórmula la borra para siempre y no se recupera recargando.
  ventas_registro: ['Trimestre', '#Mes', 'Año', 'Mes',
    'Precio sin IVA', 'Impuestos', 'Descuentos', 'Total Pedido',
    'Envio sin Impuestos', 'Total con envío', 'Total con envio sin impuestos',
    'Costo Unitario', 'Costo total', 'Costo Envío', 'Utilidad', 'Utilidad Final', '% Utilidad'],
  // CxC: el ERP no toca estas columnas (si son fórmula, se conservan; si no, las llena tu equipo)
  fin_cxc:            ['Por cobrar', 'Anticipo', 'Finiquito'],
  cotizaciones:       ['Trimestre', 'Año', 'Mes',
    'Precio sin IVA', 'Impuestos', 'Total Pedido',
    'Envio sin Impuestos', 'Total con envío', 'Total con envio sin impuestos',
    'Costo Unitario', 'Costo total', 'Costo Envío', 'Utilidad', 'Utilidad Final', '% Utilidad'],
  // En "Pagos por hacer" la columna Mes es =MONTH(fecha). El panel la dejó en
  // blanco en el pago del 10 nov porque esta lista no la incluía; declarada aquí,
  // ni se pisa ni se queda vacía (se continúa sola en el renglón nuevo).
  pagos_pedidos:      ['Mes'],
  compras_registro:   ['Mes'],
  proyectos_registro: ['Mes', 'Avance'],
  prod_ordenes:       ['Mes']
};

// ===== Valores por defecto al dar de alta (campos que no aparecen en el formulario) =====
const DEFAULTS = {
  ventas_registro: { 'Status': 'Por Entregar' },
  prov_pedidos:    { 'Status': 'PENDIENTE COMPLETO' },
  cotizaciones:    { 'Status': 'Pendiente' }
};

// ===== Folio automático (No. de Referencia) =====
// Formato: LETRA_MES + consecutivo del mes + "-" + año de 2 dígitos.  Ej: enero -> E1-26, E2-26 ; mayo -> MY1-26
const MES_LETRA = { 1:'E', 2:'F', 3:'M', 4:'A', 5:'MY', 6:'J', 7:'JL', 8:'AG', 9:'S', 10:'O', 11:'N', 12:'D' };
const AUTO_REF = {
  ventas_registro: { field: 'No. de Referencia', dateField: 'Fecha del Cierre' },
  // Las cotizaciones usan el mismo esquema de mes/año pero con prefijo: COT-E1-26
  cotizaciones:    { field: 'No. de Referencia', dateField: 'Fecha del Cierre', prefix: 'COT-' }
};
const _MESES_REF = { ene:1, feb:2, mar:3, abr:4, may:5, jun:6, jul:7, ago:8, sep:9, sept:9, oct:10, nov:11, dic:12, enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,
  septiembre:9,setiembre:9,octubre:10,noviembre:11,diciembre:12 };
function _mesAnioDe(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  let m;
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) return { mes: +m[2], anio: +m[1] };
  if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) return { mes: +m[2], anio: +m[3] };
  if ((m = s.match(/^(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\.?\s+(?:de\s+)?(\d{4})$/)) && _MESES_REF[m[2]])
    return { mes: _MESES_REF[m[2]], anio: +m[3] };
  const d = new Date();                         // sin fecha válida: usa la de hoy
  return { mes: d.getMonth() + 1, anio: d.getFullYear() };
}
// El folio tiene que ser del área donde se guarda.
//
// El 26 de octubre una cotización de Pair Arquitectura se guardó como "O7-26",
// sin el COT- de adelante, y chocó con la venta O7-26 de María Morales: mismo
// folio para dos cosas distintas, y de ahí se contaminan el PDF, la carpeta de
// Drive y los cobros. El folio se generaba bien, pero si llegaba uno escrito el
// servidor lo guardaba tal cual.
//
// Ahora cada área manda sobre el suyo: en cotizaciones el COT- se pone aunque no
// venga, y en ventas se quita si alguien lo trae pegado de una cotización.
function _folioDelArea(folio, prefix) {
  const v = String(folio == null ? '' : folio).trim();
  if (!v) return v;
  const pre = String(prefix || '').toUpperCase();
  const yaTraeCot = /^cot-/i.test(v);
  if (pre) return yaTraeCot ? pre + v.slice(4).trim() : pre + v;
  return yaTraeCot ? v.slice(4).trim() : v;
}
function _generarFolio(values, headers, refField, record, dateField, prefix) {
  const pre = String(prefix || '').toUpperCase();
  const { mes, anio } = _mesAnioDe(record[dateField]);
  const letra = MES_LETRA[mes] || 'X';
  const yy = String(anio % 100).padStart(2, '0');
  const iRef = headers.findIndex(h => String(h).trim().toLowerCase() === String(refField).trim().toLowerCase());
  const rx = new RegExp('^' + pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([A-Z]+)(\\d+)-(\\d{2})$');
  let maxSeq = 0;
  if (iRef !== -1) {
    for (let r = 1; r < values.length; r++) {
      const val = String(values[r][iRef] == null ? '' : values[r][iRef]).trim().toUpperCase();
      const mm = val.match(rx);
      if (mm && mm[1] === letra && mm[3] === yy) { const n = +mm[2]; if (n > maxSeq) maxSeq = n; }
    }
  }
  return pre + letra + (maxSeq + 1) + '-' + yy;
}

// Crea la pestaña si no existe
// Los nombres de las pestañas de un archivo, en el orden en que están.
// Lo usa Efectivo y Bancos para descubrir las cuentas sin tenerlas escritas en
// el código.
async function listarPestanas(spreadsheetId) {
  const sheets = getSheets();
  const r = await sheets.spreadsheets.get({
    spreadsheetId, fields: 'sheets.properties.title'
  });
  return ((r.data && r.data.sheets) || [])
    .map(x => (x.properties && x.properties.title) || '').filter(Boolean);
}

async function asegurarPestana(spreadsheetId, nombre) {
  const sheets = getSheets();
  let titles = [];
  try { titles = await listTabs(spreadsheetId); } catch (e) { titles = []; }
  if (titles.some(t => _norm(t) === _norm(nombre))) {
    return titles.filter(t => _norm(t) === _norm(nombre))[0];
  }
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title: nombre } } }] }
  });
  delete _tabsCache[spreadsheetId];
  return nombre;
}

// Vacía una pestaña y escribe la tabla completa (matriz de filas)
// Agrega filas al final de una pestaña, sin tocar lo que ya está.
// Si la pestaña no existe, se crea con los encabezados que se le pasen.
// filas = arreglo de renglones, cada renglón un arreglo de celdas.
//
// Si llega un objeto {columna: valor} se acomoda solo bajo los encabezados. No
// es por comodidad: mandarlo como objeto hacía que Google contestara "Invalid
// JSON payload... Unknown name 'Fecha del pago'", un error ilegible que le
// aparecía completo a quien estaba capturando un cobro.
async function appendRows(spreadsheetId, nombre, filas, encabezados) {
  if (!filas || !filas.length) return { ok: true, filas: 0 };
  if (filas.some(f => f && !Array.isArray(f) && typeof f === 'object')) {
    if (!encabezados || !encabezados.length) {
      throw new Error('appendRows recibió objetos sin encabezados con los que acomodarlos.');
    }
    filas = filas.map(f => Array.isArray(f) ? f
      : encabezados.map(h => (f && f[h] != null ? f[h] : '')));
  }
  const real = await asegurarPestana(spreadsheetId, nombre);
  const sheets = getSheets();
  if (encabezados && encabezados.length) {
    const actual = await readRange(spreadsheetId, real).catch(() => []);
    if (!actual.length || !(actual[0] || []).some(x => String(x).trim())) {
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: "'" + real + "'!A1",
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [encabezados] }
      });
    }
  }
  await sheets.spreadsheets.values.append({
    spreadsheetId, range: "'" + real + "'!A1",
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: filas }
  });
  return { ok: true, filas: filas.length };
}

async function escribirTabla(spreadsheetId, nombre, matriz) {
  const sheets = getSheets();
  const real = await asegurarPestana(spreadsheetId, nombre);
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: "'" + real + "'" });
  if (!matriz.length) return { filas: 0 };
  // Se asegura que la cuadrícula tenga filas suficientes
  try { await _asegurarFilas(spreadsheetId, real, matriz.length + 5); } catch (e) { /* sigue */ }
  await sheets.spreadsheets.values.update({
    spreadsheetId, range: "'" + real + "'!A1",
    valueInputOption: 'RAW', requestBody: { values: matriz }
  });
  return { filas: matriz.length - 1, pestana: real };
}

// Escribe celdas sueltas (varios rangos en una sola llamada)
// Vaciar un rango. Se usa SOLO en las pestañas que son del propio ERP —la
// libreta de Vigilancia—, nunca en las hojas de captura del cliente: ahí los
// renglones no se borran, se vacían uno por uno y dejando dicho quién fue.
async function clearRange(spreadsheetId, range) {
  const sheets = getSheets();
  await sheets.spreadsheets.values.clear({ spreadsheetId, range });
  return true;
}

async function writeCells(spreadsheetId, data) {
  if (!data || !data.length) return;
  const sheets = getSheets();
  // Antes de escribir, que la cuadrícula dé: si el rango se sale, Google tira
  // el lote entero y no se guarda nada. Se mira el rango más lejano de cada
  // pestaña del lote y se ensancha o se alarga esa pestaña lo necesario.
  const pide = {};
  data.forEach(d => {
    const m = String(d.range || '').match(/^'?([^'!]+)'?!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?/);
    if (!m) return;
    const hoja = m[1];
    const col = _colIdx(m[4] || m[2]) + 1;
    const fil = Number(m[5] || m[3]);
    if (!pide[hoja]) pide[hoja] = { col: 0, fil: 0 };
    if (col > pide[hoja].col) pide[hoja].col = col;
    if (fil > pide[hoja].fil) pide[hoja].fil = fil;
  });
  for (const hoja of Object.keys(pide)) {
    // Si no se puede medir la pestaña, se intenta escribir igual: el error de
    // Google es más claro que uno inventado aquí.
    try { await _asegurarColumnas(spreadsheetId, hoja, pide[hoja].col); } catch (e) { /* sigue */ }
    try { await _asegurarFilas(spreadsheetId, hoja, pide[hoja].fil); } catch (e) { /* sigue */ }
  }
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: 'USER_ENTERED', data }
  });
}

// Arma la fila a partir del registro, tolerando diferencias de acentos/espacios/mayúsculas
// en los nombres de campo (ej. "Total con envio" -> columna "Total con envío").
// Un 15 en una columna de porcentaje NO es 15%.
//
// La hoja guarda un 15% como 0.15 y la fórmula de Descuentos multiplica por esa
// celda. Escribir el número 15 pelón la vuelve 1500%: una venta de $58,000 con
// 15% de descuento salió con $750,000 de descuento y un total de -$812,000, y
// arrastró el mes entero del dashboard a negativo. El formulario de alta ya
// mandaba "15%", pero la edición en tarjeta dejaba escribir "15" a secas.
//
// Se arregla aquí, antes de escribir, porque hay varias puertas a la misma
// columna —alta, edición en tabla, edición en tarjeta, versión nueva, pasar
// cotización a venta— y tapar una sola deja las otras abiertas.
function _esColumnaPorcentaje(h) { return /^\s*%/.test(String(h || '')); }
function _normalizaPorcentajes(headers, fila) {
  headers.forEach((h, i) => {
    if (!_esColumnaPorcentaje(h)) return;
    const v = fila[i];
    if (v == null || String(v).trim() === '') return;
    const t = String(v).trim();
    if (/%\s*$/.test(t)) return;                       // ya viene como 15%
    const n = parseFloat(t.replace(/,/g, '.'));
    if (isNaN(n) || n === 0) return;
    if (n > 0 && n < 1) return;                        // ya es fracción: 0.15
    fila[i] = n + '%';                                 // 15 -> "15%" -> 0.15
  });
  return fila;
}

// Costo Total y Costo Total + IVA son producto de Cantidad x Costo Unitario.
//
// En Pedidos, Entradas y Salidas esas columnas NO son fórmula: las escribe el
// panel. Al dar de alta se calculan bien, pero al editar la cantidad se quedaban
// con el número viejo. Nico bajó a 0 el renglón repetido del PCH-T-074 y el
// pedido siguió debiéndole $30,693.60 a TANDEM.
//
// Va aquí, antes de escribir, por lo mismo que los porcentajes: hay varias
// puertas a la misma columna y tapar una sola deja las otras abiertas.
const AREAS_CON_COSTO_LITERAL = ['prov_pedidos', 'prov_entradas', 'prov_salidas'];
function _recalculaCostos(key, headers, fila) {
  if (AREAS_CON_COSTO_LITERAL.indexOf(key) === -1) return fila;
  const idx = (...nombres) => headers.findIndex(h =>
    nombres.some(n => _norm(h) === _norm(n)));
  const iQ = idx('Cantidad');
  const iCU = idx('Costo Unitario', 'Costo unitario');
  const iCT = idx('Costo Total', 'Costo total', 'Costo');
  const iIVA = idx('Costo Total + IVA', 'Costo Total con IVA');
  if (iQ === -1 || iCU === -1) return fila;
  const numero = (v) => {
    const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isNaN(n) ? 0 : n;
  };
  // Si no vienen los dos datos, no se inventa un total: se deja como estaba.
  const vacio = (i) => fila[i] == null || String(fila[i]).trim() === '';
  if (vacio(iQ) || vacio(iCU)) return fila;
  const total = Math.round(numero(fila[iQ]) * numero(fila[iCU]) * 100) / 100;
  if (iCT !== -1) fila[iCT] = total;
  if (iIVA !== -1) fila[iIVA] = Math.round(total * 1.16 * 100) / 100;
  return fila;
}

function _esColumnaTelefono(h) {
  const s = _norm(h);
  return s.indexOf('telefono') === 0 || s === 'tel' || s === 'celular' ||
         s === 'whatsapp' || s === 'movil';
}
function _filaDesde(headers, record) {
  const m = {};
  Object.keys(record || {}).forEach(k => { m[_norm(k)] = record[k]; });
  return headers.map(h => {
    let v;
    if (record && record[h] != null) v = record[h];
    else { const x = m[_norm(h)]; v = (x != null) ? x : ''; }
    // Un teléfono se guarda como TEXTO. Con USER_ENTERED, Google convierte
    // "5541350553" en número y desde entonces la hoja lo muestra como
    // "5,541,350,553" —así acabaron casi todos los de VENTAS y COTIZACIONES—.
    // Guardándolo con espacios, "55 4135 0553", Google lo deja en paz y además
    // se lee mejor. Lo que no encaja en un formato conocido lleva apóstrofo,
    // que Google entiende como "esto es texto" y no se guarda en la celda.
    if (_esColumnaTelefono(h) && v !== '' && v != null) {
      const t = telTexto(v);
      if (!t) return '';
      return /[\s\-()+]/.test(t) ? t : "'" + t;
    }
    return v;
  });
}

// ===== Alta y edición de registros (respetando columnas calculadas) =====
// ===== El rastro: quién tocó el renglón y cuándo =====
//
// "En 'Salidas' indicar quién hizo la operación, para poder rastrear la salida y
// la entrada" (Nico, 6 nov).
//
// Se escribe desde el SERVIDOR, no desde el navegador: la hora del servidor no
// se puede cambiar y el usuario sale de la sesión firmada, así que el rastro no
// depende de la buena fe de nadie. Si la hoja no tiene la columna, no pasa nada;
// y si la celda trae fórmula, no se toca.
const COLS_SELLO = ['ultima actualizacion', 'usuario', 'capturo', 'registro quien',
                    'quien lo hizo', 'hecho por'];
const MESES_SELLO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
                     'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function _ahoraMx() {
  // La hora de México, sin depender de la zona en la que corra el servidor
  const p = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  const mes = MESES_SELLO[(+p.month || 1) - 1];
  return (+p.day) + ' ' + mes + ' ' + p.year + ' ' + p.hour + ':' + p.minute;
}
function _sellar(headers, record, usuario, skip) {
  if (!usuario) return record;
  const i = headers.findIndex((h, k) =>
    !(skip && skip.has(k)) && COLS_SELLO.indexOf(_norm(h)) !== -1);
  if (i === -1) return record;                 // esta hoja no lleva rastro
  record[headers[i]] = String(usuario) + ' / ' + _ahoraMx();
  return record;
}

function _skipCols(key, headers) {
  const skip = new Set();
  (FORMULA_FIELDS[key] || []).forEach(f => {
    // OJO: la hoja tiene encabezados repetidos (dos "Mes", dos "Tipo de Producto").
    // Se protegen TODAS las columnas que coincidan, no solo la primera.
    headers.forEach((h, i) => { if (_norm(h) === _norm(f)) skip.add(i); });
  });
  return skip;
}
// ===== Una cotización NO es una venta =====
//
// Cotizaciones y ventas viven en la MISMA pestaña, distinguidas por el folio:
// las cotizaciones llevan prefijo `COT-` (ver FOLIOS). Pero ningún reporte las
// separaba: el cierre, el comparativo de costos, el Tablero y ventas por folio
// solo dejaban fuera lo CANCELADO, así que una cotización sumaba como venta.
//
// Se vio el 11 de noviembre con la **COT-O50-26** de CAMILA FERNANDEZ, status
// *"Vendida N5-26"*: 2 Banca Coa por **$39,440**. Esa cotización ya se había
// convertido en la venta **N5-26**, que trae las mismas 2 Banca Coa por los
// mismos $39,440. El mismo mueble contado dos veces — y encima sin costo
// capturado, así que aparecía con **100% de utilidad** e inflaba el margen.
//
// Dos marcas, cualquiera basta:
//   · el folio empieza con COT-
//   · el status dice "Vendida …" (la cotización ya se volvió venta, y la venta
//     es la otra fila)
function esCotizacion(folio, status) {
  if (/^cot\s*-/i.test(String(folio == null ? '' : folio).trim())) return true;
  return /^vendid[ao]\b/i.test(String(status == null ? '' : status).trim());
}

// ¿Alguno de estos números de pedido ya está cerrado?
//
// Cerrado = TODOS sus renglones están ENTREGADO o CANCELADO. Si le queda uno
// pendiente, el pedido sigue vivo y se le puede agregar. Devuelve el primero
// que esté cerrado, o null.
//
// Existe por lo del 11 de noviembre: a un pedido ENTREGADO y facturado
// (COT-000071651 de ARTELL, de la AG13-26) se le coló un concepto nuevo, y
// deshacerlo obligó a vaciar un renglón de un pedido ya cerrado.
// `filas` es opcional: la hoja ya leída, tal cual (encabezados incluidos). Sirve
// para no releerla cuando quien llama ya la tiene, y para poder probar esto.
async function pedidoCerrado(numeros, filas) {
  const lista = (Array.isArray(numeros) ? numeros : [numeros])
    .map(x => _norm(x)).filter(Boolean);
  if (!lista.length) return null;
  const cfg = SHEETS['prov_pedidos'];
  if (!cfg || !cfg.id) return null;
  let values = filas;
  if (!values) {
    try { values = await readRange(cfg.id, await resolveSheetName(cfg)); }
    catch (e) { return null; }      // sin poder leer, no se bloquea a nadie
  }
  if (!values || !values.length) return null;
  const hr = _hrIdx(cfg, values);
  const H = (values[hr] || []).map(h => String(h).trim());
  const iNo = H.findIndex(h => ['pedido proveedor', 'pedido'].indexOf(_norm(h)) !== -1);
  const iSt = H.findIndex(h => _norm(h) === 'status');
  if (iNo === -1 || iSt === -1) return null;
  for (const n of lista) {
    let hay = 0, cerrados = 0, status = '';
    for (let i = hr + 1; i < values.length; i++) {
      const f = values[i] || [];
      if (_norm(f[iNo]) !== n) continue;
      hay++;
      const s = String(f[iSt] == null ? '' : f[iSt]).trim();
      if (/entregad|cancelad/i.test(s)) { cerrados++; if (!status) status = s; }
    }
    if (hay > 0 && hay === cerrados) {
      // El número tal como se escribió, no normalizado: es lo que se le enseña
      const tal = (Array.isArray(numeros) ? numeros : [numeros])
        .filter(x => _norm(x) === n)[0];
      return { pedido: String(tal == null ? n : tal).trim(), status, renglones: hay };
    }
  }
  return null;
}

async function addRecord(key, record, usuario) {
  const cfg = SHEETS[key];
  if (!cfg) throw new Error('Esta área no está conectada.');
  const sheetName = await resolveSheetName(cfg);
  const values = await readRange(cfg.id, sheetName);
  const hr = _hrIdx(cfg, values);
  const headers = (values[hr] || []).map(h => String(h));
  record = Object.assign({}, record || {});

  // Valores por defecto (solo si el campo llegó vacío)
  const defs = DEFAULTS[key] || {};
  Object.keys(defs).forEach(f => {
    if (record[f] == null || String(record[f]).trim() === '') record[f] = defs[f];
  });

  // Folio automático (No. de Referencia)
  const ar = AUTO_REF[key];
  if (ar) {
    const iRef = headers.findIndex(h => String(h).trim().toLowerCase() === String(ar.field).trim().toLowerCase());
    if (iRef !== -1) {
      const actual = headers[iRef];
      if (record[actual] == null || String(record[actual]).trim() === '') {
        record[actual] = _generarFolio(values, headers, ar.field, record, ar.dateField, ar.prefix);
      } else {
        record[actual] = _folioDelArea(record[actual], ar.prefix);
      }
    }
  }

  const skip = _skipCols(key, headers);
  _sellar(headers, record, usuario, skip);
  const rowArr = _recalculaCostos(key, headers, _normalizaPorcentajes(headers, _filaDesde(headers, record)));
  // **Siempre se decide la fila aquí**, tenga la hoja fórmulas o no.
  //
  // Antes, una hoja sin columnas de fórmula se iba por `appendRow`, que es el
  // "append" de Google: ese busca la tabla desde arriba y la da por terminada en
  // el PRIMER renglón vacío. En *Gastos Manuales* había uno vacío en el 421, así
  // que el pago de TANDEM del 10 de noviembre se escribió en el 420 —entre los
  // gastos de octubre— y nadie lo pidió ahí. El append de Google no sirve para
  // hojas que la gente llena a mano y deja huecos.
  let target = await _dondeEscribir(cfg, sheetName, values, hr, headers, 1, skip);
  if (skip.size === 0) {
    target = Math.max(target, await _pisoDe(key, sheetName));
    try { await _asegurarFilas(cfg.id, sheetName, target); } catch (e) { /* se ve abajo */ }
    await _confirmaVacios(cfg.id, sheetName, target, 1, headers, skip);
    await writeRowSkipping(cfg.id, sheetName, target, rowArr, skip);
    await _subePiso(key, sheetName, target + 1);
    return { ok: true, fila: target };
  }
  // Con fórmulas: escribe sin tocar las calculadas y luego las continúa
  target = Math.max(target, await _pisoDe(key, sheetName));
  try { await _asegurarFilas(cfg.id, sheetName, target); } catch (e) { /* si falla, el error se verá abajo */ }
  await _confirmaVacios(cfg.id, sheetName, target, 1, headers, skip);
  await writeRowSkipping(cfg.id, sheetName, target, rowArr, skip);
  await _subePiso(key, sheetName, target + 1);
  // Continúa las fórmulas: se busca la última fila que SÍ las tenga y se copian.
  //
  // Esto fallaba en silencio. Un renglón sin fórmulas no se ve roto —el ERP
  // calcula el importe por su cuenta y la tarjeta se ve bien— pero en la hoja
  // el Total Pedido queda vacío, esa venta suma cero en el dashboard y nadie se
  // entera. Pasó con el segundo atril de la O6-26. Ahora se dice.
  const form = await _continuaFormulas(cfg.id, sheetName, skip, target, hr, 1);
  return form.ok ? { ok: true, fila: target }
                 : { ok: true, fila: target, sinFormulas: [target], porque: form.porque };
}
// ===== Alta de VARIOS registros de un mismo pedido (una fila por producto, mismo folio) =====
// folioFijo: cuando se agrega un producto a un pedido que YA existe. Sin esto se
// genera un folio nuevo y el producto acaba en otra cotización, que es lo que
// pasaba con el botón "Agregar producto".
// La fecha con la que vienen los registros nuevos, para comparar solo contra el
// mismo día: dos cotizaciones iguales en semanas distintas sí son dos.
function prepared0Fecha(records, cFec) {
  if (!cFec || !records.length) return '';
  const v = records[0][cFec];
  return v == null ? '' : String(v).trim();
}

// Áreas cuya historia vive repartida en dos archivos durante la migración.
//
// Las ventas de 2026 están en su archivo nuevo, con las fórmulas buenas, y lo de
// años anteriores sigue en el Dashboard Comercial. Los reportes que miran varios
// años necesitan los dos; lo que se captura va siempre al nuevo.
const AREAS_UNIDAS = { ventas_registro: ['ventas_historico'] };

// Los valores de un área incluyendo su histórico, con los encabezados del área
// principal. Si una columna no existe en el archivo viejo, llega vacía en vez de
// correr los datos de lugar.
//
// NO se usa al escribir: para eso cada área escribe en su propio archivo, y
// mezclar aquí haría que el ERP calculara mal en qué renglón agregar.
async function readRangeUnion(key) {
  const cfg = SHEETS[key];
  if (!cfg || !cfg.id) return [];
  const values = await readRange(cfg.id, await resolveSheetName(cfg));
  const otras = AREAS_UNIDAS[key] || [];
  if (!otras.length || !values.length) return values;

  const hr = _hrIdx(cfg, values);
  const H = (values[hr] || []).map(h => String(h).trim());
  const salida = values.slice();

  // 1 dic. Camila: *"me está dobleteando los ingresos"* — el cierre de noviembre
  // daba $833,112 para CAMILA FERNANDEZ cuando su venta es de $483,205. La razón
  // es exacta: **el histórico ya trae 2026**. La pestaña VENTAS del Dashboard
  // Comercial apila `='Ventas 2023'!A2`, 2024, 2025 **y 2026**, y aquí se le
  // pegaba encima del registro del año. Cada venta de 2026 contada dos veces:
  // 412 renglones repetidos, noviembre incluido.
  //
  // El registro del año manda sobre su propio folio. Si un folio ya está en la
  // hoja principal, lo que traiga el histórico de ese folio es una copia y no se
  // suma. Así el histórico sigue aportando 2023, 2024 y 2025, que es para lo que
  // está, sin tocar nada de lo que ya vive en el registro.
  const iFol = _colFolioIdx(H);
  const yaEsta = {};
  if (iFol !== -1) {
    for (let i = hr + 1; i < values.length; i++) {
      const f = _norm((values[i] || [])[iFol]);
      if (f) yaEsta[f] = 1;
    }
  }
  let repetidos = 0;

  for (const k2 of otras) {
    const c2 = SHEETS[k2];
    if (!c2 || !c2.id) continue;
    try {
      const v2 = await readRange(c2.id, await resolveSheetName(c2));
      if (!v2.length) continue;
      const hr2 = _hrIdx(c2, v2);
      const H2 = (v2[hr2] || []).map(h => String(h).trim());
      const mapa = H.map(h => H2.findIndex(x => _norm(x) === _norm(h)));
      for (let i = hr2 + 1; i < v2.length; i++) {
        const f = v2[i] || [];
        if (!f.some(c => String(c == null ? '' : c).trim() !== '')) continue;
        const fila = mapa.map(j => (j === -1 ? '' : (f[j] == null ? '' : f[j])));
        if (iFol !== -1) {
          const fol = _norm(fila[iFol]);
          if (fol && yaEsta[fol]) { repetidos++; continue; }
        }
        salida.push(fila);
      }
    } catch (e) { /* si el histórico no se puede leer, se sigue con lo nuevo */ }
  }
  if (repetidos) salida._repetidosDelHistorico = repetidos;
  return salida;
}

async function addRecordsBatch(key, records, folioFijo, usuario) {
  const cfg = SHEETS[key];
  if (!cfg) throw new Error('Esta área no está conectada.');
  if (!Array.isArray(records) || !records.length) throw new Error('No hay productos en la venta.');
  const sheetName = await resolveSheetName(cfg);
  const values = await readRange(cfg.id, sheetName);
  const hr = _hrIdx(cfg, values);
  const headers = (values[hr] || []).map(h => String(h));
  const skip = _skipCols(key, headers);
  const defs = DEFAULTS[key] || {};

  // Candado contra el folio repetido.
  //
  // Una cotización salió tres veces: el mismo cliente, los mismos productos, el
  // mismo día. Sea por un doble clic, por un reintento del navegador o por un
  // error de red que respondió tarde, el resultado es basura que alguien tiene
  // que ir a borrar a mano.
  //
  // Antes de escribir se busca si esa misma cotización ya existe hoy. Si está,
  // se devuelve su folio y no se escribe nada.
  if (!folioFijo && ['cotizaciones', 'ventas_registro'].indexOf(key) !== -1) {
    try {
      const cRef = headers.filter(h => ['no. de referencia', 'folio']
        .indexOf(_norm(h)) !== -1)[0];
      const cCli = headers.filter(h => _norm(h) === 'cliente')[0];
      const cPro = headers.filter(h => ['producto', 'productos']
        .indexOf(_norm(h)) !== -1)[0];
      const cCan = headers.filter(h => _norm(h) === 'cantidad')[0];
      const cFec = headers.filter(h => /^fecha/.test(_norm(h)))[0];
      if (cRef && cCli && cPro) {
        // La firma de lo que se quiere guardar: cliente, productos y cantidades
        const firma = (lista) => _norm(lista.map(x =>
          _norm(x.cli) + '|' + _norm(x.pro) + '|' + _norm(x.can)).sort().join('~'));
        const nuevo = firma(records.map(r => ({
          cli: r[cCli], pro: r[cPro], can: r[cCan] })));
        const hoy = prepared0Fecha(records, cFec);
        const porFolio = {};
        for (let i = hr + 1; i < values.length; i++) {
          const o = {}; headers.forEach((h, j) => { o[h] = values[i][j]; });
          const fol = String(o[cRef] == null ? '' : o[cRef]).trim();
          if (!fol) continue;
          if (hoy && cFec && _norm(o[cFec]) !== _norm(hoy)) continue;   // otro día
          (porFolio[fol] = porFolio[fol] || []).push({
            cli: o[cCli], pro: o[cPro], can: o[cCan] });
        }
        const repetido = Object.keys(porFolio).filter(f => firma(porFolio[f]) === nuevo)[0];
        if (repetido) {
          return { ok: true, folio: repetido, filas: 0, yaExistia: true,
                   aviso: 'Esa cotización ya estaba guardada como ' + repetido +
                          ': no se creó otra.' };
        }
      }
    } catch (e) { /* si la comprobación falla, se guarda normal */ }
  }

  // Preparar cada registro con sus valores por defecto
  const prepared = records.map(r => {
    const rec = Object.assign({}, r || {});
    Object.keys(defs).forEach(f => {
      if (rec[f] == null || String(rec[f]).trim() === '') rec[f] = defs[f];
    });
    // El rastro va en cada renglón del lote, no solo en el primero
    _sellar(headers, rec, usuario, skip);
    return rec;
  });

  // Un SOLO folio para todo el pedido (basado en la fecha del primer registro)
  let folio = null;
  const ar = AUTO_REF[key];
  if (ar) {
    const iRef = headers.findIndex(h => _norm(h) === _norm(ar.field));
    if (iRef !== -1) {
      // Un folio que llega del navegador se corrige al área donde se guarda: es
      // por aquí —el alta de varios productos de un jalón— que la cotización de
      // Pair Arquitectura entró como "O7-26" en vez de "COT-O7-26".
      //
      // Y solo se respeta si ESE folio ya existe en ESTA área, que es el único
      // caso para el que se inventó: "+ Agregar producto" a un pedido que ya
      // está. Un folio que no existe aquí viene arrastrado de otra pantalla, y
      // pegarle productos a algo que no existe es peor que darle folio nuevo.
      const pedido = folioFijo ? _folioDelArea(folioFijo, ar.prefix) : '';
      const existeYa = pedido && values.some((f, i) =>
        i > 0 && _norm(f[iRef]) === _norm(pedido));
      folio = existeYa
        ? pedido
        : _generarFolio(values, headers, ar.field, prepared[0], ar.dateField, ar.prefix);
      const actual = headers[iRef];
      prepared.forEach(rec => {
        if (rec[actual] == null || String(rec[actual]).trim() === '') rec[actual] = folio;
        else rec[actual] = _folioDelArea(rec[actual], ar.prefix);
      });
    }
  }

  // Primera fila realmente vacía; se escriben N filas consecutivas
  let target = await _dondeEscribir(cfg, sheetName, values, hr, headers,
                                    prepared.length, skip);
  // El piso manda: nunca por arriba del renglón más abajo que el ERP ya escribió
  target = Math.max(target, await _pisoDe(key, sheetName));
  try { await _asegurarFilas(cfg.id, sheetName, target + prepared.length); } catch (e) { /* se verá abajo */ }
  // Último candado antes de escribir: que esos renglones de verdad estén vacíos
  await _confirmaVacios(cfg.id, sheetName, target, prepared.length, headers, skip);
  for (let n = 0; n < prepared.length; n++) {
    const rowArr = _recalculaCostos(key, headers, _normalizaPorcentajes(headers, _filaDesde(headers, prepared[n])));
    await writeRowSkipping(cfg.id, sheetName, target + n, rowArr, skip);
  }
  await _subePiso(key, sheetName, target + prepared.length);
  const form = await _continuaFormulas(cfg.id, sheetName, skip, target, hr, prepared.length);
  const out = { ok: true, folio: folio, filas: prepared.length, fila: target };
  if (!form.ok) {
    out.sinFormulas = form.filas;
    out.porque = form.porque;
  }
  return out;
}

// Hay datos que son de la VENTA, no del renglón.
//
// A dónde se entrega, a quién, qué día, quién vendió: una venta de tres muebles
// son tres renglones con el mismo folio, y esos datos tienen que decir lo mismo
// en los tres. Cambiándolos de uno en uno es como se acaba con la mitad de los
// renglones apuntando a la dirección vieja, y el que entrega no tiene forma de
// saber cuál es la buena. Al editar uno, se cambian todos los del folio.
// Lo que es de la VENTA y no de cada mueble: corregirlo en un renglón lo corrige
// en todos, que es lo que uno espera.
//
// **La Fecha del Cierre se salió de esta lista el 11 de noviembre.** Estaba
// aquí y arrastrarla hizo un destrozo callado en la AG13-26 de Sofía Sáenz:
// alguien editó UN renglón y los seis se movieron del **21 de agosto al 28 de
// octubre**, con lo que Trimestre pasó de 3 a 4 y Mes de Agosto a Octubre.
// $256,615 cambiaron de mes y de trimestre en todos los reportes sin que nadie
// lo pidiera. La fecha de cierre es la fecha en que se reconoce la venta: se
// cambia a mano, renglón por renglón, y a propósito.
const CAMPOS_DEL_FOLIO = {
  ventas_registro: ['Direccion de envio', 'Dirección de envío', 'Telefono', 'Teléfono',
                    'Fecha de entrega acordada', 'Tiempo de entrega',
                    'Despacho', 'Vendedor'],
  cotizaciones:    ['Direccion de envio', 'Dirección de envío', 'Telefono', 'Teléfono',
                    'Fecha de entrega acordada', 'Tiempo de entrega',
                    'Despacho', 'Vendedor']
};

async function updateRecord(key, rowNumber, record, usuario) {
  const cfg = SHEETS[key];
  if (!cfg) throw new Error('Esta área no está conectada.');
  const sheetName = await resolveSheetName(cfg);
  const values = await readRange(cfg.id, sheetName);
  const hr = _hrIdx(cfg, values);
  const headers = (values[hr] || []).map(h => String(h));
  const skip = _skipCols(key, headers);
  _sellar(headers, record, usuario, skip);
  const rowArr = _recalculaCostos(key, headers, _normalizaPorcentajes(headers, _filaDesde(headers, record)));

  // El folio se averigua ANTES de escribir: escribir el renglón ya cambió la
  // fila, y leerla después puede dar el valor nuevo o ninguno.
  const iRef = headers.findIndex(h => ['no. de referencia', 'folio'].indexOf(_norm(h)) !== -1);
  const antesFila = (values[Number(rowNumber) - 1] || []).slice();
  const folio = iRef === -1 ? '' : _norm(antesFila[iRef]);

  await writeRowSkipping(cfg.id, sheetName, Number(rowNumber), rowArr, skip);

  const tambien = await _propagarAlFolio(key, cfg, sheetName, values, hr, headers,
                                         skip, Number(rowNumber), record, iRef, folio, antesFila);
  // El aviso tiene que LLEGAR. El servidor devolvía `tambien` y el panel buscaba
  // `aviso`: el mensaje se perdía por el nombre y el usuario solo leía "Cambios
  // guardados", sin enterarse de que su cambio había alcanzado otros renglones.
  // Así se movió la AG13-26 completa sin que nadie lo viera.
  if (!tambien) return { ok: true };
  const partes = [];
  if (tambien.filas) {
    partes.push('También se actualiz' + (tambien.campos.length === 1 ? 'ó' : 'aron') + ' ' +
      tambien.campos.join(', ') + ' en ' + tambien.filas +
      (tambien.filas === 1 ? ' renglón más' : ' renglones más') + ' del mismo folio.');
  }
  if (tambien.distintas) {
    partes.push(tambien.distintas +
      (tambien.distintas === 1 ? ' renglón ya decía' : ' renglones ya decían') +
      ' otra cosa y se respetaron.');
  }
  return { ok: true, tambien, aviso: partes.join(' ') };
}

// Copia a los demás renglones del mismo folio los campos que son de la venta.
// Solo los que de verdad cambiaron, y nunca una columna de fórmula.
async function _propagarAlFolio(key, cfg, sheetName, values, hr, headers, skip, fila,
                                record, iRef, folio, antesFila) {
  const lista = CAMPOS_DEL_FOLIO[key];
  if (!lista || !lista.length || !record) return null;
  if (iRef === -1 || !folio) return null;

  // Qué columnas tocar: las que vienen en el cambio y son del folio
  const cols = [];
  headers.forEach((h, j) => {
    if (skip.has(j)) return;
    if (!lista.some(n => _norm(n) === _norm(h))) return;
    const clave = Object.keys(record).filter(k => _norm(k) === _norm(h))[0];
    if (clave == null) return;
    cols.push({ j, valor: record[clave] == null ? '' : record[clave], header: h,
                antes: String((antesFila || [])[j] == null ? '' : (antesFila || [])[j]).trim() });
  });
  if (!cols.length) return null;

  const celdas = [], campos = {};
  let filas = 0, distintas = 0;
  for (let r = hr + 1; r < values.length; r++) {
    if (r + 1 === fila) continue;
    const f = values[r] || [];
    if (_norm(f[iRef]) !== folio) continue;
    let tocada = false, respetada = false;
    cols.forEach(c => {
      const suyo = String(f[c.j] == null ? '' : f[c.j]).trim();
      if (suyo === String(c.valor).trim()) return;          // ya dice lo mismo
      // Un vacío NO se arrastra. Borrar un dato en un renglón es casi siempre un
      // descuido —se limpió el campo para escribir otra cosa y se guardó— y
      // arrastrarlo deja la venta entera sin ese dato. En la AG13-26 se vació
      // así la dirección de envío de los seis renglones. Llenar se propaga;
      // borrar no: eso se hace a mano, donde se ve lo que se está borrando.
      if (String(c.valor).trim() === '') return;
      // Solo se arrastra lo que venía IGUAL que este renglón, o lo que está en
      // blanco porque nadie lo llenó.
      //
      // Un renglón que ya decía otra cosa está así a propósito: una venta puede
      // llevar dos muebles a dos direcciones y en dos fechas distintas —pasa con
      // los despachos— y pisarla sería borrar un dato bueno sin que nadie lo
      // note. Esos se dejan como están y se avisa.
      if (suyo !== '' && suyo !== c.antes) { respetada = true; return; }
      celdas.push({ range: "'" + sheetName + "'!" + _letraCol(c.j) + (r + 1),
                    values: [[c.valor]] });
      campos[c.header] = 1;
      tocada = true;
    });
    if (tocada) filas++;
    else if (respetada) distintas++;
  }
  if (!celdas.length) return distintas ? { filas: 0, campos: [], distintas } : null;
  await writeCells(cfg.id, celdas);
  return { filas, campos: Object.keys(campos), distintas };
}
function _letraCol(i) {
  let s = '', n = i + 1;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// ===== Tablas de referencia (autocompletado al elegir una opción) =====
// Por área: hoja del mismo archivo, columna clave y columnas que se autocompletan.
// Autocompletados por área. Cada área puede tener VARIOS (lista).
// keyField = campo del formulario que se vuelve desplegable.
// keyAliases = nombre(s) de la columna en la hoja fuente que llena el desplegable.
// id = (opcional) archivo distinto al del área. fills = campos que se autocompletan.
// filter = (opcional) solo incluye filas disponibles.
const LOOKUPS = {
  ventas_registro: [
    {
      // Cascada de producto: eliges Producto -> Material -> Material Extra (si aplica)
      // y se autocompletan Tipo de Producto y Precio Unitario desde el catálogo.
      type: 'cascade',
      id: CFG.ARCHIVOS.CATALOGO,   // archivo "Lista de Precios 2026"
      sheetName: 'Lista de Precios 2026',
      sheetNamePattern: 'Lista de Precios {AAAA}',   // en 2027 usa sola la pestaña de 2027
      headerRow: 2,                                          // los encabezados están en la FILA 2 (la 1 es un título)
      // { field: campo en VENTAS, from: nombre(s) en el CATÁLOGO, fromIndex: respaldo por posición (0-based) }
      levels: [
        { field: 'Producto',       from: ['Productos', 'Producto', 'Nombre'], fromIndex: 1 },        // col B
        { field: 'Material',        from: ['Material', 'Coleccion', 'Colección'], fromIndex: 2 },      // col C (madera)
        { field: 'Material Extra',  from: ['Material Extra', 'Material extra', 'Material 2', 'Material2',
                                            'Segundo Material', 'Material Secundario', 'Acabado', 'Tapizado'], fromIndex: 3 }  // col D
      ],
      fills: [
        { field: 'Tipo de Producto', from: ['Tipo de Producto', 'Categoria producto', 'Categoría', 'Tipo de Mueble'] },
        { field: 'Precio Unitario',  from: ['Precio Unitario', 'Precio de Venta', 'Precio Venta', 'Precio', 'PVP'] },   // <- columna "Precio Unitario" de Lista de Precios
        { field: 'Costo Unitario',   from: ['Costos Total', 'Costo Unitario', 'Costo Total', 'Costos', 'Costo'] },
        // Para la cotización (si el catálogo aún no las tiene, se escriben a mano en el formulario)
        { field: 'Descripción',      from: ['Descripción', 'Descripcion', 'Detalle', 'Descripción del producto'] },
        { field: 'Medidas',          from: ['Medidas', 'Dimensiones', 'Medida', 'Tamaño'] },
        { field: 'Foto',             from: ['Fotos', 'Foto', 'Imagen'] }
      ]
      // (sin filtro de "Disponible": el catálogo es lista de precios / bajo pedido)
    },
    {
      id: CFG.ARCHIVOS.CLIENTES,  // archivo "Lista de Clientes"
      sheetName: CFG.PESTANAS.clientes,
      keyField: 'Cliente',                      // campo del formulario de Ventas
      keyAliases: ['Nombre/Razón Social', 'Nombre Comercial', 'Razón Social', 'Cliente'],
      // Al elegir el cliente, se autocompletan estos campos de la venta desde la Lista de Clientes:
      fills: [
        { from: ['Teléfono', 'Telefono', 'Tel', 'Celular', 'Teléfono 1', 'Teléfono principal'], to: 'Telefono' },
        { from: ['Dirección de envío', 'Direccion de envio', 'Dirección', 'Direccion', 'Domicilio',
                 'Dirección de Envío', 'Dirección completa', 'Dirección de entrega'], to: 'Direccion de envio' },
        { from: ['Despacho'], to: 'Despacho' }
      ]
    }
  ],
  cotizaciones: [
    {
      // Cascada de producto: eliges Producto -> Material -> Material Extra (si aplica)
      // y se autocompletan Tipo de Producto y Precio Unitario desde el catálogo.
      type: 'cascade',
      id: CFG.ARCHIVOS.CATALOGO,   // archivo "Lista de Precios 2026"
      sheetName: 'Lista de Precios 2026',
      sheetNamePattern: 'Lista de Precios {AAAA}',   // en 2027 usa sola la pestaña de 2027
      headerRow: 2,                                          // los encabezados están en la FILA 2 (la 1 es un título)
      // { field: campo en VENTAS, from: nombre(s) en el CATÁLOGO, fromIndex: respaldo por posición (0-based) }
      levels: [
        { field: 'Producto',       from: ['Productos', 'Producto', 'Nombre'], fromIndex: 1 },        // col B
        { field: 'Material',        from: ['Material', 'Coleccion', 'Colección'], fromIndex: 2 },      // col C (madera)
        { field: 'Material Extra',  from: ['Material Extra', 'Material extra', 'Material 2', 'Material2',
                                            'Segundo Material', 'Material Secundario', 'Acabado', 'Tapizado'], fromIndex: 3 }  // col D
      ],
      fills: [
        { field: 'Tipo de Producto', from: ['Tipo de Producto', 'Categoria producto', 'Categoría', 'Tipo de Mueble'] },
        { field: 'Precio Unitario',  from: ['Precio Unitario', 'Precio de Venta', 'Precio Venta', 'Precio', 'PVP'] },   // <- columna "Precio Unitario" de Lista de Precios
        { field: 'Costo Unitario',   from: ['Costos Total', 'Costo Unitario', 'Costo Total', 'Costos', 'Costo'] },
        // Para la cotización (si el catálogo aún no las tiene, se escriben a mano en el formulario)
        { field: 'Descripción',      from: ['Descripción', 'Descripcion', 'Detalle', 'Descripción del producto'] },
        { field: 'Medidas',          from: ['Medidas', 'Dimensiones', 'Medida', 'Tamaño'] },
        { field: 'Foto',             from: ['Fotos', 'Foto', 'Imagen'] }
      ]
      // (sin filtro de "Disponible": el catálogo es lista de precios / bajo pedido)
    },
    {
      id: CFG.ARCHIVOS.CLIENTES,  // archivo "Lista de Clientes"
      sheetName: CFG.PESTANAS.clientes,
      keyField: 'Cliente',                      // campo del formulario de Ventas
      keyAliases: ['Nombre/Razón Social', 'Nombre Comercial', 'Razón Social', 'Cliente'],
      // Al elegir el cliente, se autocompletan estos campos de la venta desde la Lista de Clientes:
      fills: [
        { from: ['Teléfono', 'Telefono', 'Tel', 'Celular', 'Teléfono 1', 'Teléfono principal'], to: 'Telefono' },
        { from: ['Dirección de envío', 'Direccion de envio', 'Dirección', 'Direccion', 'Domicilio',
                 'Dirección de Envío', 'Dirección completa', 'Dirección de entrega'], to: 'Direccion de envio' },
        { from: ['Despacho'], to: 'Despacho' }
      ]
    }
  ],
  proyectos_registro: [
    {
      id: CFG.ARCHIVOS.CLIENTES,  // archivo "Lista de Clientes"
      sheetName: CFG.PESTANAS.clientes,
      keyField: 'Cliente',
      keyAliases: ['Nombre Comercial', 'Nombre/Razón Social', 'Razón Social', 'Cliente'],
      fills: []
    }
  ],
  leads: [
    { id: CFG.ARCHIVOS.CLIENTES, sheetName: CFG.PESTANAS.clientes,
      keyField: 'Contacto', keyAliases: ['Cliente', 'Nombre/Razón Social', 'Nombre'],
      fills: [{ from: ['Despacho'], to: 'Despacho' }] },
    // El despacho se puede elegir solo, sin escribir primero el nombre
    { id: CFG.ARCHIVOS.CLIENTES, sheetName: CFG.PESTANAS.clientes,
      keyField: 'Despacho', keyAliases: ['Despacho'], fills: [] }
  ],
  showroom: [
    { id: CFG.ARCHIVOS.CLIENTES, sheetName: CFG.PESTANAS.clientes,
      keyField: 'Cliente', keyAliases: ['Nombre/Razón Social'], fills: [{ from: ['Despacho'], to: 'Despacho' }] }
  ],
  // Funnel: el Cliente se sugiere desde la Lista de Clientes (pero se puede escribir uno nuevo)
  funnel: [
    {
      id: CFG.ARCHIVOS.CLIENTES,  // archivo "Lista de Clientes"
      sheetName: CFG.PESTANAS.clientes,
      keyField: 'Cliente',
      keyAliases: ['Nombre/Razón Social', 'Nombre Comercial', 'Razón Social', 'Cliente'],
      fills: [ { from: ['Despacho'], to: 'Despacho' } ]
    }
  ],
  // Pedidos a proveedores: producto y material salen del catálogo; el costo se propone solo
  op_envios: [
    {
      // Al escribir el folio de la venta se llenan solos el cliente y a dónde va
      type: 'lookup',
      id: CFG.ARCHIVOS.VENTAS,
      sheetName: CFG.PESTANAS.ventas,
      keyField: 'Pedido',
      keyAliases: ['No. de Referencia', 'Folio', 'Pedido'],
      fills: [
        { to: 'Cliente',  from: ['Cliente'] },
        { to: 'Destino',  from: ['Direccion de envio', 'Dirección de envío', 'Dirección de Entrega'] },
        { to: 'Status',   from: ['Status'] },
        { to: 'Fecha Estimada de Entrega', from: ['Fecha de entrega acordada'] },
        { to: 'Fecha de Entrega Real', from: ['Fecha de entrega real'] }
      ],
      // Se suman por folio: las piezas de la venta y lo que se le cobró de envío
      sumarVarios: [
        { campo: 'Piezas', col: ['Cantidad'] },
        { campo: 'Cobrado al Cliente', col: ['Envio', 'Envío'] }
      ]
    }
  ],

  // Entradas: el formulario de alta no tenía ni un desplegable, así que todo se
  // escribía a mano —proveedor, pedido, mueble, material— y cualquier dedazo dejaba
  // la entrada sin poder ligarse a su pedido. Ahora se elige en cascada desde los
  // pedidos que ya existen: proveedor, luego SUS pedidos, luego los muebles de ESE
  // pedido. El folio del cliente y la fecha se traen solos.
  prov_entradas: [
    {
      type: 'cascade',
      id: CFG.ARCHIVOS.PRODUCCION,
      sheetName: CFG.PESTANAS.pedidos,
      levels: [
        { field: 'Proveedor',       from: ['Proveedor'] },
        { field: 'Pedido Proveedor',from: ['Pedido Proveedor', 'Pedido'] },
        { field: 'Item',            from: ['Productos', 'Producto', 'Item'] },
        { field: 'Material',        from: ['Material'] }
      ],
      // Lo que se copia del renglón del pedido una vez elegido el mueble. Solo
      // se llenan los campos que existan en Entradas; los demás se ignoran.
      fills: ['Folio cliente']
    }
  ],
  prov_pedidos: [
    {
      type: 'cascade',
      id: CFG.ARCHIVOS.CATALOGO,
      sheetName: 'Lista de Precios 2026',
      sheetNamePattern: 'Lista de Precios {AAAA}',
      headerRow: 2,
      levels: [
        { field: 'Producto', from: ['Productos', 'Producto'], fromIndex: 1 },
        // El material ofrece también el Material Extra: al proveedor se le puede pedir
        // la madera o el tejido por separado, según qué componente surta.
        { field: 'Material', from: ['Material'], fromIndex: 2,
          union: ['Material Extra'], unionIndex: [3] }   // col D
      ],
      // Sin fills: el costo NO sale del catálogo, sale de Costos Unitarios según el
      // proveedor. Si ese proveedor no surte ese mueble, el campo se queda vacío.
      fills: []
    },
    {
      id: CFG.ARCHIVOS.PROVEEDORES,
      sheetName: CFG.PESTANAS.proveedores,
      keyField: 'Proveedor',
      keyAliases: ['Nombre/Razón Social', 'Razón Social', 'Proveedor'],
      // Cuánto tarda normalmente ese proveedor. Con eso el pedido propone la fecha
      // estimada de entrega, que se queda editable por si hay una urgencia.
      // Si la columna no existe todavía en la Lista de Proveedores, no pasa nada:
      // el campo simplemente no se propone.
      fills: [{ from: ['Días de entrega', 'Dias de entrega', 'Días de Entrega',
                       'Tiempo de entrega', 'Días', 'Dias'], to: '_DiasEntrega' }]
    },
    {
      // El costo unitario lo manda la pestaña "Costos Unitarios": depende del proveedor,
      // del año y de la combinación producto + material. Se rellena solo y es editable.
      // Vive en el archivo del CATÁLOGO (antes el código la buscaba en Operación 2026,
      // donde ya no está). Se prueban los tres archivos por si cambia de casa.
      type: 'tabla',
      id: CFG.ARCHIVOS.CATALOGO,
      idAlt: [CFG.ARCHIVOS.PRODUCCION, CFG.ARCHIVOS.OPERACION],
      sheetName: CFG.PESTANAS.costosUnitarios,
      llaves: [
        { campo: 'Producto',  col: ['Productos', 'Producto'] },
        { campo: 'Material',  col: ['Material 1', 'Material'] },
        { campo: 'Proveedor', col: ['Proveedor'] }
      ],
      anioCol: 'Año',
      fills: [{ field: 'Costo Unitario', from: ['Costos Unitarios', 'Costo Unitario'] }]
    }
  ],
  compras_registro: [
    {
      sheetName: CFG.PESTANAS.proveedores,        // completá el id en SHEETS.compras_proveedores
      keyField: 'Proveedor',                    // campo del formulario de Compras
      keyAliases: ['Nombre Comercial', 'Razón Social', 'Nombre/Razón Social', 'Proveedor'],
      fills: [],
      // Solo proveedores activos (compara sin distinguir mayúsculas/acentos)
      filter: { field: ['Status', 'Estatus', 'Estado'], equalsAny: ['ACTIVO'] }
    }
  ]
};

async function _resolveLookup(cfgArea, lk) {
  const srcId = lk.id || cfgArea.id;   // por defecto, misma hoja del área; lk.id permite otro archivo
  let values;
  const lkName = await resolveSheetName({ id: srcId, sheetName: lk.sheetName, sheetNamePattern: lk.sheetNamePattern });
  try { values = await readRange(srcId, lkName); }
  catch (e) { return null; }
  if (!values.length) return null;
  const headers = values[0].map(h => String(h).trim());
  const findCol = (names) => {
    const list = Array.isArray(names) ? names : [names];
    for (const a of list) {
      const i = headers.findIndex(h => _norm(h) === _norm(a));
      if (i !== -1) return i;
    }
    return -1;
  };
  const keyCol = findCol(lk.keyAliases || [lk.keyField]);
  if (keyCol === -1) return null;

  // Filtro de disponibilidad (opcional)
  const flt = lk.filter || null;
  const filterCol = (flt && flt.field) ? findCol(flt.field) : -1;
  function passes(row) {
    if (!flt || filterCol === -1) return true;
    const v = String(row[filterCol] == null ? '' : row[filterCol]).trim();
    if (flt.notEmpty) return v !== '';
    if (flt.gt0) { const n = parseFloat(v.replace(/[^0-9.,\-]/g, '').replace(/,/g, '')); return !isNaN(n) && n > 0; }
    if (flt.equalsAny) return flt.equalsAny.some(x => _norm(x) === _norm(v));
    if (flt.notIn) return !flt.notIn.some(x => _norm(x) === _norm(v));
    return true;
  }

  const fills = lk.fills || [];
  const options = [];
  const map = {};
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!passes(row)) continue;
    const name = String(row[keyCol] == null ? '' : row[keyCol]).trim();
    if (!name) continue;
    if (options.indexOf(name) === -1) options.push(name);
    const rec = {};
    fills.forEach(f => {
      // f puede ser un string (mismo nombre en ambas hojas) o { from, to }:
      //   from = columna(s) posibles en la hoja de origen (Clientes/Proveedores)
      //   to   = nombre del campo destino en el formulario (Ventas)
      const target = (typeof f === 'string') ? f : f.to;
      const source = (typeof f === 'string') ? f : f.from;
      const c = findCol(source);
      if (c !== -1 && target) rec[target] = String(row[c] == null ? '' : row[c]).trim();
    });
    const aSumar = lk.sumarVarios || (lk.sumar ? [lk.sumar] : []);
    aSumar.forEach(sm => {
      const cS = findCol(sm.col || [sm.campo]);
      if (cS === -1) return;
      const n = parseFloat(String(row[cS] == null ? '' : row[cS]).replace(/[^0-9.\-]/g, ''));
      if (isNaN(n)) return;
      const prev = map[name] ? parseFloat(map[name][sm.campo] || 0) || 0 : 0;
      rec[sm.campo] = Math.round((prev + n) * 100) / 100;
    });
    map[name] = Object.assign({}, map[name] || {}, rec);
  }
  options.sort(function (a, b) { return a.localeCompare(b, 'es'); });
  // Normaliza fills a la lista de destinos para que el frontend sepa qué campos llenar.
  const fillTargets = fills.map(f => (typeof f === 'string') ? f : f.to).filter(Boolean);
  (lk.sumarVarios || (lk.sumar ? [lk.sumar] : [])).forEach(sm => fillTargets.push(sm.campo));
  return { keyField: lk.keyField, fills: fillTargets, options, map };
}

// Devuelve TODOS los lookups de un área (lista, ya resueltos).
// Resuelve una cascada: devuelve todas las variantes (filas) con sus niveles y campos a autocompletar.
function _esVacioNivel(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return s === '' || s === 'na' || s === 'n/a' || s === '-' || s === '--' ||
         s === 'ninguno' || s === 'ninguna' || s === 'no aplica' || s === 'none';
}
async function _resolveCascade(cfgArea, lk) {
  const srcId = lk.id || cfgArea.id;
  let values;
  const lkName = await resolveSheetName({ id: srcId, sheetName: lk.sheetName, sheetNamePattern: lk.sheetNamePattern });
  try { values = await readRange(srcId, lkName); }
  catch (e) { return null; }
  if (!values.length) return null;
  // Encabezados: por defecto fila 1; si la hoja tiene un título arriba, usar headerRow (ej. 2).
  const hr = (lk.headerRow && lk.headerRow > 1) ? (lk.headerRow - 1) : 0;
  if (values.length <= hr) return null;
  const headers = values[hr].map(h => String(h).trim());
  const findCol = (names) => {
    const list = Array.isArray(names) ? names : [names];
    for (const a of list) { const i = headers.findIndex(h => _norm(h) === _norm(a)); if (i !== -1) return i; }
    return -1;
  };

  // Cada nivel: string, o { field, from:[alias...], fromIndex } (fromIndex = respaldo por posición 0-based)
  const levelCols = (lk.levels || []).map(l => {
    const field = (typeof l === 'string') ? l : l.field;
    const from  = (typeof l === 'string') ? l : (l.from || l.field);
    let cIdx = findCol(from);
    if (cIdx === -1 && typeof l === 'object' && l.fromIndex != null && l.fromIndex < headers.length) cIdx = l.fromIndex;
    // "union": el nivel también ofrece los valores de otras columnas.
    // Ej. Material del catálogo ofrece Material Y Material Extra, porque al proveedor
    // se le puede pedir la madera o el tejido por separado.
    // La unión también lleva respaldo por posición, igual que el nivel.
    //
    // Sin él, el 6 de noviembre —cuando la pestaña del catálogo se quedó sin su
    // renglón de encabezados— el Producto y el Material seguían saliendo (tienen
    // fromIndex) y el Material Extra desaparecía: al pedir un Espejo Toqui solo
    // salían Nogal y Tzalam, nunca "Espejo". Era lo de Nico.
    const extra = [];
    if (typeof l === 'object' && l.union) {
      const idxs = Array.isArray(l.unionIndex) ? l.unionIndex
                 : (l.unionIndex != null ? [l.unionIndex] : []);
      (Array.isArray(l.union) ? l.union : [l.union]).forEach((u, k) => {
        let j = findCol(u);
        if (j === -1 && idxs[k] != null && idxs[k] < headers.length) j = idxs[k];
        if (j !== -1 && j !== cIdx) extra.push(j);
      });
    }
    return { name: field, col: cIdx, extra: extra };
  }).filter(x => x.col !== -1);
  if (!levelCols.length) return null;
  // Igual para los campos autocompletados
  const fillCols = (lk.fills || []).map(f => {
    const field = (typeof f === 'string') ? f : f.field;
    const from  = (typeof f === 'string') ? f : (f.from || f.field);
    let cIdx = findCol(from);
    if (cIdx === -1 && typeof f === 'object' && f.fromIndex != null && f.fromIndex < headers.length) cIdx = f.fromIndex;
    return { name: field, col: cIdx };
  }).filter(x => x.col !== -1);

  const flt = lk.filter || null;
  const filterCol = (flt && flt.field) ? findCol(Array.isArray(flt.field) ? flt.field[0] : flt.field) : -1;
  function passes(row) {
    if (!flt || filterCol === -1) return true;
    const v = String(row[filterCol] == null ? '' : row[filterCol]).trim();
    if (flt.gt0) { const n = parseFloat(v.replace(/[^0-9.,\-]/g, '').replace(/,/g, '')); return !isNaN(n) && n > 0; }
    if (flt.notEmpty) return v !== '';
    return true;
  }

  const conUnion = levelCols.filter(lc => lc.extra && lc.extra.length);
  const rows = [];
  for (let i = hr + 1; i < values.length; i++) {
    const row = values[i];
    if (!passes(row)) continue;
    // Una fila del catálogo puede generar varias combinaciones cuando un nivel une columnas
    if (conUnion.length) {
      const lc = conUnion[0];
      const vals = [lc.col].concat(lc.extra)
        .map(c => String(row[c] == null ? '' : row[c]).trim())
        .filter(v => v && !_esVacioNivel(v));
      const unicos = vals.filter((v, k) => vals.indexOf(v) === k);
      if (unicos.length > 1) {
        unicos.forEach(v => {
          const copia = row.slice();
          copia[lc.col] = v;
          lc.extra.forEach(c => { copia[c] = ''; });
          values.push(copia);            // se procesa como una fila más
        });
        continue;
      }
      if (unicos.length === 1 && String(row[lc.col] || '').trim() !== unicos[0]) {
        row[lc.col] = unicos[0];
      }
    }
    const rec = {};
    let anyLevel = false;
    levelCols.forEach(lc => {
      let v = String(row[lc.col] == null ? '' : row[lc.col]).trim();
      if (_esVacioNivel(v)) v = '';               // "NA", "N/A", "-", "Ninguno" = sin ese eje
      rec[lc.name] = v; if (v) anyLevel = true;
    });
    if (!anyLevel) continue;                       // fila sin producto: se ignora
    fillCols.forEach(fc => { rec[fc.name] = String(row[fc.col] == null ? '' : row[fc.col]).trim(); });
    rows.push(rec);
  }
  if (!rows.length) return null;
  return {
    type: 'cascade',
    keyField: levelCols[0].name,                   // el primer nivel es el campo "clave" (Producto)
    levels: levelCols.map(x => x.name),
    fills: fillCols.map(x => x.name),
    rows: rows
  };
}

// Tabla de consulta por varias llaves (ej. costo unitario por producto + material + proveedor).
// Se manda al navegador como una lista de filas ya normalizadas; el frontend busca ahí.
async function _resolveTabla(cfgArea, lk) {
  // La pestaña puede vivir en distintos archivos según el cliente: se prueban en
  // orden y se usa el primero que sí la tenga, en vez de fallar en silencio.
  const ids = [lk.id || cfgArea.id].concat(lk.idAlt || []).filter(Boolean);
  for (let n = 0; n < ids.length; n++) {
    const r = await _resolveTablaEn(ids[n], lk);
    if (r && r.filas && r.filas.length) return r;
  }
  return null;
}
async function _resolveTablaEn(id, lk) {
  let hoja = lk.sheetName;
  if (lk.sheetNamePattern) {
    try { hoja = await resolveSheetName({ id, sheetNamePattern: lk.sheetNamePattern }); } catch (e) { /* usa la fija */ }
  }
  let values;
  try { values = await readRange(id, hoja); } catch (e) { return null; }
  if (!values.length) return null;
  // Los encabezados pueden estar en la fila 1 o más abajo si la pestaña trae un título.
  // Se busca el primer renglón (de los tres primeros) que contenga alguna de las
  // columnas llave, en vez de dar por hecho que es el primero.
  let hr = (lk.headerRow && lk.headerRow > 1) ? (lk.headerRow - 1) : 0;
  if (!lk.headerRow) {
    const busca = [].concat.apply([], (lk.llaves || []).map(k => k.col || [k.campo]));
    for (let f = 0; f < Math.min(3, values.length); f++) {
      const fila = (values[f] || []).map(h => _norm(h));
      if (busca.some(c => fila.indexOf(_norm(c)) !== -1)) { hr = f; break; }
    }
  }
  const headers = (values[hr] || []).map(h => String(h).trim());
  const idx = (nombres) => {
    for (const n of nombres) {
      const i = headers.findIndex(h => _norm(h) === _norm(n));
      if (i !== -1) return i;
    }
    return -1;
  };
  const llaves = (lk.llaves || []).map(k => ({ campo: k.campo, i: idx(k.col || [k.campo]) }))
    .filter(k => k.i !== -1);
  if (!llaves.length) return null;
  const rellenos = (lk.fills || []).map(f => ({
    field: (typeof f === 'string') ? f : f.field,
    i: idx((typeof f === 'string') ? [f] : (f.from || [f.field]))
  })).filter(f => f.i !== -1);
  const iAnio = lk.anioCol ? idx([lk.anioCol]) : -1;

  const filas = [];
  for (let r = hr + 1; r < values.length; r++) {
    const row = values[r] || [];
    const o = { _k: llaves.map(k => _norm(row[k.i])).join('||') };
    if (!o._k.replace(/\|/g, '')) continue;
    rellenos.forEach(f => {
      const v = row[f.i];
      if (v != null && String(v).trim() !== '') o[f.field] = v;
    });
    if (!Object.keys(o).some(x => x !== '_k')) continue;
    if (iAnio !== -1) {
      const a = parseInt(String(row[iAnio]).replace(/[^0-9]/g, ''), 10);
      o._anio = isNaN(a) ? null : a;
    }
    filas.push(o);
  }
  return {
    type: 'tabla',
    campos: llaves.map(k => k.campo),
    fills: rellenos.map(f => f.field),
    conAnio: iAnio !== -1,
    // De dónde salió y qué encontró: es lo que se ve en ?action=lookup-debug
    origen: {
      archivo: id, pestana: hoja, filaDeEncabezados: hr + 1, encabezados: headers,
      llavesEncontradas: llaves.map(k => k.campo + ' → ' + headers[k.i]),
      llavesFaltantes: (lk.llaves || []).map(k => k.campo)
        .filter(c => !llaves.some(k => k.campo === c)),
      rellenosEncontrados: rellenos.map(f => f.field + ' → ' + headers[f.i]),
      rellenosFaltantes: (lk.fills || []).map(f => (typeof f === 'string') ? f : f.field)
        .filter(c => !rellenos.some(f => f.field === c)),
      conAnio: iAnio !== -1
    },
    filas: filas
  };
}

async function getLookups(key) {
  const cfgArea = SHEETS[key];
  const defs = LOOKUPS[key];
  if (!cfgArea || !defs) return [];
  const list = Array.isArray(defs) ? defs : [defs];
  const out = [];
  for (const lk of list) {
    if (lk.type === 'cascade') {
      const c = await _resolveCascade(cfgArea, lk);
      if (c && c.rows && c.rows.length) out.push(c);
      continue;
    }
    if (lk.type === 'tabla') {
      const t = await _resolveTabla(cfgArea, lk);
      if (t && t.filas && t.filas.length) out.push(t);
      continue;
    }
    const r = await _resolveLookup(cfgArea, lk);
    if (r && r.options && r.options.length) out.push(r);
  }
  return out;
}

module.exports = { MENU, SHEETS, USERS_SHEET, FORMULA_FIELDS, AREA_ROW_FILTERS, readRange, appendRow, updateRow,
  getDrive, copiarFormulas, writeCells, escribirTabla, asegurarPestana, listarPestanas, appendRows, COLUMNAS_SUGERIDAS,
  PERMISOS, permisosDe, puedeVerArea, puedeEditarArea, etiquetaArea, pedidoCerrado, esCotizacion,
  SOLO_ADMIN, esAdminRol, CADA_QUIEN_VE_LO_SUYO, vendedorDeUsuario, _pisoDe, _subePiso,
  _confirmaVacios,
  clearRange,
  resolveSheetName, areaCfg, listTabs,
  writeRowSkipping, appendRows, _hrIdx,
  addRecordsBatch, readRangeUnion, AREAS_UNIDAS,
  addRecord, updateRecord, getCategories, addCategory, getLookups,
  signToken, verifyToken, verifyWriter, findUser, readBody, telTexto,
  // Para el arreglo de fórmulas desde el panel
  _filaFuenteFormulas,
  // La hora de México, del servidor. La usan los handlers que dejan rastro
  // de quién cambió qué: el reloj del navegador se puede cambiar, éste no.
  ahoraMx: _ahoraMx };
