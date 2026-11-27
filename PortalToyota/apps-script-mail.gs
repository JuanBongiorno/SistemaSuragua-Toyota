/**
 * Envío de mails del Portal Toyota (alternativa a FormSubmit, todo dentro de Google).
 *
 * CÓMO USARLO
 * 1. Iniciar sesión en Google con la cuenta de correo de la empresa que enviará
 *    los mensajes. Entrar a https://script.google.com y crear un proyecto con este código.
 * 2. Implementar  →  Nueva implementación  →  tipo "Aplicación web".
 *      Ejecutar como: Yo
 *      Quién tiene acceso: Cualquier usuario
 * 3. Copiar la URL que termina en /exec.
 * 4. Probar la nueva URL antes de reemplazar CFG.mailWebApp en el portal.
 *
 * A partir de ahí los reportes de falla y los pedidos de racks se envían
 * desde la cuenta de Google que implementó el script, sin activaciones externas.
 */

var DESTINO_POR_DEFECTO = 'logistica@suragua.com.ar';

function escaparHtml(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, function (caracter) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caracter];
  });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var datos = req.data || {};
    var nombreRemitente = String(req.senderName || 'Portal Toyota').trim().slice(0, 80);

    var filas = Object.keys(datos).map(function (k) {
            return '<tr><td style="padding:6px 12px;font-weight:bold;background:#f2f6fa">' + escaparHtml(k) +
              '</td><td style="padding:6px 12px">' + escaparHtml(datos[k]).replace(/\n/g, '<br>') + '</td></tr>';
    }).join('');

    MailApp.sendEmail({
      to: DESTINO_POR_DEFECTO,
      subject: req.subject || 'Portal Toyota',
      name: nombreRemitente,
      htmlBody: '<div style="font-family:Segoe UI,Arial,sans-serif">' +
                '<h2 style="color:#003366">' + escaparHtml(req.subject || 'Portal Toyota') + '</h2>' +
                '<table style="border-collapse:collapse;border:1px solid #dde5ee">' + filas + '</table>' +
                '<p style="color:#8a97a6;font-size:12px">Enviado automáticamente desde el Portal Toyota.</p></div>'
    });

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
