# Control de Mora Escolar

Plataforma web para gestionar la mora escolar conectada a Google Sheets, publicada en GitHub Pages y alimentada con los Excel exportados desde **Aulica**.

```
Aulica (Excel) → Google Sheets (base de datos) → Apps Script (backend) → GitHub Pages (frontend)
```

- **GitHub Pages** = frontend operativo (HTML/CSS/JS).
- **Google Sheets** = base de datos.
- **Google Apps Script** = backend (API JSON).
- **Aulica** = fuente original de los datos de mora.

---

## 1. Estructura del proyecto

```
control-mora/
├── index.html
├── styles.css
├── app.js
├── config.js
├── README.md
└── apps-script/
    └── Code.gs
```

---

## 2. Estructura del Google Sheets

**UNA sola planilla** con 2 hojas por colegio (igual que el Excel de Aulica) más una hoja `Novedades`.

### Hojas por colegio (pegás el export de Aulica TAL CUAL)
Para cada colegio, dos hojas cuyo nombre empieza con `Mora ` y `Datos `:
- `Mora Col. Ssmo. Rosario Montero`  +  `Datos Ssmo. Rosario Monteros`
- `Mora Col Sta. Catalina`  +  `Datos Sta. Catalina`

El sistema **detecta los colegios solo** emparejando cada hoja `Mora ...` con su `Datos ...`. Pegás el Excel de Aulica sin modificar: los encabezados van en la **fila 4** (el sistema saltea los 3 títulos de arriba) y los datos desde la fila 5.

**Columna `Fecha` = fecha de corte (foto).** Vos controlás esa fecha al pegar cada export. Mantené 2 cortes por mes (inicio y fin). El selector de arriba te deja elegir qué foto ver.

**La deuda real se calcula con la columna `Saldo`, contando solo `Saldo > 0`.** Las filas ya cobradas (Saldo 0 o negativo) no suman. Esto evita inflar los números.

**Contacto:** Aulica pone teléfono y email en los **familiares**, no en el alumno. El sistema toma el familiar que coincide con el Responsable de la deuda (o el primero con teléfono) y arma el WhatsApp con formato argentino (54 9 ...).

### Hoja `Novedades <Colegio>` (una por colegio, la creás vos)
Cada colegio tiene su **propia** hoja de novedades, con el mismo criterio de nombre que Mora y Datos. Ejemplos:
- `Novedades Rosario Monteros`
- `Novedades Sta. Catalina`

Encabezados en la **fila 1**:
`ID novedad · Fecha · Hora · ID alumno · ID familia · Familia · Alumno · Mes relacionado · Tipo de contacto · Medio de contacto · Detalle de la gestion · Compromiso de pago · Fecha prometida de pago · Importe comprometido · Responsable de gestion · Estado de seguimiento · Proxima accion · Fecha proxima accion · Origen de la novedad`

> El sistema escribe las novedades en la hoja del **colegio activo**. Al cambiar de colegio, ves solo sus novedades.
> **Atención:** los nombres de hoja no pueden superar **31 caracteres** (límite de Google Sheets). Si el nombre del colegio es largo, abreviá (ej. `Novedades Rosario Monteros`, no `Novedades Ssmo. Rosario Monteros`).

---

## 3. Publicar el Apps Script como Web App

1. Abrí tu Google Sheets → **Extensiones → Apps Script**.
2. Borrá el contenido y pegá el código de `apps-script/Code.gs`.
3. En `CONFIG` cambiá `ACCESS_TOKEN` por un valor secreto propio.
4. **Implementar → Nueva implementación → Tipo: Aplicación web**.
   - Descripción: `Control de mora`.
   - Ejecutar como: **Yo (tu cuenta)**.
   - Quién tiene acceso: **Cualquier persona**.
5. Autorizá los permisos cuando lo pida.
6. Copiá la **URL del Web App** (termina en `/exec`).

> Cada vez que edites el código, creá **Nueva implementación** o **Administrar implementaciones → editar → Nueva versión**, o los cambios no se verán.

---

## 4. Configurar el frontend

Es **una sola planilla, un solo Apps Script, un solo token**. Los colegios se detectan solos.

En `config.js`:
- `APPS_SCRIPT_URL`: pegá la URL `/exec` del Web App.
- `ACCESS_TOKEN`: el mismo que pusiste en `Code.gs`.
- `TITULO`, `MONEDA`, `DIAS_SIN_GESTION`: ajustá a gusto.

El selector de **colegio** (arriba) se llena automáticamente con los pares de hojas `Mora ...`/`Datos ...`. El selector de **fecha de corte** se llena con los valores de la columna `Fecha`.

---

## 5. Activar GitHub Pages

1. Creá un repositorio (ver sección seguridad: **considerá privado**).
2. Subí los archivos (sin la carpeta `apps-script`, que va solo en Apps Script).
3. **Settings → Pages → Source: Deploy from a branch → Branch: `main` / root**.
4. En 1-2 minutos tu sitio estará en `https://TU_USUARIO.github.io/control-mora/`.

> GitHub Pages no admite repos privados con Pages en cuentas Free para sitios privados; ver alternativas en seguridad.

---

## 6. Uso diario

1. Exportás de Aulica el archivo de deudas (con sus 2 hojas por colegio).
2. En cada hoja `Mora ...` ponés la **Fecha** del corte y pegás el detalle (mantené 2 cortes por mes).
3. Pegás también la hoja `Datos ...` actualizada.
4. Abrís el sitio, elegís **colegio** y **fecha de corte**.
5. Revisás panel/tabla/reportes (la deuda ya sale filtrada por Saldo > 0).
6. Cargás novedades, generás WhatsApp/Email.
7. Tocás **Actualizar** y todo se recalcula.

---

## 7. Seguridad y privacidad (IMPORTANTE)

Los datos escolares (nombres, DNI, teléfonos, deudas) son **datos personales sensibles**. Tené en cuenta:

- **GitHub Pages es público por defecto.** No subas datos personales al repositorio. El código solo contiene lógica, nunca datos.
- Todos los datos viven **únicamente en Google Sheets**.
- La URL del Apps Script y el token van en `config.js`. **Cualquiera que lea el repo público puede ver ese token.** Por eso:
  - Usá un **repositorio privado** siempre que sea posible.
  - El token es una barrera mínima, no seguridad fuerte.
- **Limitación real:** un frontend estático no puede ocultar secretos. Para datos sensibles, lo más seguro es:
  - Repo privado + GitHub Pages restringido (planes pagos), **o**
  - Servir el sitio detrás de autenticación (Netlify/Cloudflare Access con login), **o**
  - En Apps Script, poner "Quién tiene acceso: solo yo / mi organización" y ejecutar el sitio logueado con Google Workspace.
- Cambiá el token periódicamente y no lo compartas.
- No publiques capturas con datos reales.

---

## 8. Escalar a varios colegios (YA INCLUIDO)

El sistema ya es **multi-colegio**: un solo sitio web con un selector de colegio arriba. Cada colegio usa su propia planilla, su propio Apps Script y su propio token (ver sección 4).

- Para sumar colegios, agregás bloques en `COLEGIOS` dentro de `config.js`.
- Mantené **una planilla por colegio** para no mezclar datos sensibles.
- Para muchísimos usuarios cargando datos al mismo tiempo en un mismo colegio, o planillas de decenas de miles de filas, recién ahí convendría migrar el backend a una base real (Firebase/Supabase) conservando el mismo frontend.

---

## 9. Solución de problemas

- **"Configura los colegios en config.js"**: falta completar al menos un colegio con su URL real en `COLEGIOS`.
- **"Token invalido"**: el `token` del colegio en `config.js` no coincide con el `ACCESS_TOKEN` de su `Code.gs`.
- **No aparecen períodos**: revisá que la hoja se llame `Mora` y que la columna `Fecha` tenga valores válidos.
- **No guarda novedades**: revisá que exista la hoja `Novedades` con encabezados, y que la implementación del Web App esté actualizada.
- **Cambié el Code.gs y no pasa nada**: creá una nueva versión de la implementación.
