# Dashboard de carga documental ACC · LI-114 Otuzco–Usquil

Página web estática que muestra **qué información cargó cada equipo en ACC Docs** (`03_ETAPA 3`) y **qué espera la revisión de la Supervisión**. Lo pidió ANIN (Heroly Almeyda, 2026-11-25): «un estatus de que los KP con proveedores suban su información para que los KP de la Supervisión puedan ir revisando».

Tiene 5 páginas:

1. **Resumen**: ítems en ACC, cargas de los últimos 7 días, proveedores sin carga, archivos en revisión y rechazados; carga semanal por tipo de equipo; avance entre cortes.
2. **Equipos, proveedores y KP**: una fila por carpeta de equipo en `01_WIP`, con su KP de Sinohydro y de la Supervisión, última carga, estado (Sin carga · Solo carga Sinohydro · Sin movimiento · Activo) y quién cargó. Debajo, la carga de Sinohydro diseño por capítulo.
3. **Por revisar**: estado del flujo de revisión de ACC en las entregas formales (`02_COM` y `03_PUB`), por tramo y entrega y por capítulo, con el KP de la Supervisión que revisa.
4. **Detalle**: lista de archivos con búsqueda, filtros y descarga en CSV.
5. **Calidad de datos**: atributos ANIN llenos, variantes de Originador y empresa de cada usuario que carga.

Por defecto se excluye la carpeta propia de la Supervisión (`02_COM/04_SUPERVISIÓN`); hay una casilla para incluirla.

Sitio: https://aconcham.github.io/li114-dashboard-carga/

> ⚠️ **El sitio es público** (decisión de Ayrton, 2026-11-25, «por el momento»). Cualquiera con el enlace ve nombres de personas, de archivos y de proveedores. No publica correos ni teléfonos. Los datos vienen de una exportación de trabajo de ACC, no de un documento contractual.

## Actualizar con un nuevo corte

1. En ACC Docs, sobre la carpeta `03_ETAPA 3`: **Informes → Informe de registro de archivos → Excel**, incluyendo subcarpetas y atributos personalizados.
2. (Opcional, si cambiaron los usuarios) **Miembros → Exportar → Resumen de miembros del proyecto**.
3. Guardar los archivos **sin cambiarles el nombre** en `G:\My Drive\LI-114_OTUZCO_USQUIL\insumos\07_Docs_ACC\` (o `G:\Mi unidad\…` en Windows en español).
4. Ejecutar:

```bash
python build_data.py
git add docs/data
git commit -m "Corte ACC AAAA-MM-DD"
git push
```

`build_data.py` toma el informe más reciente y agrega una fila a `docs/data/historial.json`. GitHub Pages publica el cambio en uno o dos minutos.

Opciones: `--archivo ruta.xlsx` y `--carpeta ruta`.

## Ver en local

```bash
python -m http.server 8115 --directory docs
```

Luego abrir http://localhost:8115.

## Reglas

- **Ítem**: un archivo. Una geodatabase (`.gdb`) cuenta como uno, y también una carpeta con más de 20 imágenes (fotogramas de video). El informe de ACC trae solo la **última versión** de cada archivo, así que la fecha es la de esa versión.
- **Equipo**: sale de la carpeta. En `01_WIP`, cada carpeta de nivel 2 es un equipo (`00_SINOHYDRO_DISENO`, `01_GEOCONSULT`, `02_PROYECTA_GYC`, `0N_<SIGLA>_<ESTUDIO>`). En `02_COM` y `03_PUB` es «Entrega formal», salvo `04_SUPERVISIÓN`. `00_DATOS PREVIOS` es «Gestión».
- **Capítulo**: el primer segmento `NN_` de la ruta (mismo número en WIP, COM y PUB). Los proveedores tienen un capítulo fijo (tabla `EQUIPOS_WIP` en `build_data.py`).
- **KP por capítulo**: de la Matriz de Comunicaciones de Sinohydro (hoja *01 M.COM*). El emparejamiento por especialidad es **inferido** y falta confirmarlo con Sayoko.
- **Empresa de quien carga**: la del resumen de miembros de ACC. Los usuarios de «SC - OTUZCO» se asignan con `EMPRESA_USUARIO` (del Listado de empresas R00, solo confianza alta).
- **Estado del equipo**: *Sin carga* (0 ítems), *Solo carga Sinohydro* (ningún archivo subido por el propio equipo), *Sin movimiento* (más de 14 días sin carga; umbral provisional), *Activo*.

## Estructura

| Ruta | Contenido |
|---|---|
| `build_data.py` | Convierte el informe de ACC en `docs/data/*.json`; ahí están las tablas de capítulos, equipos y usuarios |
| `docs/index.html`, `docs/app.js`, `docs/styles.css` | La página. Chart.js 4.4.1 desde cdnjs; no requiere compilación. Estilos y logos copiados del dashboard de incidencias |
| `docs/data/carga.json` | Una fila por archivo y los metadatos del corte |
| `docs/data/historial.json` | Un resumen por corte |
| `herramientas/` | **No se publica** (está en `.gitignore`): los scripts tienen correos de la Matriz de Comunicaciones. Solo existe en la PC secundaria |
| `herramientas/listado_empresas.py` | Genera `Listado_Empresas_ACC_R00.xlsx` (empresas a pedir a OGP ANIN). Uso: `python herramientas/listado_empresas.py <miembros.xlsx> <salida.xlsx> <registro.xlsx>` |
| `herramientas/tabla_kp.py` | Genera `Tabla_KP_Especialidad_R00.xlsx` (especialidad → KP Sinohydro → proveedor → KP Supervisión). Uso: `python herramientas/tabla_kp.py <miembros.xlsx> <registro.xlsx> <salida.xlsx>` |

Coordinación BIM-GIS · Sinohydro.
