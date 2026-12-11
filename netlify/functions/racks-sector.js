const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };

function response(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

exports.handler = async function(event) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const allowed = (process.env.RACKS_ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const secret = process.env.PORTAL_TOYOTA_SECRET;
  const scriptUrl = process.env.RACKS_SCRIPT_URL;
  if (!clientId || !allowed.length || !secret || secret.length < 32 || !scriptUrl) {
    return response(503, { ok: false, error: 'La consulta de racks no está configurada.' });
  }
  if (event.httpMethod === 'GET') return response(200, { ok: true, clientId });
  if (event.httpMethod !== 'POST') return response(405, { ok: false, error: 'Método no permitido.' });
  const authorization = event.headers.authorization || event.headers.Authorization || '';
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match) return response(401, { ok: false, error: 'Ingresá con una cuenta autorizada.' });
  try {
    const verify = await fetch('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ id_token: match[1] }),
      signal: AbortSignal.timeout(15000)
    });
    if (!verify.ok) return response(401, { ok: false, error: 'Sesión inválida o vencida. Ingresá nuevamente.' });
    const identityText = await verify.text();
    let identity;
    try { identity = JSON.parse(identityText); } catch { throw new Error('Respuesta inválida de Google'); }
    if (identity.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(identity.iss) ||
        ![true, 'true'].includes(identity.email_verified) || !Number.isFinite(Number(identity.exp)) || Number(identity.exp) <= Date.now() / 1000 ||
        !identity.email || (!allowed.includes('*') && !allowed.includes(String(identity.email).toLowerCase()))) {
      return response(403, { ok: false, error: 'Esta cuenta no está autorizada para consultar racks.' });
    }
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
    if (data.ok !== true || data.version !== 1) throw new Error('Respuesta inválida de Apps Script');
    return response(200, data);
  } catch (error) {
    console.error('Error al consultar racks:', error.message);
    return response(502, { ok: false, error: 'No se pudieron consultar las reposiciones. Intentá nuevamente.' });
  }
};
