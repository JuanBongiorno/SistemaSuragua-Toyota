const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function appsScript(rows, displays, catalog, timezone = 'UTC') {
  const sheets = {
    SECTORES: [['Sector'], ...catalog.sectores.map(sector => [sector])],
    CATALOGO_RACKS: [
      ['Número de rack', 'Sector', 'Ubicación', 'Capacidad'],
      ...catalog.racks.map(rack => [rack.numero, rack.sector, rack.lugar, String(rack.capacidad)])
    ],
    RACKS: displays
  };
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'secret' }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({
      getSpreadsheetTimeZone: () => timezone,
      getSheetByName: name => ({
        getDataRange: () => ({
          getValues: () => name === 'RACKS' ? rows : sheets[name],
          getDisplayValues: () => sheets[name]
        })
      })
    }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({ setMimeType: () => JSON.parse(text) })
    },
    Logger: { log() {} },
    Utilities: { formatDate(date, zone, format) {
      const iso = date.toISOString();
      if (format === 'yyyy-MM-dd' || format === 'HH:mm:ss') {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
          timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        }).formatToParts(date).map(p => [p.type, p.value]));
        return format === 'yyyy-MM-dd' ? `${parts.year}-${parts.month}-${parts.day}` : `${parts.hour}:${parts.minute}:${parts.second}`;
      }
      return iso;
    } }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'AppsScript-completo.gs'), 'utf8'), context);
  return context.consultarRacksPortal;
}

const catalog = {
  sectores: ['FRAME', 'CANOPY SUR', 'NUEVO'],
  racks: [
    { numero: '001', sector: 'CANOPY SUR', lugar: 'Nuevo lugar', capacidad: 12 },
    { numero: '002', sector: 'FRAME', lugar: 'Entrada', capacidad: 8 }
  ]
};
const rows = [
  ['Fecha', 'Rack', 'Llenos', 'Vacíos', 'Sector', 'Lugar', 'Operador', 'Obs', 'Foto', 'ID', 'Capacidad'],
  [new Date('2026-12-11T23:59:59Z'), '001', 4, 3, 'FRAME', 'Anterior', 'Ana', 'Detalle', 'https://drive.google.com/file/d/abc/view', 'id1', 10],
  [new Date('2026-12-01T10:00:00Z'), '001', 2, 1, 'FRAME', 'Anterior', 'Ana', '', '', 'id2', 10],
  [new Date('2026-11-30T23:59:59Z'), '001', 99, 99, 'FRAME', '', '', '', '', 'id3', 10],
  [new Date('2026-12-05T00:00:00Z'), '001', 99, 99, '', '', '', '', '', '', 10],
  [new Date('2026-12-05T00:00:00Z'), '001', 99, 99, '', '', '', '', '', 'old', '']
];
const displays = rows.map(row => row.map(value => String(value)));

test('doPost conserva el enrutamiento previo y separa la consulta protegida', () => {
  const calls = [];
  let locked = false;
  const lock = {
    waitLock: () => { locked = true; calls.push('lock'); },
    hasLock: () => locked,
    releaseLock: () => { locked = false; calls.push('release'); }
  };
  const context = {
    LockService: { getScriptLock: () => lock },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({ setMimeType: () => JSON.parse(text) })
    },
    Logger: { log() {} }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'AppsScript-completo.gs'), 'utf8'), context);
  context.guardarReporteBidones = () => calls.push('reporte_bidones');
  context.guardarSector = () => calls.push('crear_sector');
  context.guardarReposicion = () => calls.push('guardar_reposicion');
  context.actualizarResumenes = () => calls.push('resumen');
  context.consultarRacksPortal = () => { calls.push('consulta'); return { ok: true }; };
  const post = tipo => context.doPost({ postData: { contents: JSON.stringify({ tipo }) } });
  assert.equal(post('consulta_portal_toyota').ok, true);
  assert.deepEqual(calls.splice(0), ['consulta']);
  assert.equal(post('reporte_bidones').ok, true);
  assert.deepEqual(calls.splice(0), ['lock', 'reporte_bidones', 'release']);
  assert.equal(post('crear_sector').ok, true);
  assert.deepEqual(calls.splice(0), ['lock', 'crear_sector', 'resumen', 'release']);
  assert.equal(post('reposicion_rack').ok, true);
  assert.deepEqual(calls.splice(0), ['lock', 'guardar_reposicion', 'resumen', 'release']);
  assert.equal(post('anterior').ok, true);
  assert.deepEqual(calls.splice(0), ['lock', 'guardar_reposicion', 'release']);
});

test('Apps Script preserva catálogo, ceros, traslado y datos históricos; excluye filas antiguas', () => {
  const consulta = appsScript(rows, displays, catalog);
  assert.equal(consulta({ secreto: 'wrong' }).ok, false);
  const result = consulta({ secreto: 'secret' });
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(result.sectores), catalog.sectores);
  assert.equal(result.racks.length, 2);
  assert.equal(result.visitas.length, 3);
  const first = result.visitas[0];
  assert.equal(first.numero, '001');
  assert.equal(first.sectorActual, 'CANOPY SUR');
  assert.equal(first.sector, 'FRAME');
  assert.equal(first.lugar, 'Anterior');
  assert.equal(first.capacidad, 10);
  assert.equal(first.observaciones, 'Detalle');
  assert.equal(first.foto, 'https://drive.google.com/file/d/abc/view');
  assert.equal(first.fecha, '2026-12-11T23:59:59.000Z');
  assert.equal(first.dia, '2026-12-11');
  const broken = appsScript(rows, displays, { sectores: [], racks: [] })({ secreto: 'secret' });
  assert.equal(broken.ok, false);
});

test('el día de visita usa la zona de la planilla, no la fecha UTC', () => {
  const timestamp = new Date('2026-12-12T02:59:59Z');
  const data = [rows[0], [timestamp, '001', 1, 0, 'FRAME', 'Entrada', 'Ana', '', '', 'id', 10]];
  const result = appsScript(data, data.map(row => row.map(String)), catalog, 'America/Argentina/Buenos_Aires')({ secreto: 'secret' });
  assert.equal(result.visitas[0].fecha, '2026-12-12T02:59:59.000Z');
  assert.equal(result.visitas[0].dia, '2026-12-11');
  assert.equal(result.visitas[0].hora, '23:59:59');
});

function frontend() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      innerHTML: '', textContent: '', hidden: false, value: '', handlers: {},
      querySelectorAll: () => [], addEventListener(name, fn) { this.handlers[name] = fn; }
    });
    return elements.get(id);
  }
  const context = {
    document: { getElementById: element }, URL, console,
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'PortalToyota', 'racks-sector.js'), 'utf8'), context);
  return { context, element };
}

test('período inclusivo, totales coherentes, racks sin visitas y foto histórica', () => {
  const { context, element } = frontend();
  const data = appsScript(rows, displays, catalog)({ secreto: 'secret' });
  context.input = JSON.stringify(data);
  vm.runInContext("racksSector.datos = JSON.parse(input); racksSector.desde = '2026-12-01'; racksSector.hasta = '2026-12-11'; pintarRacksSector()", context);
  assert.match(element('racks-contenido').innerHTML, /NUEVO/);
  vm.runInContext("racksSector.sector = 'CANOPY SUR'; pintarRacksSector()", context);
  const html = element('racks-contenido').innerHTML;
  assert.match(html, /<b>6<\/b><span>Llenos entregados/);
  assert.match(html, /<b>4<\/b><span>Vacíos retirados/);
  assert.match(html, /11\/12\/2026 23:59:59/);
  assert.match(html, /Sector de la visita:<\/b> FRAME/);
  assert.match(html, /Ubicación de la visita:<\/b> Anterior/);
  assert.match(html, /Capacidad total en la visita:<\/b> 10/);
  assert.match(html, /Observaciones:<\/b> Detalle/);
  assert.match(html, /drive.google.com\/file\/d\/abc\/preview/);
  assert.match(html, /drive.google.com\/file\/d\/abc\/view/);
  assert.doesNotMatch(html, /2026-11-30/);
  vm.runInContext("racksSector.sector = 'FRAME'; pintarRacksSector()", context);
  assert.match(element('racks-contenido').innerHTML, /Rack 002/);
  assert.match(element('racks-contenido').innerHTML, /No hay reportes sincronizados/);
  vm.runInContext("racksSector.sector = 'NUEVO'; pintarRacksSector()", context);
  assert.match(element('racks-contenido').innerHTML, /No hay racks actuales/);
});

test('endpoint exige identidad autorizada y no transforma fallos en datos vacíos', async () => {
  const previous = { ...process.env };
  const oldFetch = global.fetch;
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: 'client', RACKS_ALLOWED_EMAILS: 'authorized@example.com',
    PORTAL_TOYOTA_SECRET: 's'.repeat(32), RACKS_SCRIPT_URL: 'https://script.google.com/macros/s/test/exec'
  });
  const { handler } = require('../netlify/functions/racks-sector');
  const event = { httpMethod: 'POST', headers: { authorization: 'Bearer token' } };
  let calls = 0;
  try {
    global.fetch = async () => {
      calls++;
      return { ok: true, text: async () => JSON.stringify({ aud: 'client', iss: 'https://accounts.google.com', email_verified: 'true', exp: String(Date.now() / 1000 + 300), email: 'other@example.com' }) };
    };
    assert.equal((await handler(event)).statusCode, 403);
    assert.equal(calls, 1);
    process.env.RACKS_ALLOWED_EMAILS = '*';
    global.fetch = async url => String(url).includes('tokeninfo')
      ? { ok: true, text: async () => JSON.stringify({ aud: 'client', iss: 'accounts.google.com', email_verified: true, exp: String(Date.now() / 1000 + 300), email: 'other@example.com' }) }
      : { ok: true, text: async () => JSON.stringify({ ok: true, version: 1, sectores: [], racks: [], visitas: [] }) };
    assert.equal((await handler(event)).statusCode, 200);
    global.fetch = async () => ({ ok: true, text: async () => JSON.stringify({
      aud: 'client', iss: 'accounts.google.com', email_verified: false, exp: String(Date.now() / 1000 + 300), email: 'other@example.com'
    }) });
    assert.equal((await handler(event)).statusCode, 403);
    process.env.RACKS_ALLOWED_EMAILS = 'authorized@example.com';
    assert.equal((await handler({ httpMethod: 'POST', headers: {} })).statusCode, 401);
    global.fetch = async url => String(url).includes('tokeninfo')
      ? { ok: true, text: async () => JSON.stringify({ aud: 'client', iss: 'accounts.google.com', email_verified: true, exp: String(Date.now() / 1000 + 300), email: 'authorized@example.com' }) }
      : { ok: true, text: async () => JSON.stringify({ ok: false }) };
    const failed = await handler(event);
    assert.equal(failed.statusCode, 502);
    assert.equal(JSON.parse(failed.body).ok, false);
    global.fetch = async url => String(url).includes('tokeninfo')
      ? { ok: true, text: async () => JSON.stringify({ aud: 'client', iss: 'accounts.google.com', email_verified: 'true', exp: String(Date.now() / 1000 + 300), email: 'authorized@example.com' }) }
      : { ok: true, text: async () => JSON.stringify({ ok: true, version: 1, sectores: ['NUEVO'], racks: [], visitas: [] }) };
    assert.equal(JSON.parse((await handler(event)).body).sectores[0], 'NUEVO');
  } finally {
    global.fetch = oldFetch;
    for (const key of ['GOOGLE_CLIENT_ID', 'RACKS_ALLOWED_EMAILS', 'PORTAL_TOYOTA_SECRET', 'RACKS_SCRIPT_URL']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
