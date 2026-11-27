# Reporte diario de reparto

El portal consulta la pestaña `Reporte diario` de la planilla de racks mediante Google Sheets. La consulta es de solo lectura y usa `diarioSheetGid` en `index.html`; el historial se conserva en la planilla, no en el portal.

Las columnas son fecha, operador, venta total, pesada del día, ubicación, cantidad, foto remito, foto pesada e ID reporte. Las filas se agrupan por ID reporte y la fila `TOTAL` no se muestra como entrega. Se muestran todos los reportes de la fecha elegida, con solapas de detalle y fotos.

Las fotos se abren desde sus enlaces de Google Drive. Su visualización depende de los permisos de cada archivo. El acceso a la planilla también debe permitir que el navegador la lea; si falla, la pantalla muestra un error en lugar de indicar que no hay reportes.

