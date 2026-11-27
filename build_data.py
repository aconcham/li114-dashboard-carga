"""Dashboard de carga documental ACC · LI-114 Otuzco–Usquil.

Convierte el *Informe de registro de archivos* de ACC Docs (y, si está, el *Resumen de miembros
del proyecto*) en docs/data/carga.json y agrega una fila a docs/data/historial.json.

Uso:
    python build_data.py                      # toma el informe más reciente de insumos/07_Docs_ACC
    python build_data.py --archivo ruta.xlsx  # usa un informe concreto
    python build_data.py --carpeta ruta       # busca en otra carpeta
"""
import argparse, glob, json, os, re, sys, unicodedata
from collections import Counter, defaultdict
from datetime import datetime, date

import openpyxl

AQUI = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(AQUI, "docs", "data")
CARPETAS = [r"G:\My Drive\LI-114_OTUZCO_USQUIL\insumos\07_Docs_ACC",
            r"G:\Mi unidad\LI-114_OTUZCO_USQUIL\insumos\07_Docs_ACC"]

# ---------------------------------------------------------------- configuración
# Capítulos (mismo número en WIP, COM y PUB). KP según la Matriz de Comunicaciones de Sinohydro
# (hoja 01 M.COM, 2026-11-25). El emparejamiento por especialidad es inferido: confirmar con Sayoko.
CAPITULOS = {
    "01": ("Requerimientos generales", [], []),
    "02": ("Inventario vial", [], []),
    "03": ("Topografía y diseño vial", ["KP11 Sandro Zevallos"], ["KP9 Daniel Montoya"]),
    "04": ("Suelos, canteras y pavimentos", ["KP6 Saúl Saldaña"], ["KP4 Eduardo Robles"]),
    "05": ("Señalización y seguridad vial", ["KP7 Victor Ormeño"], ["KP5 Carmela Arenas"]),
    "06": ("Obras de arte y drenaje", ["KP5 Javier Cerón", "KP9 Nelson Burgos"], ["KP4 Eduardo Robles", "KP3 Omar Cauti"]),
    "07": ("Geología y geotecnia", ["KP10 Richard Guzmán"], ["KP8 Giovanna Bejarano"]),
    "08": ("Hidrología e hidráulica", ["KP8 René Huachos", "KP9 Nelson Burgos"], ["KP6 George Izarra", "KP7 Hugo Sovero"]),
    "09": ("Ambiental", ["KP15 Jhonatan Moquillaza"], ["KP13 Jehimy Aguilar"]),
    "10": ("Fotogrametría", [], []),
    "11": ("Áreas auxiliares", [], []),
    "12": ("Salud y seguridad en el trabajo", ["KP18 Aparicio Trujillo"], ["NKP25 Elva Bustamante"]),
    "13": ("Arqueología", [], ["NKP24 Wilser Rios"]),
    "14": ("BIM", ["KP12 Sayoko Roman"], ["KP10 Jack Chanduvi"]),
    "15": ("Partes interesadas y comunicaciones", ["KP19 Mao Bonifacio"], ["NKP21 Elsa Arbulú"]),
    "16": ("Costos", ["KP14 John Farfán"], ["KP12 Anyela Vilca"]),
    "17": ("Planeamiento", ["KP13 Oscar Cercado"], ["KP11 Amador López"]),
    "18": ("Liberación de áreas e interferencias", ["KP20 Jhossepp Palomino"], ["NKP26 Keyla Polo"]),
    "20": ("Gestión de riesgos", [], []),
    "21": ("Calidad", ["KP17 Alvaro Ahumada"], []),
    "22": ("Arquitectura y paisajismo", ["KP16 Getty Yáñez"], ["KP14 Juan Maguiña"]),
    "23": ("Tráfico", [], []),
    "24": ("Correspondencia", [], []),
}
# Equipos que cargan en 01_WIP: prefijo de carpeta -> (equipo, tipo, capítulo por defecto)
EQUIPOS_WIP = {
    "00_SINOHYDRO_DISENO": ("Sinohydro diseño", "Sinohydro", None),
    "01_GEOCONSULT": ("GEOCONSULT", "Modelador", None),
    "02_PROYECTA_GYC": ("PROYECTA GYC", "Modelador", "14"),
    "03_WTC": ("WTC", "Proveedor", "03"),
    "04_ILI": ("ILI", "Proveedor", "23"),
    "05_QPS": ("QPS", "Proveedor", "04"),
    "06_CPE": ("CPE", "Proveedor", "18"),
    "08_HGI": ("HGI", "Proveedor", "09"),
    "09_ICS": ("ICS", "Proveedor", "13"),
    "10_VOC": ("VOC", "Proveedor", "05"),
    "11_ECR": ("ECR", "Proveedor", "02"),
}
# Carpetas de proveedor que existen en ACC aunque estén vacías (no salen en el informe)
CARPETA_EQUIPO = {
    "Sinohydro diseño": "00_SINOHYDRO_DISENO", "GEOCONSULT": "01_GEOCONSULT", "PROYECTA GYC": "02_PROYECTA_GYC",
    "WTC": "03_WTC_TOPOGRAFIA_Y_GEODESIA", "ILI": "04_ILI_TRAFICO", "QPS": "05_QPS_MECANICA_DE_SUELOS",
    "CPE": "06_CPE_GESTION_PREDIAL", "HGI": "08_HGI_IMPACTO_AMBIENTAL", "ICS": "09_ICS_ARQUEOLOGIA",
    "VOC": "10_VOC_SENALIZACION_SEG_VIAL", "ECR": "11_ECR_INVENTARIO_VIAL",
}
# Razón social: descripción de cada carpeta en ACC (01_WIP, captura de Ayrton 2026-11-25)
RAZON_SOCIAL = {
    "GEOCONSULT": "Desarrollo de ingeniería y expediente técnico del Tramo 3",
    "PROYECTA GYC": "Proyecta GYC EIRL (servicio de modelado BIM / GIS)",
    "WTC": "Weninger Topografía y Construcción EIRL",
    "ILI": "Innovación Logística e Ingeniería EIRL",
    "QPS": "Quality Pavements SAC",
    "CPE": "Consultores Prediales EIRL",
    "HGI": "Hupi Group Ingeniería Consultoría & Construcción SAC",
    "ICS": "Imanay Consultoría y Servicios Generales EIRL",
    "VOC": "Victor Ormeño (persona natural; también es KP7 de Sinohydro)",
    "ECR": "Eddy Chura (persona natural)",
}
# Empresa de usuarios que en ACC figuran como "SC - OTUZCO" (Listado_Empresas_ACC_R00, confianza alta)
EMPRESA_USUARIO = {
    "Sergio Bobadilla": "PROYECTA GYC", "coordinador bimdos": "PROYECTA GYC", "Percy Silva": "PROYECTA GYC",
    "Ricardo Muñoz Urteaga": "PROYECTA GYC", "Jeann Fernandez": "PROYECTA GYC", "Joselyn Cruz Castilla": "PROYECTA GYC",
    "Giovanna Rivera": "Supervisión",  # KP8 Giovanna Bejarano Rivera (Matriz de Comunicaciones); inferido
    "Daniel Cachy": "ECR", "Daniel Inventario Vial": "ECR", "Jenny Aida CGarcía Sinti": "ICS", "Jan Pacheco": "CPE",
}
EMPRESA_ACC = {"ANIN": "ANIN", "S - OTUZCO": "Supervisión", "C - SINOHYDRO CORPORATION LIMITED": "Sinohydro",
               "SC - GEOCONSULT": "GEOCONSULT", "SC - OTUZCO": "SC - OTUZCO (sin diferenciar)"}
IMAGENES = {"jpg", "jpeg", "png", "tif", "tiff", "bmp"}
MIN_SERIE = 20  # una carpeta con más imágenes que esto se cuenta como un solo ítem ("serie de imágenes")

MES = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8,
       "sep": 9, "set": 9, "oct": 10, "nov": 11, "dic": 12}


def fecha_acc(s):
    m = re.match(r"(\d+) de (\w+)\.? de (\d{4})(?:,)? (\d+):(\d+)", s or "")
    if not m:
        return None
    return datetime(int(m[3]), MES[m[2][:3].lower()], int(m[1]), int(m[4]), int(m[5]))


def plano(s):
    return unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()


def buscar(carpeta, patron):
    for c in ([carpeta] if carpeta else CARPETAS):
        archivos = sorted(glob.glob(os.path.join(c, patron)))
        if archivos:
            return archivos[-1]
    return None


# ---------------------------------------------------------------- clasificación por ruta
def capitulo(partes, defecto=None):
    """Primer segmento de la ruta con forma 'NN_…' y NN en la tabla de capítulos."""
    for p in partes:
        m = re.match(r"(\d{2})[_ ]", p)
        if m and m[1] in CAPITULOS and not re.match(r"\d{2}_(TRAMO|ENTREGA)", p, re.I):
            return m[1]
    if any("PLANEAMIENTO" in p.upper() for p in partes):  # 00_ENTREGABLES SEMANALES, INFORMES MENSUALES
        return "17"
    return defecto


def clasificar(ruta):
    p = ruta.split("/")[2:]  # quita "Archivos de proyecto/03_ETAPA 3"
    zona = p[0] if p else "(raíz)"
    r = dict(zona=zona, equipo="", tipo="", tramo="", entrega="", cap=None)
    texto = " ".join(p)
    t = re.search(r"TRAMO[ _]?0?(\d)", texto, re.I) or re.search(r"(?:^|/| )T([123])(?:/|$| )", "/".join(p))
    r["tramo"] = f"T{t[1]}" if t else ("GEN" if "00_GEN" in texto or "00_GENERAL" in texto else "")
    e = re.search(r"ENTREGA[ _]?(\d)", texto, re.I)
    r["entrega"] = f"E{e[1]}" if e else ""
    if zona == "01_WIP" and len(p) > 1:
        for pref, (eq, tipo, cap) in EQUIPOS_WIP.items():
            if p[1].startswith(pref):
                r.update(equipo=eq, tipo=tipo, cap=capitulo(p[2:], cap) or cap)
                break
        else:
            r.update(equipo=p[1], tipo="Otro")
        if r["equipo"] == "GEOCONSULT":
            r["tramo"] = "T3"
    elif zona == "02_COM" and len(p) > 1 and "SUPERVISI" in p[1].upper():
        r.update(equipo="Supervisión", tipo="Supervisión", cap=capitulo(p[2:]))
    elif zona in ("02_COM", "03_PUB"):
        r.update(equipo="Entrega formal", tipo="Entrega formal", cap=capitulo(p[1:]))
    else:
        r.update(equipo="Gestión", tipo="Gestión")
    return r


# ---------------------------------------------------------------- lectura
def leer_corte(wb, archivo):
    for fila in wb["Resumen"].iter_rows(values_only=True):
        if fila and fila[1] == "Creado el":
            m = re.match(r"(\d+) de (\w+)\.? de (\d{4}), (\d+):(\d+)", str(fila[4]))
            if m:
                return datetime(int(m[3]), MES[m[2][:3].lower()], int(m[1]), int(m[4]), int(m[5]))
    m = re.search(r"(\d{12})", os.path.basename(archivo))  # sello UTC del nombre
    return datetime.strptime(m[1], "%Y%m%d%H%M") if m else datetime.now()


def leer_miembros(archivo):
    if not archivo:
        return {}
    filas = list(openpyxl.load_workbook(archivo, read_only=True)["Miembros"].iter_rows(values_only=True))
    return {f[0]: (EMPRESA_ACC.get(f[2], f[2]), f[3] or "", f[6]) for f in filas[1:] if f[0]}


def miembro_de(nombre, miembros):
    """Fila del resumen de miembros para un autor del informe (el informe usa el nombre de perfil, a veces más corto)."""
    base = re.sub(r"\s*\(Eliminado\)$", "", nombre or "")
    if base in miembros:
        return base, miembros[base]
    tok = set(plano(base).split())
    for n, v in miembros.items():
        if tok and tok <= set(plano(n).split()):
            return n, v
    return base, None


def empresa_de(nombre, miembros):
    base, m = miembro_de(nombre, miembros)
    if base in EMPRESA_USUARIO:
        return EMPRESA_USUARIO[base]
    return m[0] if m else "No está en miembros"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--archivo")
    ap.add_argument("--carpeta")
    a = ap.parse_args()
    archivo = a.archivo or buscar(a.carpeta, "Informe de registro de archivos-*.xlsx")
    if not archivo:
        sys.exit("No encontré 'Informe de registro de archivos-*.xlsx'. Usa --archivo o --carpeta.")
    miembros_xlsx = buscar(os.path.dirname(archivo), "Resumen de miembros del proyecto-*.xlsx")
    miembros = leer_miembros(miembros_xlsx)

    wb = openpyxl.load_workbook(archivo, read_only=True)
    corte = leer_corte(wb, archivo)
    filas = list(wb["Archivos"].iter_rows(values_only=True))
    H = filas[0]
    D = [dict(zip(H, f)) for f in filas[1:]]

    # imágenes por carpeta, para colapsar series (fotogramas de video, etc.)
    img_carpeta = Counter(d["Nombre y ruta de carpeta"] for d in D
                          if d["Nombre"].rsplit(".", 1)[-1].lower() in IMAGENES)

    usuarios, rows, items = {}, [], {}
    for d in D:
        ruta, nombre = d["Nombre y ruta de carpeta"], d["Nombre"]
        ext = nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
        c = clasificar(ruta)
        m = re.search(r"^(.*?\.gdb)(?:/|$)", ruta, re.I)
        if m:
            item = m[1]
        elif ext in IMAGENES and img_carpeta[ruta] > MIN_SERIE:
            item = ruta + "/[serie de imágenes]"
        else:
            item = ruta + "/" + nombre
        items.setdefault(item, len(items))
        v = re.match(r"V(\d+)(?:\s*\|\s*(R\d+))?", d["Número de versión"] or "")
        f = fecha_acc(d["Versión añadida en"])
        autor = d["Versión añadida por"] or ""
        if autor not in usuarios:
            usuarios[autor] = empresa_de(autor, miembros)
        codigo = "-".join(str(d[k] or "") for k in ("Código de proyecto", "Originador", "Activo", "Nivel",
                                                     "Tipo de documento", "Disciplina / Especialidad", "Etapa",
                                                     "Número secuencial")) if d["Originador"] else ""
        rows.append([
            c["zona"], c["equipo"], c["tipo"], c["tramo"], c["entrega"], c["cap"] or "",
            "/".join(ruta.split("/")[2:]), nombre, ext,
            int(v[1]) if v else 1, (v[2] if v and v[2] else "") or (d["Revisión"] or ""),
            f.strftime("%Y-%m-%dT%H:%M") if f else "", autor,
            d["Estado de revisión"] or "", d["Tamaño de archivo"] or "",
            codigo, d["Originador"] or "", items[item], d["Descripción"] or "",
        ])

    campos = ["zona", "equipo", "tipo", "tramo", "entrega", "cap", "ruta", "nombre", "ext", "ver", "rev",
              "fecha", "autor", "estRev", "tam", "codigo", "orig", "item", "desc"]
    meta = {
        "corte": corte.strftime("%Y-%m-%dT%H:%M"),
        "fuente": os.path.basename(archivo),
        "miembros": os.path.basename(miembros_xlsx) if miembros_xlsx else None,
        "generado": datetime.now().strftime("%Y-%m-%dT%H:%M"),
        "capitulos": {k: {"nombre": v[0], "kpShy": v[1], "kpSup": v[2]} for k, v in CAPITULOS.items()},
        "equipos": [{"equipo": eq, "tipo": t, "cap": cap, "carpeta": CARPETA_EQUIPO.get(eq, pref), "razon": RAZON_SOCIAL.get(eq, "")}
                    for pref, (eq, t, cap) in EQUIPOS_WIP.items()],
        "usuarios": usuarios,
        "funciones": {u: (miembro_de(u, miembros)[1] or ("", ""))[1] for u in usuarios},
    }
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "carga.json"), "w", encoding="utf-8") as fh:
        json.dump({"meta": meta, "campos": campos, "rows": rows}, fh, ensure_ascii=False, separators=(",", ":"))

    # historial: un resumen por corte (se reemplaza si el corte ya existe)
    hp = os.path.join(DATA, "historial.json")
    hist = json.load(open(hp, encoding="utf-8")) if os.path.exists(hp) else []
    por_eq = defaultdict(set)
    for r in rows:
        por_eq[r[1]].add(r[17])
    fila = {"corte": meta["corte"], "archivos": len(rows), "items": len(items),
            "porEquipo": {k: len(v) for k, v in sorted(por_eq.items())},
            "revision": dict(Counter(r[13] or "Sin flujo" for r in rows))}
    hist = [h for h in hist if h["corte"] != meta["corte"]] + [fila]
    hist.sort(key=lambda h: h["corte"])
    json.dump(hist, open(hp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    sin_cap = Counter(r[1] for r in rows if not r[5] and r[2] not in ("Gestión", "Supervisión"))
    print(f"Corte {meta['corte']} · {len(rows)} archivos · {len(items)} ítems · fuente {meta['fuente']}")
    print("Por equipo:", dict(Counter(r[1] for r in rows)))
    if sin_cap:
        print("Sin capítulo reconocido (revisar):", dict(sin_cap))
    nuevos = [u for u, e in usuarios.items() if e == "No está en miembros"]
    if nuevos:
        print("Usuarios que no están en el resumen de miembros:", nuevos)


if __name__ == "__main__":
    main()
