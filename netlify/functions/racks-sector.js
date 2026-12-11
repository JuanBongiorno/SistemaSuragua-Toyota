const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };

function response(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

exports.handler = async function(event) {
  const secret = process.env.PORTAL_TOYOTA_SECRET;
  const scriptUrl = process.env.RACKS_SCRIPT_URL;
  if (!secret || secret.length < 32 || !scriptUrl) {
    return response(503, { ok: false, error: 'La consulta de racks no está configurada.' });
  }
  if (event.httpMethod !== 'GET') return response(405, { ok: false, error: 'Método no permitido.' });
  try {
    const endpoint = new URL(scriptUrl);
    if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'script.google.com' ||
        !/^\/macros\/s\/[^/]+\/exec$/.test(endpoint.pathname) || endpoint.search || endpoint.hash) {
      throw new Error('URL de Apps Script inválida');
    }
    const result = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'consulta_portal_toyota', secreto: secret }),
      signal: AbortSignal.timeout(30000)
    });
    if (!result.ok) throw new Error('Apps Script no disponible');
    const resultText = await result.text();
    let data;
    try { data = JSON.parse(resultText); } catch {
      throw new Error('Apps Script devolvió HTML en lugar de JSON');
    }
    if (!data || data.ok !== true || data.version !== 1) {
      if (data && data.error === 'Acceso denegado') throw new Error('Apps Script rechazó la clave de consulta');
      if (data && data.error === 'No se pudieron leer los datos de racks') throw new Error('Apps Script no pudo leer las hojas; revisar ejecuciones de Apps Script');
      throw new Error('Respuesta inesperada de Apps Script; revisar que la URL y la versión implementada sean correctas');
    }
    return response(200, data);
  } catch (error) {
    console.error('Error al consultar racks:', error.message);
    return response(502, { ok: false, error: 'No se pudieron consultar las reposiciones. Intentá nuevamente.' });
  }
};
