/**
 * CONFIGURACION DEL FRONTEND
 * --------------------------------------------------
 * UNA sola planilla con 2 hojas por colegio (Mora + Datos) + hoja Novedades.
 * Los colegios se detectan SOLOS desde la planilla (no se listan aqui).
 * Este archivo NO contiene datos personales.
 */
const CONFIG = {
  // URL del Web App de Apps Script (termina en /exec)
  APPS_SCRIPT_URL: 'https://script.google.com/a/macros/colsantacatalina.edu.ar/s/AKfycbwGlnd8ZtPUbd8bcSJp-MBcGOZOqncy90CLN7zRuzCtr7GgMIRPLnoKA_-Z_PGHFtrntw/exec',

  // Debe coincidir EXACTO con ACCESS_TOKEN en Code.gs
  ACCESS_TOKEN: 'mora2026',

  // Titulo si todavia no cargo ningun colegio
  TITULO: 'Control de Mora',
  MONEDA: '$',

  // Dias sin gestion para considerar "sin gestion reciente"
  DIAS_SIN_GESTION: 15,

  // Responsable por defecto al cargar novedades
  RESPONSABLE_DEFECTO: 'Administracion',

  WHATSAPP_TEMPLATES: {
    'A. Recordatorio cordial': 'Hola {responsable}, le escribimos desde {colegio}. Le recordamos cordialmente que figura un saldo pendiente de {moneda}{importe} correspondiente a {conceptos} ({mes}) del alumno/a {alumno} ({curso}). Ante cualquier consulta quedamos a disposicion. Muchas gracias.',
    'B. Cuota vencida': 'Estimado/a {responsable}: le informamos que la cuota de {mes} del alumno/a {alumno} ({curso}) se encuentra vencida. Saldo adeudado: {moneda}{importe} ({conceptos}). Le solicitamos regularizar a la brevedad. Saludos, {colegio}.',
    'C. Solicitud de regularizacion': 'Hola {responsable}, desde {colegio} solicitamos regularizar el saldo de {moneda}{importe} del alumno/a {alumno} ({curso}), correspondiente a {conceptos} ({mes}). Si ya realizo el pago, por favor envienos el comprobante. Gracias.',
    'D. Seguimiento de compromiso': 'Hola {responsable}, hacemos seguimiento del compromiso de pago acordado para el alumno/a {alumno} ({curso}). Saldo: {moneda}{importe} ({mes}). Quedamos atentos. Gracias, {colegio}.',
    'E. Institucional personalizado': 'Estimada familia {responsable}: nos comunicamos desde {colegio} respecto del alumno/a {alumno} ({curso}). '
  },

  EMAIL_TEMPLATES: {
    'A. Recordatorio de deuda': {
      subject: 'Recordatorio de saldo pendiente - {alumno}',
      body: 'Estimado/a {responsable}:\n\nLe recordamos que figura un saldo pendiente de {moneda}{importe} correspondiente a {conceptos} ({mes}) del alumno/a {alumno} ({curso}).\n\nAnte cualquier consulta quedamos a disposicion.\n\nSaludos cordiales,\n{colegio}'
    },
    'B. Estado de cuenta': {
      subject: 'Estado de cuenta - {alumno}',
      body: 'Estimado/a {responsable}:\n\nDetalle del estado de cuenta del alumno/a {alumno} ({curso}):\n\nConceptos: {conceptos}\nPeriodo: {mes}\nTotal adeudado: {moneda}{importe}\n\nSaludos,\n{colegio}'
    },
    'C. Seguimiento de compromiso': {
      subject: 'Seguimiento de compromiso de pago - {alumno}',
      body: 'Estimado/a {responsable}:\n\nHacemos seguimiento del compromiso de pago acordado para el alumno/a {alumno} ({curso}). Saldo: {moneda}{importe} ({mes}).\n\nQuedamos atentos a su respuesta.\n\nSaludos,\n{colegio}'
    },
    'D. Comunicacion formal': {
      subject: 'Comunicacion de regularizacion - {alumno}',
      body: 'Estimado/a {responsable}:\n\nPor medio de la presente comunicamos formalmente la necesidad de regularizar el saldo de {moneda}{importe} ({conceptos}, {mes}) del alumno/a {alumno} ({curso}).\n\nSaludos cordiales,\n{colegio}'
    }
  }
};
