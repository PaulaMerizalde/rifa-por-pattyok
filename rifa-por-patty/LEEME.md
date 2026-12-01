# Rifa solidaria por Patty

Página pública + panel de control + base de datos, todo en Cloudflare Pages (plan gratuito).

- `public/` — la página pública (`index.html`), el panel (`admin.html`) y las fotos.
- `functions/` — el servidor (se ejecuta en Cloudflare).
- `lib/` — código compartido del servidor.

## Instalación (una sola vez)

### 1. Subir a GitHub
1. En github.com toca **New repository**. Nombre: `rifa-por-patty`. Puede ser **Private**. Crea el repositorio.
2. Toca **uploading an existing file** y arrastra las carpetas `public`, `functions`, `lib` y este archivo.
3. Toca **Commit changes**.

### 2. Crear la base de datos en Cloudflare
1. En dash.cloudflare.com ve a **Storage & Databases → D1** y toca **Create**.
2. Nombre: `rifa`. Crear.

### 3. Crear el proyecto conectado a GitHub
1. Ve a **Workers & Pages → Create → Pages → Connect to Git**.
2. Autoriza GitHub y elige el repositorio `rifa-por-patty`.
3. Configuración de compilación:
   - Framework preset: **None**
   - Build command: *(vacío)*
   - Build output directory: **public**
4. Toca **Save and Deploy**.

### 4. Conectar la base de datos y la clave
En el proyecto, ve a **Settings**:
1. **Bindings → Add → D1 database**. Variable name: `DB`. Base de datos: `rifa`. Guardar.
2. **Variables and Secrets → Add**. Tipo: **Secret**. Nombre: `ADMIN_PASSWORD`. Valor: tu clave del panel (mínimo 8 caracteres). Guardar.
3. Ve a **Deployments** y vuelve a desplegar (**Retry deployment**) para que tome los cambios.

### 5. Probar
- Página pública: `https://<tu-proyecto>.pages.dev`
- Panel: `https://<tu-proyecto>.pages.dev/admin` (pide la clave).

Las tablas de la base de datos se crean solas en la primera visita.

## Uso diario
- Los compradores eligen números, pagan y suben su comprobante: sus números quedan **apartados** al instante.
- En el panel, pestaña **Por confirmar**: revisa la foto y tu banco, y toca **Confirmar pago** (quedan **vendidos**) o **Rechazar** (se liberan).
- **Registrar venta**: para compras por teléfono o WhatsApp (puedes pegar el mensaje).
- **Banco**: sube el Excel de movimientos para ver si cada pago tiene un crédito del mismo valor.
- **Ganadores**: escribe los números ganadores y se publican en la página.

## Cambios futuros
Al subir archivos nuevos a GitHub, Cloudflare publica la nueva versión solo, en uno o dos minutos. Los datos no se pierden.
