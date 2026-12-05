'use strict';

const COLUMNAS = ['responsable', 'tipo', 'titulo', 'album', 'anio', 'genero',
  'artista', 'interprete', 'compositor', 'frase', 'extra'];

const PUNTAJE_MAXIMO = 16.3;

function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(texto) {
  return new Set((normalizar(texto).match(/[a-z0-9]+/g) || []).filter(t => t.length > 2));
}

function raizGenero(palabra) {
  return palabra.length > 5 ? palabra.replace(/(as|os|es|a|o|e|s)$/, '') : palabra;
}

function generosDe(texto) {
  return new Set([...tokens(texto)].map(raizGenero));
}

function separarNombres(texto, conY = false) {
  const s = String(texto ?? '');
  let prof = 0, mascara = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') prof++;
    mascara += prof > 0 ? '_' : s[i];
    if (s[i] === ')') prof = Math.max(0, prof - 1);
  }
  const sep = conY
    ? /\s*(?:[,;/|&]|\s(?:feat|ft)\.?\s|\s(?:y|and)\s)\s*/gi
    : /\s*(?:[,;/|&]|\s(?:feat|ft)\.?\s)\s*/gi;
  const piezas = [];
  let inicio = 0, m;
  while ((m = sep.exec(mascara))) { piezas.push(s.slice(inicio, m.index)); inicio = m.index + m[0].length; }
  piezas.push(s.slice(inicio));
  return piezas.map(x => x.trim()).filter(x => normalizar(x));
}

const NO_ES_ALIAS = /:|^(acreditad|por |prod\b|voz\b)/i;

function personasDe(texto, conY = false) {
  return separarNombres(texto, conY).map(pieza => {
    const principal = pieza.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const alias = [...pieza.matchAll(/\(([^)]*)\)/g)]
      .flatMap(([, dentro]) => NO_ES_ALIAS.test(dentro.trim()) ? [] : dentro.split(','))
      .map(x => x.trim());
    const nombres = [principal, ...alias].filter(x => x && !sinDato(x));
    return { mostrar: nombres[0], nombres };
  }).filter(p => p.nombres.length);
}

function claveNombre(nombre) {
  return normalizar(nombre).replace(/[^a-z0-9]/g, '');
}

function parecidoTexto(a, b) {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  let previa = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const actual = [i];
    for (let j = 1; j <= n; j++) {
      actual[j] = Math.min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previa = actual;
  }
  return 1 - previa[n] / Math.max(m, n);
}

function palabrasDe(nombre) {
  return normalizar(nombre).split(/[^a-z0-9]+/).filter(Boolean);
}

function mismasPalabras(a, b) {
  return a.length === b.length && a.every((p, i) => parecidoTexto(p, b[i]) >= 0.75);
}

const UMBRAL_NOMBRE = 0.85;

function crearUnificador(nombres) {
  const formas = new Map();
  for (const nombre of nombres) {
    const k = claveNombre(nombre);
    if (!k) continue;
    if (!formas.has(k)) formas.set(k, new Map());
    const f = formas.get(k);
    f.set(nombre, (f.get(nombre) || 0) + 1);
  }
  const claves = [...formas.keys()];
  const palabras = new Map(claves.map(k => [k, palabrasDe(formas.get(k).keys().next().value)]));
  const veces = (k) => [...formas.get(k).values()].reduce((a, b) => a + b, 0);
  const jefe = new Map(claves.map(k => [k, k]));
  const raiz = (k) => { while (jefe.get(k) !== k) k = jefe.get(k); return k; };

  for (let i = 0; i < claves.length; i++) {
    for (let j = i + 1; j < claves.length; j++) {
      const a = claves[i], b = claves[j];
      if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 2) continue;
      if (parecidoTexto(a, b) >= UMBRAL_NOMBRE && mismasPalabras(palabras.get(a), palabras.get(b))) {
        const ra = raiz(a), rb = raiz(b);
        if (ra !== rb) { if (veces(ra) >= veces(rb)) jefe.set(rb, ra); else jefe.set(ra, rb); }
      }
    }
  }
  const mostrar = (k) => [...formas.get(k).entries()].sort((x, y) => y[1] - x[1])[0][0];
  return {
    clave: (nombre) => { const k = claveNombre(nombre); return formas.has(k) ? raiz(k) : k; },
    mostrar: (clave) => mostrar(clave),
    grupos: () => {
      const g = new Map();
      for (const k of claves) { const r = raiz(k); if (!g.has(r)) g.set(r, []); g.get(r).push(...formas.get(k).keys()); }
      return [...g.values()].filter(v => new Set(v.map(claveNombre)).size > 1);
    },
  };
}

function interseccion(a, b) {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n;
}

function cmpTexto(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parsearCSV(texto) {
  texto = texto.replace(/^﻿/, '');
  const filas = [];
  let fila = [], campo = '', entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else entreComillas = false;
      } else campo += c;
    } else if (c === '"') entreComillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

function sinDato(valor) {
  const v = normalizar(valor);
  return v === '' || /^(no verificado|n\/?a|n\/?d|desconocido|sin datos?|-+|\?+)\b/.test(v);
}

function cargarCatalogo(textoCSV) {
  const canciones = [];
  for (const cruda of parsearCSV(textoCSV)) {
    const fila = cruda.concat(Array(11).fill('')).slice(0, 11).map(x => x.trim());
    const item = Object.fromEntries(COLUMNAS.map((col, i) => [col, fila[i]]));
    const t = normalizar(item.titulo);
    if (t === '' || t === 'titulo') continue;
    if (item.extra && item.interprete && normalizar(item.interprete) === normalizar(item.compositor) &&
        normalizar(item.artista) !== normalizar(item.interprete)) {
      item.genero = `${item.genero} / ${item.artista}`;
      item.artista = item.interprete;
      item.interprete = item.compositor;
      item.compositor = '';
      item.frase = item.frase || item.extra;
    }
    for (const col of ['album', 'genero', 'artista', 'interprete', 'compositor', 'frase']) {
      if (sinDato(item[col])) item[col] = '';
    }

    canciones.push({
      id: canciones.length,
      titulo: item.titulo,
      album: item.album,
      anio: /^\d{4}$/.test(item.anio) ? Number(item.anio) : null,
      genero: item.genero,
      artista: item.artista,
      interprete: item.interprete,
      compositor: item.compositor,
      frase: item.frase || item.extra,
      responsable: item.responsable,
    });
  }
  return canciones;
}

function prepararRasgos(canciones) {
  const artistasDe = (c) => [...personasDe(c.artista), ...personasDe(c.interprete)];
  const compositoresDe = (c) => personasDe(c.compositor, true);
  const uniArtistas = crearUnificador(canciones.flatMap(c => artistasDe(c).flatMap(p => p.nombres)));
  const uniCompositores = crearUnificador(canciones.flatMap(c => compositoresDe(c).flatMap(p => p.nombres)));
  const preparar = (personas, uni) => personas.map(p => ({
    mostrar: uni.mostrar(uni.clave(p.nombres[0])),
    claves: new Set(p.nombres.map(uni.clave)),
  }));
  for (const c of canciones) {
    c.rasgos = {
      artistas: preparar(artistasDe(c), uniArtistas),
      compositores: preparar(compositoresDe(c), uniCompositores),
      generos: generosDe(c.genero),
      album: normalizar(c.album),
    };
  }
  return { uniArtistas, uniCompositores };
}
function comunes(personasA, personasB) {
  const clavesB = new Set(personasB.flatMap(p => [...p.claves]));
  return [...new Set(personasA.filter(p => [...p.claves].some(k => clavesB.has(k))).map(p => p.mostrar))];
}

function similitud(a, b) {
  if (a.id === b.id) return { peso: 0, motivos: [], razones: [] };
  const A = a.rasgos, B = b.rasgos;
  const razones = [];
  const sumar = (motivo, texto, puntos) => razones.push({ motivo, texto, puntos });

  const artistas = comunes(A.artistas, B.artistas);
  if (artistas.length) sumar('mismo artista', `Mismo artista: ${artistas.join(', ')}`, 6.0);

  if (A.generos.size && B.generos.size) {
    const jaccard = interseccion(A.generos, B.generos) / new Set([...A.generos, ...B.generos]).size;
    if (jaccard) sumar('género similar', `Género similar: ${b.genero}`, 3.5 * jaccard);
  }

  const compositores = comunes(A.compositores, B.compositores);
  if (compositores.length) sumar('mismo compositor', `Mismo compositor: ${compositores.join(', ')}`, 3.0);

  if (a.anio !== null && b.anio !== null) {
    const dif = Math.abs(a.anio - b.anio);
    if (dif === 0) sumar('mismo año', `Mismo año: ${b.anio}`, 1.8);
    else if (dif === 1) sumar('año cercano', `Año cercano: ${b.anio} (un año de diferencia)`, 1.8);
    else if (dif <= 4) sumar('misma época', `Misma época: ${b.anio} (${dif} años de diferencia)`, 0.9);
  }

  if (A.album && A.album === B.album) sumar('mismo álbum', `Mismo álbum: ${b.album}`, 2.0);

  const total = razones.reduce((s, r) => s + r.puntos, 0);
  return { peso: Number(total.toFixed(3)), motivos: razones.map(r => r.motivo), razones };
}

class Motor {
  constructor(canciones, vecinosMax = 12) {
    this.canciones = canciones;
    this.unificadores = prepararRasgos(canciones);
    const n = canciones.length;
    this.tituloNorm = canciones.map(c => normalizar(c.titulo));
    this.pesos = Array.from({ length: n }, () => new Map());

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const s = similitud(canciones[i], canciones[j]);
        if (s.peso > 0) { this.pesos[i].set(j, s); this.pesos[j].set(i, similitud(canciones[j], canciones[i])); }
      }
    }

    const porPeso = (a) => (x, y) =>
      (this.pesos[a].get(y).peso - this.pesos[a].get(x).peso) ||
      cmpTexto(this.tituloNorm[x], this.tituloNorm[y]);

    const conexiones = Array.from({ length: n }, () => new Set());
    for (let a = 0; a < n; a++) {
      const candidatos = [...this.pesos[a].keys()].sort(porPeso(a)).slice(0, vecinosMax);
      for (const b of candidatos) { conexiones[a].add(b); conexiones[b].add(a); }
    }
    this.grafo = conexiones.map((s, a) => [...s].sort(porPeso(a)));
    this.aristas = this.grafo.reduce((t, v) => t + v.length, 0) / 2;
  }

  peso(a, b) {
    return this.pesos[a].get(b) || { peso: 0, motivos: [], razones: [] };
  }

  buscar(consulta, campo = null) {
    const q = normalizar(consulta);
    if (!q) return this.canciones.map(c => ({ cancion: c, score: 0, en: '' }));
    const salida = [];
    for (const c of this.canciones) {
      let campos;
      if (campo === null) {
        campos = [['título', c.titulo], ['artista', c.artista], ['intérprete', c.interprete],
          ['género', c.genero], ['año', String(c.anio ?? '')], ['álbum', c.album],
          ['compositor', c.compositor]];
      } else if (campo === 'artista') {
        campos = [['artista', c.artista], ['intérprete', c.interprete]];
      } else {
        campos = [[campo, c[campo]]];
      }
      const valores = campos.map(([, v]) => normalizar(v));
      const idx = valores.findIndex(v => v.includes(q));
      if (idx < 0) continue;
      let score;
      if (campo === null && idx === 0) score = q === valores[0] ? 100 : 90;
      else score = campo !== null && valores.includes(q) ? 100 : 60;
      salida.push({ cancion: c, score, en: campos[idx][0] });
    }
    return salida.sort((x, y) =>
      (y.score - x.score) ||
      cmpTexto(this.tituloNorm[x.cancion.id], this.tituloNorm[y.cancion.id]) ||
      (x.cancion.id - y.cancion.id));
  }

  recorrer(origen, algoritmo = 'BFS') {
    const n = this.canciones.length;
    const padre = new Array(n).fill(-1);
    const distancia = new Array(n).fill(-1);
    const orden = new Array(n).fill(0);
    const visitados = new Set([origen]);
    distancia[origen] = 0;

    const frontera = [origen];
    let cabeza = 0;
    const pasos = [];
    const hallazgos = [];

    while (cabeza < frontera.length) {
      const nodo = algoritmo === 'BFS' ? frontera[cabeza++] : frontera.pop();
      orden[nodo] = pasos.length + 1;

      if (nodo !== origen) {
        const { peso, motivos, razones } = this.peso(origen, nodo);
        if (peso > 0) {
          hallazgos.push({ cancion: this.canciones[nodo], peso, motivos, razones,
            distancia: distancia[nodo], orden: orden[nodo] });
        }
      }

      let vecinos = this.grafo[nodo];
      if (algoritmo === 'DFS') vecinos = [...vecinos].reverse();
      const nuevos = [];
      for (const sig of vecinos) {
        if (!visitados.has(sig)) {
          visitados.add(sig);
          padre[sig] = nodo;
          distancia[sig] = distancia[nodo] + 1;
          frontera.push(sig);
          nuevos.push(sig);
        }
      }
      pasos.push({
        nodo,
        distancia: distancia[nodo],
        nuevos,
        frontera: algoritmo === 'BFS' ? frontera.slice(cabeza) : frontera.slice(),
      });
    }
    return { origen, algoritmo, pasos, padre, distancia, orden, hallazgos };
  }

  static ordenar(hallazgos, limite = 8, hastaPaso = Infinity) {
    return hallazgos
      .filter(h => h.orden <= hastaPaso)
      .sort((x, y) => (y.peso - x.peso) || (x.distancia - y.distancia) ||
        (x.orden - y.orden) || cmpTexto(normalizar(x.cancion.titulo), normalizar(y.cancion.titulo)))
      .slice(0, limite);
  }

  static camino(traza, destino) {
    const ruta = [];
    for (let v = destino; v !== -1; v = traza.padre[v]) ruta.unshift(v);
    return ruta;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { Motor, cargarCatalogo, similitud, normalizar, PUNTAJE_MAXIMO };
}
