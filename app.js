'use strict';

const $ = (sel) => document.querySelector(sel);

const CAMPOS = [
  { etiqueta: 'Todo', clave: null },
  { etiqueta: 'Título', clave: 'titulo' },
  { etiqueta: 'Artista', clave: 'artista' },
  { etiqueta: 'Género', clave: 'genero' },
  { etiqueta: 'Álbum', clave: 'album' },
];

const COLOR = {
  tinta: '#1D2140', tinta2: '#565C7A', marcador: '#FFE04A', hoja: '#FFFFFF',
  BFS: { tono: 224, acento: '#2F5BD3' },
  DFS: { tono: 328, acento: '#EC3D96' },
};

const estado = {
  motor: null,
  campo: null,
  algoritmo: 'BFS',
  limite: 8,
  vista: 'arbol',
  traza: null,
  hijos: [],
  paso: 0,
  reproduciendo: false,
  velocidad: 10,
  acumulado: 0,
  ultimoT: 0,
  filaAbierta: -1,
  abierto: -1,
  resaltado: -1,
  hover: -1,
  posiciones: [],
  pantalla: new Map(),
  firmaRecs: '',
};

function esc(t) {
  return String(t ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const cancion = (id) => estado.motor.canciones[id];
const artistaDe = (c) => c.artista || c.interprete || 'Artista desconocido';
const anioDe = (c) => c.anio ?? 'sin año';

function colorGenero(genero) {
  const clave = normalizar(genero).split(/[\/,;|]/)[0].trim() || '?';
  let h = 0;
  for (const ch of clave) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 58% 46%)`;
}

async function iniciar() {
  for (const ruta of ['catalogo_canciones.csv']) {
    try {
      const r = await fetch(ruta);
      if (r.ok) return arrancar(await r.text());
    } catch (_) {}
  }
  mostrarCargaManual();
}

function mostrarCargaManual() {
  $('#carga').hidden = false;
  const leer = (archivo) => archivo && archivo.text().then(arrancar);
  $('#archivo').addEventListener('change', e => leer(e.target.files[0]));
  const zona = $('#zona');
  zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('sobre'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('sobre'));
  zona.addEventListener('drop', e => {
    e.preventDefault(); zona.classList.remove('sobre'); leer(e.dataTransfer.files[0]);
  });
}

function arrancar(textoCSV) {
  const canciones = cargarCatalogo(textoCSV);
  if (!canciones.length) {
    $('#carga').hidden = false;
    $('#errorCarga').textContent = 'Ese archivo no tiene canciones válidas. Elige catalogo_canciones.csv.';
    return;
  }
  $('#carga').hidden = true;
  estado.motor = new Motor(canciones);
  const m = estado.motor;
  prepararControles();
  buscar();
  seleccionarOrigen(m.canciones[0].id, false);
  requestAnimationFrame(bucle);
}

function prepararControles() {
  const chips = $('#campos');
  chips.innerHTML = CAMPOS.map((c, i) =>
    `<button role="radio" data-i="${i}" aria-checked="${i === 0}">${c.etiqueta}</button>`).join('');
  chips.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    chips.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', x === b));
    estado.campo = CAMPOS[b.dataset.i].clave;
    buscar();
  });

  let temporizador;
  $('#q').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(buscar, 120); });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'Enter') { const p = $('#resultados li[data-id]'); if (p) seleccionarOrigen(+p.dataset.id); }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('#resultados li[data-id]')?.focus(); }
  });

  const resultados = $('#resultados');
  resultados.addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (li) seleccionarOrigen(+li.dataset.id);
  });
  resultados.addEventListener('keydown', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionarOrigen(+li.dataset.id); }
    if (e.key === 'ArrowDown') { e.preventDefault(); li.nextElementSibling?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling || $('#q')).focus(); }
  });

  $('#algos').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b) cambiarAlgoritmo(b.dataset.alg);
  });

  document.querySelectorAll('.pestanas button').forEach(b =>
    b.addEventListener('click', () => cambiarVista(b.dataset.vista)));

  $('#btnPlay').addEventListener('click', alternarReproduccion);
  $('#btnPaso').addEventListener('click', () => { pausar(); irAPaso(estado.paso + 1); });
  $('#btnAtras').addEventListener('click', () => { pausar(); irAPaso(estado.paso - 1); });
  $('#btnInicio').addEventListener('click', () => { pausar(); irAPaso(1); });
  $('#btnFin').addEventListener('click', () => { pausar(); irAPaso(Infinity); });
  $('#barra').addEventListener('input', e => { pausar(); irAPaso(+e.target.value); });
  $('#velocidad').addEventListener('change', e => { estado.velocidad = +e.target.value; });
  $('#limite').addEventListener('change', e => {
    estado.limite = +e.target.value; estado.firmaRecs = ''; refrescar();
  });

  $('#arbol').addEventListener('click', e => {
    const explorar = e.target.closest('[data-explorar]');
    if (explorar) return seleccionarOrigen(+explorar.dataset.explorar);
    const fila = e.target.closest('.fila');
    if (fila) {
      const id = +fila.dataset.id;
      estado.filaAbierta = estado.filaAbierta === id ? -1 : id;
      refrescar();
    }
  });

  $('#recs').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.target.closest('[data-explorar]')) return seleccionarOrigen(+li.dataset.id);
    const id = +li.dataset.id;
    estado.abierto = estado.abierto === id ? -1 : id;
    estado.resaltado = estado.abierto;
    estado.firmaRecs = '';
    refrescar();
  });

  const cv = $('#canvas');
  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect();
    estado.hover = nodoEn(e.clientX - r.left, e.clientY - r.top);
    cv.style.cursor = estado.hover >= 0 ? 'pointer' : 'default';
    mostrarTooltip(e.clientX - r.left, e.clientY - r.top);
    dibujarRed();
  });
  cv.addEventListener('mouseleave', () => { estado.hover = -1; mostrarTooltip(); dibujarRed(); });
  cv.addEventListener('click', () => {
    if (estado.hover >= 0 && estado.hover !== estado.traza.origen) seleccionarOrigen(estado.hover);
  });

  document.addEventListener('keydown', e => {
    if (e.target.matches('input, select, [role="option"]')) return;
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
    else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); alternarReproduccion(); }
    else if (e.key === 'ArrowRight') { pausar(); irAPaso(estado.paso + 1); }
    else if (e.key === 'ArrowLeft') { pausar(); irAPaso(estado.paso - 1); }
  });

  new ResizeObserver(() => { if (estado.vista === 'red') dibujarRed(); }).observe($('#lienzo'));
}

function buscar() {
  const consulta = $('#q').value.trim();
  const res = estado.motor.buscar(consulta, estado.campo);
  const origen = estado.traza ? estado.traza.origen : -1;
  $('#resultados').innerHTML = res.map(({ cancion: c }) => `
    <li role="option" tabindex="0" data-id="${c.id}" aria-selected="${c.id === origen}">
      <span class="punto" style="--g:${colorGenero(c.genero)}"></span>
      <span class="r-texto">
        <b>${esc(c.titulo)}</b>
        <span>${esc(artistaDe(c))}</span>
      </span>
      <span class="r-lado">${anioDe(c)}<small>${esc(c.genero || 'Sin género')}</small></span>
    </li>`).join('');
}

function seleccionarOrigen(id, animar = true) {
  const tr = estado.motor.recorrer(id, estado.algoritmo);
  estado.traza = tr;
  estado.hijos = estado.motor.canciones.map(() => []);
  for (const p of tr.pasos) for (const h of p.nuevos) estado.hijos[p.nodo].push(h);
  estado.posiciones = calcularPosiciones(tr);
  estado.filaAbierta = estado.abierto = estado.resaltado = -1;
  estado.firmaRecs = '';
  $('#barra').max = tr.pasos.length;
  document.querySelectorAll('#resultados li[data-id]').forEach(li =>
    li.setAttribute('aria-selected', +li.dataset.id === id));
  pintarOrigen();
  $('#arbol').scrollTo(0, 0);
  if (animar) { irAPaso(1); reproducir(); } else { pausar(); irAPaso(Infinity); }
}

function cambiarAlgoritmo(alg) {
  if (alg === estado.algoritmo) return;
  estado.algoritmo = alg;
  document.body.dataset.alg = alg;
  document.querySelectorAll('#algos button').forEach(b => b.setAttribute('aria-checked', b.dataset.alg === alg));
  if (estado.traza) seleccionarOrigen(estado.traza.origen, true);
}

function cambiarVista(vista) {
  estado.vista = vista;
  document.querySelectorAll('.pestanas button').forEach(b => b.setAttribute('aria-selected', b.dataset.vista === vista));
  $('#vistaArbol').hidden = vista !== 'arbol';
  $('#lienzo').hidden = vista !== 'red';
  refrescar();
}

function irAPaso(p) {
  const total = estado.traza.pasos.length;
  estado.paso = Math.max(1, Math.min(total, p));
  if (estado.paso === total) pausar();
  refrescar();
}

function reproducir() {
  if (estado.paso >= estado.traza.pasos.length) estado.paso = 1;
  estado.reproduciendo = true; estado.acumulado = 0; estado.ultimoT = performance.now();
  $('#btnPlay').classList.add('activo');
  $('#txtPlay').textContent = 'Pausar';
}
function pausar() {
  estado.reproduciendo = false;
  $('#btnPlay').classList.remove('activo');
  $('#txtPlay').textContent = estado.traza && estado.paso >= estado.traza.pasos.length ? 'Repetir' : 'Reproducir';
}
function alternarReproduccion() { estado.reproduciendo ? pausar() : reproducir(); }

function bucle(t) {
  if (estado.reproduciendo) {
    estado.acumulado += (t - estado.ultimoT) / 1000 * estado.velocidad;
    const avance = Math.floor(estado.acumulado);
    if (avance > 0) { estado.acumulado -= avance; irAPaso(estado.paso + avance); }
  }
  estado.ultimoT = t;
  requestAnimationFrame(bucle);
}

function refrescar() {
  const tr = estado.traza;
  const total = tr.pasos.length;
  $('#barra').value = estado.paso;
  $('#contador').innerHTML = `<b>${estado.paso}</b> / ${total}`;
  if (!estado.reproduciendo) pausar();
  pintarRecomendaciones();
  if (estado.vista === 'arbol') pintarArbol(); else dibujarRed();
}

function nodosVisibles() {
  const tr = estado.traza, p = estado.paso;
  const vis = new Set();
  const agregarCamino = (id) => { for (let v = id; v !== -1 && !vis.has(v); v = tr.padre[v]) vis.add(v); };
  agregarCamino(tr.origen);
  for (const h of tr.hallazgos) if (h.orden <= p) agregarCamino(h.cancion.id);
  return vis;
}

function pintarArbol() {
  const tr = estado.traza, p = estado.paso;
  const ranking = Motor.ordenar(tr.hallazgos, estado.limite, p);
  const rango = new Map(ranking.map((h, i) => [h.cancion.id, i + 1]));
  const vis = nodosVisibles();
  const encontradas = tr.hallazgos.filter(h => h.orden <= p);
  const ultima = encontradas.length ? encontradas[encontradas.length - 1].cancion.id : -1;

  let maxD = 0;
  for (const id of vis) maxD = Math.max(maxD, tr.distancia[id]);
  const ancho = $('#arbol').clientWidth || 600;
  const sangria = Math.max(8, Math.min(24, Math.floor((ancho - 330) / Math.max(1, maxD)) - 9));
  $('#arbol').style.setProperty('--sangria', sangria + 'px');

  const fila = (id) => {
    const c = cancion(id);
    const { peso } = estado.motor.peso(tr.origen, id);
    const clases = ['fila'];
    if (id === tr.origen) clases.push('raiz');
    else if (peso === 0) clases.push('puente');
    if (id === ultima) clases.push('actual');
    let meta = '';
    if (rango.has(id)) meta += `<span class="rk-mini">${rango.get(id)}</span>`;
    if (id !== tr.origen && peso > 0) meta += `<span class="sim">${peso.toFixed(2)} pts</span>`;
    let html = `<div class="${clases.join(' ')}" data-id="${id}" role="treeitem" aria-level="${tr.distancia[id] + 1}">
      <span class="marca-nodo" aria-hidden="true"></span>
      <span class="f-titulo">${esc(c.titulo)}</span>
      <span class="f-artista">${esc(artistaDe(c))}</span>
      <span class="f-meta">${meta}</span>
    </div>`;
    if (estado.filaAbierta === id) html += ficha(id);
    return html;
  };

  const ficha = (id) => {
    const c = cancion(id);
    const { razones } = estado.motor.peso(tr.origen, id);
    return `<div class="ficha">
      <p>${esc(c.album || 'Sin álbum')}, ${anioDe(c)}. ${esc(c.genero || 'Sin género')}.</p>
      ${razones.length ? `<ul class="razones">${razones.map(r =>
        `<li><span>${esc(r.texto)}</span><b>+${r.puntos.toFixed(2)}</b></li>`).join('')}</ul>` : ''}
      ${id === tr.origen ? '' : `<button class="boton-explorar" data-explorar="${id}">Explorar desde esta canción</button>`}
    </div>`;
  };

  const rama = (id) => {
    let html = `<li>${fila(id)}`;
    const visibles = estado.hijos[id].filter(h => vis.has(h));
    if (visibles.length) html += '<ul role="group">' + visibles.map(rama).join('') + '</ul>';
    return html + '</li>';
  };

  const cont = $('#arbol');
  cont.innerHTML = `<ul>${rama(tr.origen)}</ul>`;
  if (estado.reproduciendo) cont.querySelector('.fila.actual')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const radioNivel = (d, maxD) => 0.94 * Math.pow(d / Math.max(1, maxD), 0.62);

function calcularPosiciones(traza) {
  const pos = [];
  const visitados = traza.pasos.map(p => p.nodo);
  if (traza.algoritmo === 'BFS') {
    const niveles = [];
    for (const id of visitados) (niveles[traza.distancia[id]] ||= []).push(id);
    const maxD = niveles.length - 1;
    niveles.forEach((ids, d) => ids.forEach((id, i) => {
      if (d === 0) { pos[id] = [0, 0]; return; }
      const radio = radioNivel(d, maxD) + (ids.length > 50 ? (i % 2 ? 0.025 : -0.025) : 0);
      const ang = (i / ids.length) * Math.PI * 2 - Math.PI / 2 + d * 0.35;
      pos[id] = [Math.cos(ang) * radio, Math.sin(ang) * radio];
    }));
  } else {
    const n = visitados.length;
    const k = (Math.PI * 2 * 5.5) / Math.sqrt(Math.max(1, n - 1));
    visitados.forEach((id, i) => {
      const r = 0.95 * Math.sqrt(i / Math.max(1, n - 1));
      const ang = k * Math.sqrt(i) - Math.PI / 2;
      pos[id] = [Math.cos(ang) * r, Math.sin(ang) * r];
    });
  }
  return pos;
}

function colorNivel(d, maxD) {
  const t = maxD <= 1 ? 0 : Math.min(1, (d - 1) / (maxD - 1));
  return `hsl(${COLOR[estado.traza.algoritmo].tono} ${70 - t * 30}% ${42 + t * 34}%)`;
}

function dibujarRed() {
  const cv = $('#canvas'), caja = $('#lienzo');
  const W = caja.clientWidth, H = caja.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const tr = estado.traza;
  if (!tr) return;

  const acento = COLOR[tr.algoritmo].acento;
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 24;
  const P = id => [cx + estado.posiciones[id][0] * R, cy + estado.posiciones[id][1] * R];
  const pasos = tr.pasos.slice(0, estado.paso);
  const visitados = new Set(pasos.map(p => p.nodo));
  const frontera = pasos[pasos.length - 1].frontera;
  const actual = pasos[pasos.length - 1].nodo;
  const maxD = Math.max(...tr.pasos.map(p => p.distancia));
  const ranking = Motor.ordenar(tr.hallazgos, estado.limite, estado.paso);
  const rango = new Map(ranking.map((h, i) => [h.cancion.id, i + 1]));

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(29,33,64,0.08)';
  if (tr.algoritmo === 'BFS') {
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillStyle = COLOR.tinta2;
    for (let d = 1; d <= maxD; d++) {
      const r = radioNivel(d, maxD) * R;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
  } else {
    ctx.beginPath();
    tr.pasos.forEach((p, i) => { const [x, y] = P(p.nodo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(29,33,64,0.18)';
  ctx.beginPath();
  for (const id of [...visitados, ...frontera]) {
    const pa = tr.padre[id]; if (pa < 0) continue;
    const [x1, y1] = P(pa), [x2, y2] = P(id);
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.strokeStyle = acento; ctx.lineWidth = 2;
  ctx.beginPath();
  const [ax, ay] = P(actual);
  for (const id of pasos[pasos.length - 1].nuevos) { const [x, y] = P(id); ctx.moveTo(ax, ay); ctx.lineTo(x, y); }
  ctx.stroke(); ctx.lineWidth = 1;
  const destino = estado.resaltado >= 0 ? estado.resaltado
    : (estado.hover >= 0 && (visitados.has(estado.hover) || frontera.includes(estado.hover)) ? estado.hover : -1);
  if (destino >= 0 && tr.distancia[destino] >= 0) {
    ctx.strokeStyle = COLOR.tinta; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    Motor.camino(tr, destino).forEach((id, i) => { const [x, y] = P(id); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
  }
  if (actual !== tr.origen) {
    ctx.beginPath(); ctx.arc(ax, ay, 13, 0, Math.PI * 2);
    ctx.fillStyle = COLOR.marcador; ctx.fill();
  }

  estado.pantalla.clear();
  const frontSet = new Set(frontera);
  for (const p of tr.pasos) {
    const id = p.nodo;
    const visto = visitados.has(id);
    if (!visto && !frontSet.has(id)) continue;
    const [x, y] = P(id);
    const r = id === tr.origen ? 11 : rango.has(id) ? 8 : 3.6;
    estado.pantalla.set(id, [x, y, Math.max(r, 6)]);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (id === tr.origen) {
      ctx.fillStyle = COLOR.tinta; ctx.fill();
      ctx.strokeStyle = acento; ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1;
    } else if (rango.has(id)) {
      ctx.fillStyle = COLOR.tinta; ctx.fill();
      ctx.fillStyle = COLOR.hoja; ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(rango.get(id), x, y + 0.5);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    } else if (visto) {
      ctx.fillStyle = colorNivel(tr.distancia[id], maxD); ctx.fill();
    } else {
      ctx.fillStyle = COLOR.hoja; ctx.fill();
      ctx.strokeStyle = acento; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
    }
  }

  ctx.font = '600 12px "Segoe UI", sans-serif';
  for (const [id, n] of rango) if (n <= 3 || id === destino) etiqueta(ctx, cancion(id).titulo, P(id), cx, cy);
  if (destino >= 0 && !rango.has(destino)) etiqueta(ctx, cancion(destino).titulo, P(destino), cx, cy);
}

function etiqueta(ctx, texto, [nx, ny], cx, cy) {
  const t = texto.length > 26 ? texto.slice(0, 25) + '…' : texto;
  const w = ctx.measureText(t).width;
  const ang = Math.atan2(ny - cy, nx - cx || 1);
  const x = nx + Math.cos(ang) * 16 - (Math.cos(ang) < 0 ? w : 0);
  const y = ny + Math.sin(ang) * 16 + 4;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(x - 4, y - 13, w + 8, 18);
  ctx.strokeStyle = 'rgba(29,33,64,0.25)';
  ctx.strokeRect(x - 4, y - 13, w + 8, 18);
  ctx.fillStyle = COLOR.tinta;
  ctx.fillText(t, x, y);
}

function nodoEn(mx, my) {
  let mejor = -1, dist = Infinity;
  for (const [id, [x, y, r]] of estado.pantalla) {
    const d = Math.hypot(mx - x, my - y);
    if (d <= r + 3 && d < dist) { dist = d; mejor = id; }
  }
  return mejor;
}

function mostrarTooltip(x, y) {
  const tip = $('#tooltip');
  const id = estado.hover;
  if (id < 0 || x === undefined) { tip.hidden = true; return; }
  const c = cancion(id), tr = estado.traza;
  const { peso, motivos } = estado.motor.peso(tr.origen, id);
  tip.innerHTML = `<b>${esc(c.titulo)}</b><span>${esc(artistaDe(c))}, ${anioDe(c)}</span>` +
    (id === tr.origen ? '' : `
    <span>Similitud: ${peso.toFixed(2)}${motivos.length ? ` (${motivos.join(', ')})` : ''}</span>`);
  tip.hidden = false;
  const caja = $('#lienzo');
  tip.style.left = Math.min(x + 14, caja.clientWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(y + 14, caja.clientHeight - tip.offsetHeight - 8) + 'px';
}

function pintarOrigen() {
  const c = cancion(estado.traza.origen);
  $('#origen').innerHTML = `
    <div class="vinilo" aria-hidden="true"></div>
    <div class="origen-info">
      <strong>${esc(c.titulo)}</strong>
      <span>${esc(artistaDe(c))}, ${anioDe(c)}. ${esc(c.genero || 'Sin género')}</span>
    </div>
    ${c.frase ? `<blockquote>“${esc(c.frase)}”</blockquote>` : '<span></span>'}`;
}

function pintarRecomendaciones() {
  const tr = estado.traza;
  const ranking = Motor.ordenar(tr.hallazgos, estado.limite, estado.paso);
  const terminado = estado.paso === tr.pasos.length;

  const firma = ranking.map(h => h.cancion.id).join(',') + '|' + estado.abierto + '|' + terminado;
  if (firma === estado.firmaRecs) return;
  estado.firmaRecs = firma;

  $('#recs').innerHTML = ranking.map((h, i) => {
    const c = h.cancion;
    const abierto = estado.abierto === c.id;
    return `
    <li data-id="${c.id}" class="${abierto ? 'abierto' : ''}" aria-expanded="${abierto}">
      <span class="rk">${i + 1}</span>
      <div>
        <div class="rec-titulo">${esc(c.titulo)}</div>
        <div class="rec-artista">${esc(artistaDe(c))}, ${anioDe(c)}</div>
        <div class="puntaje">
          <span class="medidor"><i style="width:${Math.min(100, h.peso / PUNTAJE_MAXIMO * 100)}%"></i></span>
          <span><b>${h.peso.toFixed(2)}</b> de ${PUNTAJE_MAXIMO} pts</span>
        </div>
        <ul class="razones">${h.razones.map(r =>
          `<li><span>${esc(r.texto)}</span><b>+${r.puntos.toFixed(2)}</b></li>`).join('')}</ul>
        ${abierto ? `
        <div class="detalle">
          <dl>
            <dt>Álbum</dt><dd>${esc(c.album || 'Sin dato')}</dd>
            <dt>Género</dt><dd>${esc(c.genero || 'Sin dato')}</dd>
            <dt>Compositor</dt><dd>${esc(c.compositor || 'Sin dato')}</dd>
            ${c.frase ? `<dt>Frase</dt><dd>“${esc(c.frase)}”</dd>` : ''}
          </dl>
          <button class="boton-explorar" data-explorar="${c.id}">Explorar desde esta canción</button>
        </div>` : ''}
      </div>
    </li>`;
  }).join('');
}

iniciar();
