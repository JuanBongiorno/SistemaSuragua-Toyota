const racksSector = {
  token: '', datos: null, sector: null, desde: '', hasta: '', consulta: 0, inicializado: false
};
const racksEndpoint = '/api/racks-sector';

async function leerJsonRespuesta(res, mensajeHtml) {
  const texto = await res.text();
  const limpio = texto.trim();
  if (!limpio) throw new Error(res.ok ? 'El servidor devolvió una respuesta vacía.' : 'No se pudo contactar el servidor de consulta.');
  if (/^<!DOCTYPE|^<html/i.test(limpio)) throw new Error(mensajeHtml);
  try {
    return JSON.parse(limpio);
  } catch {
    throw new Error(mensajeHtml);
  }
}

async function iniciarRacksSector() {
  if (racksSector.inicializado) return;
  racksSector.inicializado = true;
  const cont = document.getElementById('racks-contenido');
  cont.innerHTML = '<div class="loader"><i class="fa-solid fa-circle-notch"></i> Preparando acceso…</div>';
  try {
    const res = await fetch(racksEndpoint, { cache: 'no-store' });
    const config = await leerJsonRespuesta(res, 'La consulta de racks no está disponible en el servidor.');
    if (!res.ok || !config.clientId) throw new Error(config.error || 'Configuración inválida.');
    if (!window.google?.accounts?.id) throw new Error('No se pudo cargar el acceso de Google. Intentá nuevamente.');
    google.accounts.id.initialize({ client_id: config.clientId, callback: accesoRacks });
    google.accounts.id.renderButton(document.getElementById('racks-login'), { theme: 'outline', size: 'large' });
    document.getElementById('racks-acceso').hidden = false;
    cont.innerHTML = '';
  } catch (error) {
    racksSector.inicializado = false;
    cont.innerHTML = `<div class="card" role="alert">${esc(error.message)}<div class="rack-acciones" style="margin-top:14px"><button class="btn sec" onclick="iniciarRacksSector()">Reintentar</button></div></div>`;
  }
}

function accesoRacks(respuesta) {
  racksSector.token = respuesta.credential;
  document.getElementById('racks-acceso').hidden = true;
  actualizarRacksSector();
}

function salirRacksSector() {
  racksSector.consulta++;
  racksSector.token = '';
  racksSector.datos = null;
  racksSector.sector = null;
  racksSector.desde = '';
  racksSector.hasta = '';
  google.accounts.id.disableAutoSelect();
  document.getElementById('racks-acceso').hidden = false;
  document.getElementById('racks-contenido').innerHTML = '';
}

function validarDatosRacks(datos) {
  const fechaValida = valor => typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const texto = valor => typeof valor === 'string';
  const entero = valor => Number.isSafeInteger(valor) && valor >= 0;
  if (!datos || datos.ok !== true || datos.version !== 1 || !fechaValida(datos.hoy) ||
      !texto(datos.zonaHoraria) || !Array.isArray(datos.sectores) ||
      !datos.sectores.every(texto) || !Array.isArray(datos.racks) || !Array.isArray(datos.visitas) ||
      !datos.racks.every(r => r && texto(r.numero) && texto(r.sector) && texto(r.lugar) && entero(r.capacidad) && r.capacidad > 0) ||
      !datos.visitas.every(v => v && texto(v.id) && texto(v.numero) && texto(v.sectorActual) &&
        texto(v.fecha) && !Number.isNaN(Date.parse(v.fecha)) && fechaValida(v.dia) &&
        texto(v.hora) && texto(v.sector) && texto(v.lugar) && entero(v.capacidad) && v.capacidad > 0 &&
        entero(v.llenos) && entero(v.vacios) && texto(v.operador) && texto(v.observaciones) && texto(v.foto))) {
    throw new Error('La respuesta de reposiciones es inválida.');
  }
  return datos;
}

async function actualizarRacksSector() {
  const consulta = ++racksSector.consulta;
  const cont = document.getElementById('racks-contenido');
  cont.innerHTML = '<div class="loader"><i class="fa-solid fa-circle-notch"></i> Consultando reposiciones…</div>';
  try {
    const res = await fetch(racksEndpoint, {
      method: 'POST', headers: { Authorization: 'Bearer ' + racksSector.token }, cache: 'no-store'
    });
    const datos = await leerJsonRespuesta(res, 'El servidor devolvió una respuesta inválida. Volvé a desplegar el portal.');
    if (consulta !== racksSector.consulta) return;
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        racksSector.token = '';
        document.getElementById('racks-acceso').hidden = false;
      }
      throw new Error(datos.error || 'No se pudieron consultar las reposiciones.');
    }
    racksSector.datos = validarDatosRacks(datos);
    if (!racksSector.desde) racksSector.desde = datos.hoy.slice(0, 7) + '-01';
    if (!racksSector.hasta) racksSector.hasta = datos.hoy;
    if (racksSector.sector !== null && !datos.sectores.includes(racksSector.sector)) racksSector.sector = null;
    pintarRacksSector();
  } catch (error) {
    if (consulta !== racksSector.consulta) return;
    racksSector.datos = null;
    cont.innerHTML = `<div class="card" role="alert">${esc(error.message)}${racksSector.token ? '<div class="rack-acciones" style="margin-top:14px"><button class="btn sec" onclick="actualizarRacksSector()">Reintentar</button></div>' : ''}</div>`;
  }
}

function fotoRackSector(url) {
  let enlace;
  try { enlace = new URL(url); } catch { return '<div class="hint">Foto no disponible.</div>'; }
  if (enlace.protocol !== 'https:') return '<div class="hint">Foto no disponible: enlace inválido.</div>';
  const archivo = enlace.hostname === 'drive.google.com' && enlace.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/);
  return `<div class="diario-foto">${archivo ? `<iframe loading="lazy" title="Foto de la reposición" src="https://drive.google.com/file/d/${esc(archivo[1])}/preview"></iframe>` : ''}
    <a class="rack-foto" href="${esc(enlace.href)}" target="_blank" rel="noopener noreferrer">Abrir foto original</a></div>`;
}

function pintarRacksSector() {
  const datos = racksSector.datos;
  const cont = document.getElementById('racks-contenido');
  if (!datos) return;
  const acciones = `<div class="rack-acciones"><button class="btn sec" onclick="actualizarRacksSector()">Actualizar información</button><button class="btn sec" onclick="salirRacksSector()">Cerrar sesión</button></div>`;
  if (racksSector.sector === null) {
    cont.innerHTML = acciones + (datos.sectores.length
      ? `<div class="menu">${datos.sectores.map((sector, i) => `<button type="button" data-sector-index="${i}"><i class="fa-solid fa-boxes-stacked"></i><strong>${esc(sector)}</strong><small>Ver racks y reposiciones</small></button>`).join('')}</div>`
      : '<div class="card empty">No hay sectores registrados.</div>');
    cont.querySelectorAll('[data-sector-index]').forEach(boton => boton.addEventListener('click', () => {
      racksSector.sector = datos.sectores[Number(boton.dataset.sectorIndex)];
      pintarRacksSector();
    }));
    return;
  }
  const sector = racksSector.sector;
  const actuales = datos.racks.filter(r => r.sector === sector);
  const visitas = datos.visitas.filter(v => v.sectorActual === sector && v.dia >= racksSector.desde && v.dia <= racksSector.hasta)
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const llenos = visitas.reduce((total, v) => total + v.llenos, 0);
  const vacios = visitas.reduce((total, v) => total + v.vacios, 0);
  cont.innerHTML = `<div class="rack-acciones"><button class="btn sec" onclick="volverSectores()">← Sectores</button></div>${acciones}
    <h2 class="title">${esc(sector)}</h2>
    <form class="card" id="racks-filtros">
      <div class="row"><div class="field"><label for="racks-desde">Desde</label><input id="racks-desde" type="date" required value="${esc(racksSector.desde)}"></div>
      <div class="field"><label for="racks-hasta">Hasta</label><input id="racks-hasta" type="date" required value="${esc(racksSector.hasta)}"></div></div>
      <button class="btn" type="submit">Aplicar período</button><div class="hint">Fechas inclusivas · Zona horaria de la planilla: ${esc(datos.zonaHoraria)}</div>
      <div id="racks-error-fechas" role="alert"></div>
    </form>
    <p class="hint">Período aplicado: ${esc(racksSector.desde.split('-').reverse().join('/'))} al ${esc(racksSector.hasta.split('-').reverse().join('/'))}.</p>
    <div class="kpis"><div class="kpi"><b>${actuales.length}</b><span>Racks actuales</span></div>
    <div class="kpi"><b>${llenos}</b><span>Llenos entregados en el período</span></div>
    <div class="kpi"><b>${vacios}</b><span>Vacíos retirados en el período</span></div></div>
    <p class="hint">Las entregas y retiros no representan stock actual ni consumo exacto. Los reportes pendientes de sincronización aún no aparecen.</p>
    <h2 class="title">Racks actuales</h2>
    ${actuales.length ? `<div class="rack-grid">${actuales.map(r => `<div class="item"><strong>Rack ${esc(r.numero)}</strong><small><b>Ubicación actual:</b> ${esc(r.lugar)}</small><small><b>Capacidad total:</b> ${r.capacidad}</small></div>`).join('')}</div>` : '<div class="card empty">No hay racks actuales en este sector.</div>'}
    <h2 class="title" style="margin-top:24px">Historial de reposiciones</h2>
    ${visitas.length ? visitas.map(v => `<article class="card"><div class="rack-fecha">${esc(v.dia.split('-').reverse().join('/'))} ${esc(v.hora)}</div>
      <div class="item"><strong>Rack ${esc(v.numero)}</strong>
      <small><b>Sector de la visita:</b> ${esc(v.sector) || '—'}</small><small><b>Ubicación de la visita:</b> ${esc(v.lugar) || '—'}</small>
      <small><b>Capacidad total en la visita:</b> ${v.capacidad}</small><small><b>Llenos entregados:</b> ${v.llenos} · <b>Vacíos retirados:</b> ${v.vacios}</small>
      <small><b>Operador:</b> ${esc(v.operador) || '—'}</small><small><b>Observaciones:</b> ${esc(v.observaciones) || 'Sin observaciones'}</small></div>
      ${fotoRackSector(v.foto)}</article>`).join('') : '<div class="card empty">No hay reportes sincronizados para este período. Puede haber visitas pendientes de sincronización.</div>'}`;
  document.getElementById('racks-filtros').addEventListener('submit', event => {
    event.preventDefault();
    const desde = document.getElementById('racks-desde').value;
    const hasta = document.getElementById('racks-hasta').value;
    if (!desde || !hasta || desde > hasta) {
      document.getElementById('racks-error-fechas').textContent = 'Revisá el período: desde debe ser anterior o igual a hasta.';
      return;
    }
    racksSector.desde = desde;
    racksSector.hasta = hasta;
    pintarRacksSector();
  });
}

function volverSectores() {
  racksSector.sector = null;
  pintarRacksSector();
}
