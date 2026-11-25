/* Dashboard de carga documental ACC · LI-114 — página estática (prototipo).
   Datos: data/carga.json y data/historial.json, generados por build_data.py. */
"use strict";

const DIA = 86400000;
const DIAS_SIN_MOV = 14; // provisional: más días sin carga = "Sin movimiento"
const TIPOS = ["Proveedor", "Modelador", "Sinohydro", "Entrega formal", "Supervisión", "Gestión"];
const COL_TIPO = { Proveedor: "--cat-1", Modelador: "--cat-2", Sinohydro: "--cat-3", "Entrega formal": "--cat-4", "Supervisión": "--cat-5", "Gestión": "--cat-6" };
const ESTREV = ["En revisión", "Revisado", "Rechazado", "Aceptado", "Sin flujo"];
const COL_REV = { "En revisión": "--est-2", Revisado: "--est-5", Rechazado: "--est-4", Aceptado: "--est-3", "Sin flujo": "--gris" };
const DESC_REV = {
  "En revisión": "El archivo está en un flujo de revisión de ACC y espera la respuesta del revisor.",
  Revisado: "El revisor terminó el paso de revisión; falta el paso de aprobación o la respuesta final.",
  Rechazado: "El revisor lo devolvió con observaciones. Sinohydro debe corregirlo y volver a enviarlo.",
  Aceptado: "El revisor lo aprobó en el flujo de revisión de ACC.",
  "Sin flujo": "El archivo nunca entró a un flujo de revisión de ACC.",
};
const FILTROS = ["zona", "tipo", "eq", "tramo", "cap", "sup"];
const DET = ["q", "rev", "autor", "desde"];

let ROWS = [], META = {}, HIST = [], CORTE = null;
const charts = {};
const state = { tab: "resumen", page: 0 };
for (const k of [...FILTROS, ...DET]) state[k] = "";

/* ---------- utilidades ---------- */
const $ = (id) => document.getElementById(id);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const fmt = (n) => (n == null || isNaN(n) ? "–" : Math.round(n).toLocaleString("es-PE"));
const pct = (n) => (n == null || isNaN(n) ? "–" : Math.round(n * 100) + " %");
const fecha = (d) => (d ? d.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–");
const fechaHora = (d) => (d ? fecha(d) + " " + d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false }) : "–");
const lunes = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const plano = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const capNom = (c) => (c && META.capitulos[c] ? `${c} · ${META.capitulos[c].nombre}` : "(sin capítulo)");

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style") e.setAttribute("style", v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const h of hijos.flat()) if (h != null) e.append(h instanceof Node ? h : document.createTextNode(String(h)));
  return e;
}
const llenar = (id, ...hijos) => { const c = $(id); c.replaceChildren(...hijos.flat()); return c; };
const key = (color) => el("span", { class: "key", style: `background:${color}` });
const tabla = (cab, filas, num = []) => el("table", {},
  el("thead", {}, el("tr", {}, cab.map((t, i) => el("th", { class: num.includes(i) ? "num" : null }, t)))),
  el("tbody", {}, filas));
function tile(lab, val, sub, color, info) {
  return el("div", { class: "tile" }, el("div", { class: "lab" }, color ? key(color) : null, el("span", {}, lab),
    info ? el("button", { type: "button", class: "info", "aria-label": `Qué es: ${lab}`, "data-tip": info }, "i") : null),
    el("div", { class: "val" }, val), sub ? el("div", { class: "sub" }, sub) : null);
}

/* ---------- datos ---------- */
function preparar(d) {
  const c = d.campos;
  return d.rows.map((a) => {
    const r = Object.fromEntries(c.map((k, i) => [k, a[i]]));
    r.dF = r.fecha ? new Date(r.fecha) : null;
    r.est = r.estRev || "Sin flujo";
    r.emp = META.usuarios[r.autor] || "–";
    r.texto = plano([r.nombre, r.ruta, r.codigo, r.autor, r.desc].join(" "));
    return r;
  });
}
// La carpeta propia de la Supervisión (02_COM/04_SUPERVISIÓN) no es carga del contratista: se excluye salvo que se pida.
const pasa = (r, sin = "") => (state.sup || r.tipo !== "Supervisión" || state.tipo === "Supervisión" || state.eq === "Supervisión") && FILTROS.every((k) => k === sin || !state[k] ||
  k === "sup" || (k === "zona" ? r.zona : k === "tipo" ? r.tipo : k === "eq" ? r.equipo : k === "tramo" ? r.tramo || "(sin tramo)" : r.cap || "(sin capítulo)") === state[k]);
const filtrados = () => ROWS.filter((r) => pasa(r));

// Ítems: una geodatabase o una serie de imágenes cuenta como un ítem; fecha = la más reciente
function items(rows) {
  const m = new Map();
  for (const r of rows) {
    const it = m.get(r.item);
    if (!it) m.set(r.item, { ...r, n: 1 });
    else { it.n++; if (r.dF && (!it.dF || r.dF > it.dF)) Object.assign(it, { dF: r.dF, autor: r.autor, emp: r.emp }); }
  }
  return [...m.values()];
}

/* ---------- estado en la URL ---------- */
function leerHash() {
  const [tab, qs] = location.hash.slice(1).split("?");
  if (tab) state.tab = tab;
  const p = new URLSearchParams(qs || "");
  for (const k of [...FILTROS, ...DET]) state[k] = p.get(k) || "";
}
function escribirHash() {
  const p = new URLSearchParams();
  for (const k of [...FILTROS, ...DET]) if (state[k]) p.set(k, state[k]);
  const h = "#" + state.tab + (p.toString() ? "?" + p : "");
  if (location.hash !== h) history.replaceState(null, "", h);
}
function irDetalle(extra) {
  Object.assign(state, Object.fromEntries(DET.map((k) => [k, ""])), extra, { tab: "detalle", page: 0 });
  render(); window.scrollTo({ top: 0 });
}

/* ---------- Chart.js ---------- */
function baseOpts(extra = {}) {
  const ink2 = css("--ink-2"), grid = css("--grid"), surf = css("--surface"), ink = css("--ink"), line = css("--line");
  return Object.assign({
    responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { position: "top", align: "start", labels: { color: ink2, boxWidth: 12, boxHeight: 12 } },
      tooltip: { backgroundColor: surf, titleColor: ink2, bodyColor: ink, borderColor: line, borderWidth: 1, padding: 8,
        bodyFont: { weight: "600" }, boxWidth: 10, boxHeight: 10,
        filter: (it) => it.raw > 0 },
    },
    scales: {
      x: { stacked: true, grid: { display: false }, border: { color: line }, ticks: { color: ink2 } },
      y: { stacked: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink2, precision: 0 }, beginAtZero: true },
    },
  }, extra);
}
function grafico(id, config) {
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart($(id), config);
}
const barDs = (label, data, color) => ({ label, data, backgroundColor: color, borderColor: css("--surface"), borderWidth: 2,
  borderRadius: 4, borderSkipped: "start", maxBarThickness: 40 });

/* ---------- 1 Resumen ---------- */
function renderResumen(rows) {
  const its = items(rows);
  const hace7 = new Date(CORTE.getTime() - 7 * DIA);
  const nuevos = its.filter((i) => i.dF && i.dF > hace7);
  const sem = estadoEquipos(ROWS.filter((r) => pasa(r, "eq"))).filter((e) => e.tipo === "Proveedor");
  const sinCarga = sem.filter((e) => !e.items);
  const cRev = (e) => rows.filter((r) => r.est === e).length;
  llenar("tilesResumen",
    tile("Ítems en ACC", fmt(its.length), `${fmt(rows.length)} archivos`, null,
      "Archivos de 03_ETAPA 3 con los filtros aplicados. Por defecto no incluye la carpeta propia de la Supervisión (02_COM/04_SUPERVISIÓN: asistencia, daily reports, entregables mensuales). Una geodatabase (.gdb) o una carpeta con más de 20 imágenes (fotogramas de video) cuenta como un solo ítem."),
    tile("Cargados o actualizados (7 días)", fmt(nuevos.length), `desde el ${fecha(hace7)}`, null,
      "Ítems cuya última versión se subió en los 7 días anteriores al corte."),
    tile("Proveedores sin carga", `${sinCarga.length} de ${sem.length}`, sinCarga.map((e) => e.equipo).join(", ") || "todos cargaron", null,
      "Proveedores con carpeta en 01_WIP que no tienen ningún archivo. No depende del filtro Equipo."),
    tile("Esperando revisión", fmt(cRev("En revisión")), "archivos en un flujo de revisión", css("--est-2"), DESC_REV["En revisión"]),
    tile("Rechazados", fmt(cRev("Rechazado")), "deben corregirse y reenviarse", css("--est-4"), DESC_REV.Rechazado));

  // carga semanal por tipo de equipo
  const conF = its.filter((i) => i.dF);
  if (!conF.length) { grafico("chSemanal", { type: "bar", data: { labels: [], datasets: [] }, options: baseOpts() }); return; }
  const ini = lunes(new Date(Math.min(...conF.map((i) => i.dF))));
  const weeks = [];
  for (let w = new Date(ini); w <= CORTE; w = new Date(w.getTime() + 7 * DIA)) weeks.push(w);
  const idx = (d) => Math.floor((lunes(d) - ini) / (7 * DIA) + 0.01);
  const tipos = TIPOS.filter((t) => conF.some((i) => i.tipo === t));
  const serie = Object.fromEntries(tipos.map((t) => [t, weeks.map(() => 0)]));
  for (const i of conF) if (serie[i.tipo]) serie[i.tipo][idx(i.dF)]++;
  const labels = weeks.map((w) => w.toLocaleDateString("es-PE", { day: "2-digit", month: "short" }));
  grafico("chSemanal", {
    type: "bar",
    data: { labels, datasets: tipos.map((t) => barDs(t, serie[t], css(COL_TIPO[t]))) },
    options: baseOpts({ plugins: Object.assign(baseOpts().plugins, { tooltip: Object.assign(baseOpts().plugins.tooltip, {
      callbacks: { title: (it) => `Semana del ${labels[it[0].dataIndex]}`, label: (it) => ` ${it.dataset.label}: ${fmt(it.raw)} ítems` } }) }) }),
  });
  llenar("tablaSemanal", tabla(["Semana", ...tipos, "Total"],
    weeks.map((w, j) => el("tr", {}, el("td", {}, labels[j]), tipos.map((t) => el("td", { class: "num" }, fmt(serie[t][j]))),
      el("td", { class: "num" }, fmt(tipos.reduce((s, t) => s + serie[t][j], 0))))).reverse(),
    tipos.map((_, i) => i + 1).concat(tipos.length + 1)));
  renderHistorial();
}
function renderHistorial() {
  const eqs = [...new Set(HIST.flatMap((h) => Object.keys(h.porEquipo)))];
  const cab = ["Corte", "Ítems", "Archivos", "En revisión", "Rechazado", "Aceptado", "Δ ítems"];
  const filas = HIST.map((h, i) => {
    const prev = HIST[i - 1], d = prev ? h.items - prev.items : null;
    return el("tr", {}, el("td", {}, fechaHora(new Date(h.corte))), el("td", { class: "num" }, fmt(h.items)), el("td", { class: "num" }, fmt(h.archivos)),
      ["En revisión", "Rechazado", "Aceptado"].map((e) => el("td", { class: "num" }, fmt(h.revision[e] || 0))),
      el("td", { class: "num" }, d == null ? "–" : (d >= 0 ? "+" : "") + fmt(d)));
  }).reverse();
  llenar("historial", tabla(cab, filas, [1, 2, 3, 4, 5, 6]),
    el("p", { class: "nota" }, HIST.length < 2 ? "Por ahora hay un solo corte. La tabla se llena con cada exportación que se procese." : `${eqs.length} equipos con carga en el último corte.`));
}

/* ---------- 2 Equipos ---------- */
function estadoEquipos(rows) {
  const wip = rows.filter((r) => r.zona === "01_WIP");
  return META.equipos.map((e) => {
    const rs = wip.filter((r) => r.equipo === e.equipo), its = items(rs);
    const ult = its.reduce((m, i) => (i.dF && (!m || i.dF > m) ? i.dF : m), null);
    const dias = ult ? Math.floor((CORTE - ult) / DIA) : null;
    const propio = (emp) => emp === e.equipo || (e.equipo === "Sinohydro diseño" && emp === "Sinohydro");
    const por = { propio: 0, shy: 0, otro: 0 };
    for (const r of rs) por[propio(r.emp) ? "propio" : r.emp === "Sinohydro" ? "shy" : "otro"]++;
    const autores = Object.entries(rs.reduce((a, r) => ((a[r.autor] = (a[r.autor] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
    const cap = e.cap && META.capitulos[e.cap];
    return { ...e, archivos: rs.length, items: its.length, ult, dias, por, autores, kpShy: cap ? cap.kpShy : [], kpSup: cap ? cap.kpSup : [] };
  });
}
function semaforo(e) {
  if (!e.items) return el("span", { class: "semaforo mal" }, el("span", { class: "ico", "aria-hidden": "true" }, "✕"), "Sin carga");
  if (e.tipo !== "Sinohydro" && !e.por.propio) return el("span", { class: "semaforo aviso" }, el("span", { class: "ico", "aria-hidden": "true" }, "!"), "Solo carga Sinohydro");
  if (e.dias > DIAS_SIN_MOV) return el("span", { class: "semaforo aviso" }, el("span", { class: "ico", "aria-hidden": "true" }, "!"), `Sin movimiento (${e.dias} d)`);
  return el("span", { class: "semaforo bien" }, el("span", { class: "ico", "aria-hidden": "true" }, "✓"), "Activo");
}
const kps = (l, vacio = "no hay KP") => (l.length ? l.map((k) => el("div", { class: "kp" }, k)) : el("div", { class: "kp falta" }, vacio));
function barraCargo(p) {
  const t = p.propio + p.shy + p.otro;
  if (!t) return el("span", { class: "mini" }, "–");
  const seg = [["propio", "--cat-1", "el propio equipo"], ["shy", "--cat-3", "Sinohydro en su nombre"], ["otro", "--gris", "otra empresa"]].filter(([k]) => p[k]);
  return el("div", { title: seg.map(([k, , n]) => `${n}: ${pct(p[k] / t)}`).join(" · ") },
    el("div", { class: "apilada", role: "img", "aria-label": seg.map(([k, , n]) => `${n} ${pct(p[k] / t)}`).join(", ") },
      seg.map(([k, c]) => el("i", { style: `width:${(100 * p[k]) / t}%;background:var(${c})` }))),
    el("div", { class: "mini" }, seg.map(([k, , n]) => `${pct(p[k] / t)} ${n}`).join(" · ")));
}
function renderEquipos(rows) {
  let eqs = estadoEquipos(rows);
  if (state.tipo) eqs = eqs.filter((e) => e.tipo === state.tipo);
  if (state.eq) eqs = eqs.filter((e) => e.equipo === state.eq);
  const prov = eqs.filter((e) => e.tipo !== "Sinohydro");
  llenar("tilesEquipos",
    tile("Equipos externos con carga", `${prov.filter((e) => e.items).length} de ${prov.length}`, "proveedores y modeladores", null,
      "Equipos externos (proveedores, GEOCONSULT, Proyecta GyC) con al menos un archivo en su carpeta de 01_WIP."),
    tile("Cargan por su cuenta", fmt(prov.filter((e) => e.por.propio > 0).length), "el resto lo sube Sinohydro o nadie", null,
      "Equipos donde al menos un archivo lo subió un usuario de la propia empresa (según el resumen de miembros y el Listado de empresas)."),
    tile("Sin movimiento", fmt(prov.filter((e) => e.items && e.dias > DIAS_SIN_MOV).length), `más de ${DIAS_SIN_MOV} días sin cargar`, null,
      `Umbral provisional de ${DIAS_SIN_MOV} días desde la última carga en la carpeta del equipo.`),
    tile("Sin KP de Sinohydro", fmt(prov.filter((e) => e.tipo === "Proveedor" && !e.kpShy.length).length), "proveedores sin responsable en la matriz", null,
      "Proveedores cuya especialidad no tiene KP de Sinohydro (Matriz de Comunicaciones). Arqueología no tiene KP: el proveedor (Imanay, ICS) trabaja directo."));
  eqs.sort((a, b) => TIPOS.indexOf(a.tipo) - TIPOS.indexOf(b.tipo) || (a.carpeta > b.carpeta ? 1 : -1));
  llenar("tablaEquipos", tabla(["Equipo", "Capítulo", "KP Sinohydro", "KP Supervisión", "Ítems", "Archivos", "Última carga", "Estado", "Quién cargó", "Usuarios"],
    eqs.map((e) => el("tr", { class: e.archivos ? "clic" : null, onclick: e.archivos ? () => irDetalle({ eq: e.equipo, zona: "01_WIP" }) : null },
      el("td", {}, el("b", {}, e.equipo), e.razon ? el("div", { class: "kp" }, e.razon) : null, el("div", { class: "mini" }, `${e.tipo} · 01_WIP/${e.carpeta}`)),
      el("td", {}, e.cap ? capNom(e.cap) : el("span", { class: "mini" }, "varios")),
      el("td", {}, e.cap ? kps(e.kpShy) : el("span", { class: "mini" }, "–")),
      el("td", {}, e.cap ? kps(e.kpSup) : el("span", { class: "mini" }, "–")),
      el("td", { class: "num" }, fmt(e.items)), el("td", { class: "num" }, fmt(e.archivos)),
      el("td", {}, fecha(e.ult), e.dias != null ? el("div", { class: "mini" }, `hace ${e.dias} d`) : null),
      el("td", {}, semaforo(e)), el("td", {}, barraCargo(e.por)),
      el("td", { class: "mini" }, e.autores.slice(0, 3).map(([a, n]) => el("div", {}, `${a} (${fmt(n)})`))))),
    [4, 5]));

  // Sinohydro diseño por capítulo
  const shy = rows.filter((r) => r.equipo === "Sinohydro diseño");
  const caps = Object.keys(META.capitulos).sort().filter((c) => META.capitulos[c].kpShy.length || shy.some((r) => r.cap === c));
  llenar("tablaCapitulos", tabla(["Capítulo", "KP Sinohydro", "Ítems", "Última carga", "Quién cargó"],
    caps.map((c) => {
      const rs = shy.filter((r) => r.cap === c), its = items(rs);
      const ult = its.reduce((m, i) => (i.dF && (!m || i.dF > m) ? i.dF : m), null);
      const aut = Object.entries(rs.reduce((a, r) => ((a[r.autor] = (a[r.autor] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
      return el("tr", { class: rs.length ? "clic" : null, onclick: rs.length ? () => irDetalle({ eq: "Sinohydro diseño", cap: c }) : null },
        el("td", {}, capNom(c)), el("td", {}, kps(META.capitulos[c].kpShy, "–")), el("td", { class: "num" }, its.length ? fmt(its.length) : el("span", { class: "semaforo mal" }, "0")),
        el("td", {}, fecha(ult)), el("td", { class: "mini" }, aut.map(([a, n]) => `${a} (${n})`).join(", ") || "–"));
    }), [2]));
}

/* ---------- 3 Por revisar ---------- */
function renderRevision(rows) {
  const ent = rows.filter((r) => r.tipo === "Entrega formal");
  const cnt = (rs) => Object.fromEntries(ESTREV.map((e) => [e, rs.filter((r) => r.est === e).length]));
  const c = cnt(ent);
  llenar("tilesRevision", ESTREV.map((e) => tile(e, fmt(c[e]), null, css(COL_REV[e]), DESC_REV[e])));
  const grupos = [...new Set(ent.map((r) => (r.tramo || "–") + (r.entrega ? " · " + r.entrega : "")))].sort();
  const gc = grupos.map((g) => cnt(ent.filter((r) => (r.tramo || "–") + (r.entrega ? " · " + r.entrega : "") === g)));
  grafico("chEntregas", {
    type: "bar",
    data: { labels: grupos.map((g) => (g === "GEN" ? "General" : g.replace(/^T(\d)/, "Tramo $1").replace("· E", "· Entrega "))),
      datasets: ESTREV.map((e) => barDs(e, gc.map((x) => x[e]), css(COL_REV[e]))) },
    options: baseOpts({ indexAxis: "y", interaction: { mode: "index", intersect: false },
      scales: { x: { stacked: true, grid: { color: css("--grid") }, ticks: { color: css("--ink-2"), precision: 0 } }, y: { stacked: true, grid: { display: false }, ticks: { color: css("--ink-2") } } } }),
  });
  const caps = [...new Set(ent.map((r) => r.cap || ""))].sort();
  const filas = caps.map((cp) => ({ cp, x: cnt(ent.filter((r) => (r.cap || "") === cp)) })).sort((a, b) => b.x["En revisión"] - a.x["En revisión"] || (a.cp > b.cp ? 1 : -1));
  llenar("tablaRevision", tabla(["Capítulo", "KP Supervisión (revisa)", ...ESTREV, "Total"],
    filas.map(({ cp, x }) => el("tr", { class: "clic", onclick: () => irDetalle({ cap: cp || "(sin capítulo)", tipo: "Entrega formal", rev: x["En revisión"] ? "En revisión" : "" }) },
      el("td", {}, capNom(cp)), el("td", {}, cp && META.capitulos[cp] ? kps(META.capitulos[cp].kpSup, "sin KP de Supervisión") : "–"),
      ESTREV.map((e) => el("td", { class: "num" }, x[e] ? el("b", {}, fmt(x[e])) : el("span", { class: "mini" }, "0"))),
      el("td", { class: "num" }, fmt(ESTREV.reduce((s, e) => s + x[e], 0))))),
    [2, 3, 4, 5, 6, 7]));
}

/* ---------- 4 Detalle ---------- */
const PAG = 100;
function detalleFiltrado(rows) {
  const q = plano(state.q).split(/\s+/).filter(Boolean);
  const desde = state.desde ? new Date(state.desde + "T00:00") : null;
  return rows.filter((r) => (!q.length || q.every((t) => r.texto.includes(t))) && (!state.rev || r.est === state.rev) &&
    (!state.autor || r.autor === state.autor) && (!desde || (r.dF && r.dF >= desde)))
    .sort((a, b) => (b.dF || 0) - (a.dF || 0));
}
function renderDetalle(rows) {
  $("buscar").value = state.q; $("fRev").value = state.rev; $("fAutor").value = state.autor; $("fDesde").value = state.desde;
  const lista = detalleFiltrado(rows);
  const chips = [...FILTROS, "rev", "autor", "desde"].filter((k) => state[k]).map((k) => el("span", { class: "chip" }, `${k === "eq" ? "equipo" : k}: ${k === "cap" ? capNom(state.cap === "(sin capítulo)" ? "" : state.cap) : state[k]}`,
    el("button", { type: "button", "aria-label": "Quitar filtro", onclick: () => { state[k] = ""; state.page = 0; render(); } }, "×")));
  llenar("chips", el("span", { class: "mini", style: "align-self:center" }, `${fmt(lista.length)} archivos`), chips);
  const pag = Math.min(state.page, Math.max(0, Math.ceil(lista.length / PAG) - 1));
  llenar("tablaDetalle", tabla(["Archivo", "Equipo", "Tramo / entrega", "Capítulo", "Versión", "Última versión", "Cargado por", "Revisión"],
    lista.slice(pag * PAG, (pag + 1) * PAG).map((r) => el("tr", {},
      el("td", {}, el("div", {}, r.nombre), el("div", { class: "ruta" }, r.ruta)),
      el("td", {}, r.equipo, el("div", { class: "mini" }, r.zona)), el("td", {}, [r.tramo, r.entrega].filter(Boolean).join(" · ") || "–"),
      el("td", { class: "mini" }, capNom(r.cap)), el("td", {}, `V${r.ver}` + (r.rev ? ` · ${r.rev}` : "")),
      el("td", {}, fechaHora(r.dF)), el("td", {}, r.autor, el("div", { class: "mini" }, r.emp)),
      el("td", {}, el("span", { class: "sit" }, key(css(COL_REV[r.est])), r.est))))));
  const tot = Math.ceil(lista.length / PAG);
  llenar("paginador", tot > 1 ? [
    el("button", { class: "boton", type: "button", disabled: pag === 0 ? "" : null, onclick: () => { state.page = pag - 1; render(); } }, "‹ Anterior"),
    `Página ${pag + 1} de ${tot}`,
    el("button", { class: "boton", type: "button", disabled: pag >= tot - 1 ? "" : null, onclick: () => { state.page = pag + 1; render(); } }, "Siguiente ›")] : []);
}
function descargarCsv() {
  const lista = detalleFiltrado(filtrados());
  const cab = ["zona", "equipo", "tipo", "tramo", "entrega", "capitulo", "ruta", "nombre", "version", "revision", "ultima_version", "cargado_por", "empresa", "estado_revision", "codigo_anin"];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const txt = [cab.join(";"), ...lista.map((r) => [r.zona, r.equipo, r.tipo, r.tramo, r.entrega, capNom(r.cap), r.ruta, r.nombre, r.ver, r.rev, r.fecha, r.autor, r.emp, r.est, r.codigo].map(q).join(";"))].join("\r\n");
  const a = el("a", { href: URL.createObjectURL(new Blob(["﻿" + txt], { type: "text/csv;charset=utf-8" })), download: `carga_acc_${META.corte.slice(0, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
}

/* ---------- 5 Calidad ---------- */
function renderCalidad(rows) {
  const ent = rows.filter((r) => r.tipo === "Entrega formal");
  const conCod = ent.filter((r) => r.orig).length;
  const origs = Object.entries(rows.reduce((a, r) => (r.orig && (a[r.orig] = (a[r.orig] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
  const sinDif = [...new Set(rows.filter((r) => r.emp.startsWith("SC - OTUZCO") || r.emp === "No está en miembros").map((r) => r.autor))];
  llenar("tilesCalidad",
    tile("Entregas formales con código ANIN", pct(ent.length ? conCod / ent.length : null), `${fmt(conCod)} de ${fmt(ent.length)} archivos`, null,
      "Archivos de 02_COM y 03_PUB (sin la carpeta de la Supervisión) con el atributo Originador lleno."),
    tile("Variantes de Originador", fmt(origs.length), origs.map(([o]) => o).join(", ") || "–", null,
      "Códigos distintos en el atributo Originador. SHDY1 y SYHD1 parecen errores de tipeo de SHYD1; los demás hay que confirmarlos contra la Librería maestra de nomenclaturas ANIN."),
    tile("Usuarios sin empresa diferenciada", fmt(sinDif.length), sinDif.join(", ") || "ninguno", null,
      "Usuarios con carga que siguen en «SC - OTUZCO» sin empresa asignada en el Listado, o que ya no figuran en el resumen de miembros."));
  const zonas = [...new Set(rows.map((r) => r.zona))].sort();
  llenar("tablaAtributos", tabla(["Zona", "Archivos", "Con código", "%"],
    zonas.map((z) => { const rs = rows.filter((r) => r.zona === z), n = rs.filter((r) => r.orig).length;
      return el("tr", {}, el("td", {}, z), el("td", { class: "num" }, fmt(rs.length)), el("td", { class: "num" }, fmt(n)), el("td", { class: "num" }, pct(rs.length ? n / rs.length : null))); }),
    [1, 2, 3]));
  llenar("tablaOriginador", tabla(["Originador", "Archivos"], origs.map(([o, n]) => el("tr", {}, el("td", {}, o), el("td", { class: "num" }, fmt(n)))), [1]));
  const aut = Object.entries(rows.reduce((a, r) => ((a[r.autor] = a[r.autor] || { n: 0, emp: r.emp, ult: null }), a[r.autor].n++, (!a[r.autor].ult || r.dF > a[r.autor].ult) && (a[r.autor].ult = r.dF), a), {}))
    .sort((a, b) => b[1].n - a[1].n);
  llenar("tablaUsuarios", tabla(["Usuario", "Empresa", "Función ACC", "Archivos", "Última carga"],
    aut.map(([u, x]) => el("tr", { class: "clic", onclick: () => irDetalle({ autor: u }) }, el("td", {}, u), el("td", {}, x.emp),
      el("td", { class: "mini" }, META.funciones[u] || "–"), el("td", { class: "num" }, fmt(x.n)), el("td", {}, fecha(x.ult)))), [3]));
}

/* ---------- ayuda emergente ---------- */
function iniciarAyuda() {
  const tt = $("tt");
  const mostrar = (b) => { tt.textContent = b.dataset.tip; tt.hidden = false; const r = b.getBoundingClientRect(), w = tt.offsetWidth, h = tt.offsetHeight;
    tt.style.left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8) + "px";
    tt.style.top = (r.bottom + 6 + h > innerHeight - 8 ? r.top - h - 6 : r.bottom + 6) + "px"; };
  const sobre = (e) => e.target.closest && e.target.closest(".info");
  document.addEventListener("mouseover", (e) => { const b = sobre(e); if (b) mostrar(b); });
  document.addEventListener("mouseout", (e) => { if (sobre(e)) tt.hidden = true; });
  document.addEventListener("focusin", (e) => { const b = sobre(e); if (b) mostrar(b); });
  document.addEventListener("focusout", (e) => { if (sobre(e)) tt.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") tt.hidden = true; });
  addEventListener("scroll", () => (tt.hidden = true), { passive: true });
}

/* ---------- navegación ---------- */
function opciones(id, valores, todos = "Todos") {
  llenar(id, el("option", { value: "" }, todos), valores.map(([v, t]) => el("option", { value: v }, t ?? v)));
}
function render() {
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
  document.querySelectorAll(".pagina").forEach((p) => { p.hidden = p.id !== "p-" + state.tab; });
  for (const [id, k] of [["fZona", "zona"], ["fTipo", "tipo"], ["fEquipo", "eq"], ["fTramo", "tramo"], ["fCap", "cap"]]) $(id).value = state[k];
  $("fSup").checked = !!state.sup;
  const rows = filtrados();
  ({ resumen: renderResumen, equipos: renderEquipos, revision: renderRevision, detalle: renderDetalle, calidad: renderCalidad }[state.tab] || renderResumen)(rows);
  escribirHash();
}

async function iniciar() {
  try {
    const [d, h] = await Promise.all([fetch("data/carga.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("data/historial.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : [])).catch(() => [])]);
    META = d.meta; HIST = h; CORTE = new Date(META.corte);
    ROWS = preparar(d);
  } catch (e) {
    $("corte").textContent = "No se pudieron cargar los datos (data/carga.json). Si abriste el archivo localmente, usa un servidor: python -m http.server";
    return;
  }
  $("corte").textContent = `Corte ACC: ${fechaHora(CORTE)} (hora Lima) · ${fmt(ROWS.length)} archivos de 03_ETAPA 3`;
  $("archivo").textContent = META.fuente;
  Chart.defaults.font.family = "Segoe UI, system-ui, -apple-system, Roboto, sans-serif";
  const uniq = (f) => [...new Set(ROWS.map(f))].sort((a, b) => a.localeCompare(b, "es"));
  opciones("fZona", uniq((r) => r.zona).map((v) => [v]), "Todas");
  opciones("fTipo", TIPOS.filter((t) => ROWS.some((r) => r.tipo === t) || t === "Proveedor").map((v) => [v]));
  opciones("fEquipo", [...new Set([...META.equipos.map((e) => e.equipo), ...ROWS.map((r) => r.equipo)])].map((v) => [v]));
  opciones("fTramo", uniq((r) => r.tramo || "(sin tramo)").map((v) => [v, v === "GEN" ? "General" : v]));
  opciones("fCap", uniq((r) => r.cap || "(sin capítulo)").map((v) => [v, v === "(sin capítulo)" ? v : capNom(v)]));
  opciones("fRev", ESTREV.map((v) => [v]));
  opciones("fAutor", uniq((r) => r.autor).map((v) => [v]));
  for (const [id, k] of [["fZona", "zona"], ["fTipo", "tipo"], ["fEquipo", "eq"], ["fTramo", "tramo"], ["fCap", "cap"], ["fRev", "rev"], ["fAutor", "autor"], ["fDesde", "desde"]])
    $(id).addEventListener("change", (e) => { state[k] = e.target.value; state.page = 0; render(); });
  $("fSup").addEventListener("change", (e) => { state.sup = e.target.checked ? "1" : ""; state.page = 0; render(); });
  $("btnLimpiar").addEventListener("click", () => { for (const k of [...FILTROS, ...DET]) state[k] = ""; state.page = 0; render(); });
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); }));
  let t; $("buscar").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value; state.page = 0; render(); $("buscar").focus(); }, 250); });
  $("btnCsv").addEventListener("click", descargarCsv);
  iniciarAyuda();
  const barra = $("barraFija"), ancho = matchMedia("(min-width: 641px)");
  const alto = () => document.documentElement.style.setProperty("--alto-barra", (ancho.matches ? barra.offsetHeight : 0) + "px");
  new ResizeObserver(alto).observe(barra); alto();
  $("btnTema").addEventListener("click", () => {
    const oscuro = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = oscuro ? "light" : "dark";
    try { localStorage.setItem("tema", document.documentElement.dataset.theme); } catch (_) { /* sin almacenamiento */ }
    render();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render());
  window.addEventListener("hashchange", () => { leerHash(); render(); });
  leerHash();
  render();
}

try { const t = localStorage.getItem("tema"); if (t) document.documentElement.dataset.theme = t; } catch (_) { /* sin almacenamiento */ }
document.addEventListener("DOMContentLoaded", iniciar);
