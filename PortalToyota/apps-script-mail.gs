/**
 * Envío de mails del Portal Toyota (alternativa a FormSubmit, todo dentro de Google).
 *
 * CÓMO USARLO
 * 1. Entrar a https://script.google.com  →  Nuevo proyecto  →  pegar este código.
 * 2. Implementar  →  Nueva implementación  →  tipo "Aplicación web".
 *      Ejecutar como: Yo
 *      Quién tiene acceso: Cualquier usuario
 * 3. Copiar la URL que termina en /exec.
 * 4. Pegarla en PortalToyota/index.html, en CFG.mailWebApp.
 *
 * A partir de ahí los reportes de falla y los pedidos de racks se envían
 * desde la cuenta de Google que implementó el script, sin activaciones externas.
 */

var DESTINO_POR_DEFECTO = 'logistica@suragua.com.ar';

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var datos = req.data || {};
    var nombreRemitente = String(req.senderName || 'Portal Toyota').trim().slice(0, 80);

    var filas = Object.keys(datos).map(function (k) {
      return '<tr><td style="padding:6px 12px;font-weight:bold;background:#f2f6fa">' + k +
             '</td><td style="padding:6px 12px">' + String(datos[k]).replace(/\n/g, '<br>') + '</td></tr>';
    }).join('');

    MailApp.sendEmail({
      to: req.to || DESTINO_POR_DEFECTO,
      subject: req.subject || 'Portal Toyota',
      name: nombreRemitente,
      htmlBody: '<div style="font-family:Segoe UI,Arial,sans-serif">' +
                '<h2 style="color:#003366">' + (req.subject || 'Portal Toyota') + '</h2>' +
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
