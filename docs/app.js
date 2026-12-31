// Webapp da classificacao LULC de Vieira do Minho.
// Le os ficheiros gerados por scripts/19_exportar_webapp.py (pasta data/).

const fmtInteiro = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 });
const fmtPct = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt2 = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt3 = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmtCoord = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 5, maximumFractionDigits: 5 });
const fmtData = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtDataCurta = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', timeZone: 'UTC' });

const F1_BAIXO = 0.7;
// Nomes curtos para as tabelas estreitas do painel da precisao.
const CURTO = { 'Mato/Veg. rasteira': 'Mato', 'Solo nu/pouca veg': 'Solo nu' };
const nomeCurto = (c) => CURTO[c.id] || c.nome;
const NODATA = 255;

const $ = (sel) => document.querySelector(sel);
const estado = $('#estado');

function mostrarEstado(texto, erro = false) {
  estado.textContent = texto;
  estado.classList.toggle('erro', erro);
}

function escapar(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function coordenadas(latlng) {
  const lat = `${fmtCoord.format(Math.abs(latlng.lat))}° ${latlng.lat >= 0 ? 'N' : 'S'}`;
  const lng = `${fmtCoord.format(Math.abs(latlng.lng))}° ${latlng.lng >= 0 ? 'E' : 'O'}`;
  return `${lat}, ${lng}`;
}

// ---------- Estado no URL ----------
const params = new URLSearchParams(location.hash.slice(1));
const inicial = {
  fundo: ['sat', 's2', 'mapa'].includes(params.get('fundo')) ? params.get('fundo') : 'sat',
  opacidade: params.has('op') ? Math.min(100, Math.max(0, Number(params.get('op')) || 0)) : 85,
  cortina: params.get('cortina') === '1',
  rtk: params.get('rtk') !== '0',
  sig: params.get('sig') === '1',
  nomes: params.get('nomes') !== '0',
  classe: params.get('classe'),
  precisao: params.has('prec') ? params.get('prec') === '1' : window.matchMedia('(min-width: 1181px)').matches,
  vista: params.has('lat') && params.has('lng') && params.has('z')
    ? { lat: Number(params.get('lat')), lng: Number(params.get('lng')), z: Number(params.get('z')) }
    : null,
};

let mapa;
const estadoApp = { ...inicial, fracCortina: 0.5 };

function gravarUrl() {
  if (!mapa) return;
  const c = mapa.getCenter();
  const p = new URLSearchParams({
    lat: c.lat.toFixed(5), lng: c.lng.toFixed(5), z: String(Math.round(mapa.getZoom() * 4) / 4),
    fundo: estadoApp.fundo, op: String(estadoApp.opacidade),
  });
  if (estadoApp.cortina) p.set('cortina', '1');
  if (!estadoApp.rtk) p.set('rtk', '0');
  if (estadoApp.sig) p.set('sig', '1');
  if (!estadoApp.nomes) p.set('nomes', '0');
  if (estadoApp.classe) p.set('classe', estadoApp.classe);
  p.set('prec', estadoApp.precisao ? '1' : '0');
  history.replaceState(null, '', `#${p}`);
}

// ---------- Arranque ----------
async function carregarJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function carregarImagem(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

async function iniciar() {
  let dados, limite, pontos, imgLulc;
  try {
    [dados, limite, pontos, imgLulc] = await Promise.all([
      carregarJson('data/dados.json'),
      carregarJson('data/limite.geojson'),
      carregarJson('data/pontos.geojson'),
      carregarImagem('data/lulc.png'),
    ]);
  } catch (e) {
    console.error(e);
    mostrarEstado('Não foi possível carregar os dados do mapa. Recarrega a página para tentar de novo.', true);
    return;
  }

  const classes = dados.classes;
  const porCodigo = new Map(classes.map((c) => [c.codigo, c]));
  const porId = new Map(classes.map((c) => [c.id, c]));
  if (estadoApp.classe && !porId.has(estadoApp.classe)) estadoApp.classe = null;

  const raster = descodificar(imgLulc, classes);

  criarMapa(dados, limite);
  const camadaLulc = criarCamadaClassificacao(dados, raster);
  criarPontos(pontos, porId, dados);
  criarLegenda(dados, porId, raster, camadaLulc);
  criarPrecisao(dados, porId);
  criarMetodo(dados);
  ligarControlos(camadaLulc);
  ligarLeitura(dados, raster, porCodigo);
  ligarPainelPrecisao();
  ligarSobre();
  ligarFolha();

  mostrarEstado('');
  gravarUrl();
}

// Le a cor de cada pixel do PNG e converte em codigo de classe.
function descodificar(img, classes) {
  const largura = img.naturalWidth;
  const altura = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, largura, altura);

  const paleta = classes.map((c) => ({
    codigo: c.codigo,
    r: parseInt(c.cor.slice(1, 3), 16), g: parseInt(c.cor.slice(3, 5), 16), b: parseInt(c.cor.slice(5, 7), 16),
  }));
  const cache = new Map();
  const maisProxima = (r, g, b) => {
    const chave = (r << 16) | (g << 8) | b;
    let cod = cache.get(chave);
    if (cod === undefined) {
      let melhor = Infinity;
      for (const p of paleta) {
        const d = (p.r - r) ** 2 + (p.g - g) ** 2 + (p.b - b) ** 2;
        if (d < melhor) { melhor = d; cod = p.codigo; }
      }
      cache.set(chave, cod);
    }
    return cod;
  };

  const codigos = new Uint8Array(largura * altura).fill(NODATA);
  const d = rgba.data;
  for (let i = 0, j = 0; i < codigos.length; i++, j += 4) {
    if (d[j + 3] > 127) codigos[i] = maisProxima(d[j], d[j + 1], d[j + 2]);
  }
  return { largura, altura, codigos, rgba, canvas, ctx };
}

// ---------- Mapa ----------
let fundos;
let camadaS2;
let camadaNomes;

function criarMapa(dados, limite) {
  mapa = L.map('mapa', { minZoom: 10, maxZoom: 18, zoomSnap: 0.25, zoomDelta: 0.5, maxBoundsViscosity: 1, attributionControl: true });
  mapa.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

  for (const [nome, z] of [['s2', 250], ['lulc', 350], ['limite', 380], ['nomes', 450], ['pontos', 620]]) {
    mapa.createPane(nome).style.zIndex = z;
  }
  mapa.getPane('nomes').style.pointerEvents = 'none';

  fundos = {
    sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 18, attribution: 'Imagem de satélite: Esri, Maxar, Earthstar Geographics',
    }),
    claro: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 18, maxNativeZoom: 16, attribution: 'Mapa de fundo: Esri, HERE, Garmin, &copy; contribuidores do OpenStreetMap',
    }),
  };
  camadaNomes = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
    pane: 'nomes', maxZoom: 18, attribution: 'Nomes: Esri',
  });
  camadaS2 = L.imageOverlay('data/s2_rgb.webp', dados.limites_imagem, {
    pane: 's2', className: 's2-img', interactive: false,
    attribution: 'Contém dados Copernicus Sentinel-2 modificados (2025)',
  });

  const contorno = L.geoJSON(limite, {
    pane: 'limite', interactive: false,
    style: { color: '#16201d', weight: 1.6, fill: false, opacity: 0.9 },
  }).addTo(mapa);

  // O mapa fica preso ao concelho: nao se afasta mais do que o necessario
  // para o ver inteiro, nem se arrasta para longe dele.
  const limiteConcelho = contorno.getBounds();
  const margens = () => {
    const folha = window.matchMedia('(max-width: 760px)').matches ? $('#painel').offsetHeight : 0;
    return { paddingTopLeft: [16, 16], paddingBottomRight: [16, 16 + folha] };
  };
  const prender = () => {
    const m = margens();
    const zoomMinimo = mapa.getBoundsZoom(limiteConcelho, false, L.point(m.paddingTopLeft).add(m.paddingBottomRight));
    mapa.setMinZoom(Math.max(9, zoomMinimo));
    // A folha inferior do telemovel tapa o fundo do mapa: o limite alarga-se
    // para sul o suficiente para o concelho poder ficar acima dela.
    const caixa = limiteConcelho.pad(0.15);
    const folha = m.paddingBottomRight[1] - 16;
    if (folha > 0) {
      const altura = caixa.getNorth() - caixa.getSouth();
      caixa.extend([caixa.getSouth() - altura * folha / Math.max(1, mapa.getSize().y - folha), caixa.getWest()]);
    }
    mapa.setMaxBounds(caixa);
  };
  prender();
  if (estadoApp.vista) mapa.setView([estadoApp.vista.lat, estadoApp.vista.lng], estadoApp.vista.z);
  else mapa.fitBounds(limiteConcelho, margens());
  mapa.on('resize', prender);

  L.control.scale({ imperial: false, position: 'bottomright', maxWidth: 120 }).addTo(mapa);
  aplicarFundo();
  if (estadoApp.nomes) camadaNomes.addTo(mapa);
  mapa.on('moveend', gravarUrl);
}

function aplicarFundo() {
  const f = estadoApp.fundo;
  if (f === 'sat') { fundos.sat.addTo(mapa); fundos.claro.remove(); camadaS2.remove(); }
  if (f === 's2') { fundos.claro.addTo(mapa); fundos.sat.remove(); camadaS2.addTo(mapa); }
  if (f === 'mapa') { fundos.claro.addTo(mapa); fundos.sat.remove(); camadaS2.remove(); }
}

function criarCamadaClassificacao(dados, raster) {
  const camada = L.imageOverlay('data/lulc.png', dados.limites_imagem, {
    pane: 'lulc', className: 'classificacao-img', interactive: false, opacity: estadoApp.opacidade / 100,
  }).addTo(mapa);

  let urlAtual = null;
  camada.isolar = (codigo) => {
    if (urlAtual) { URL.revokeObjectURL(urlAtual); urlAtual = null; }
    if (codigo === null) { camada.setUrl('data/lulc.png'); return; }
    mostrarEstado('A preparar a classe…');
    const saida = raster.ctx.createImageData(raster.largura, raster.altura);
    const o = saida.data;
    const d = raster.rgba.data;
    const c = raster.codigos;
    // O resto do concelho fica com um veu que contrasta com a cor da classe:
    // claro para classes escuras (Coniferas, Urbano), escuro para as claras.
    const cor = dados.classes.find((k) => k.codigo === codigo).cor;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255);
    const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const veu = luminancia < 0.35 ? [255, 255, 255, 150] : [20, 24, 22, 150];
    for (let i = 0, j = 0; i < c.length; i++, j += 4) {
      if (c[i] === codigo) { o[j] = d[j]; o[j + 1] = d[j + 1]; o[j + 2] = d[j + 2]; o[j + 3] = 255; }
      else if (c[i] !== NODATA) { o[j] = veu[0]; o[j + 1] = veu[1]; o[j + 2] = veu[2]; o[j + 3] = veu[3]; }
    }
    const tela = document.createElement('canvas');
    tela.width = raster.largura;
    tela.height = raster.altura;
    tela.getContext('2d').putImageData(saida, 0, 0);
    tela.toBlob((blob) => {
      urlAtual = URL.createObjectURL(blob);
      camada.setUrl(urlAtual);
      mostrarEstado('');
    }, 'image/png');
  };
  return camada;
}

// ---------- Cortina ----------
const barra = $('#cortina-barra');

function aplicarCortina() {
  const pane = mapa.getPane('lulc');
  barra.hidden = !estadoApp.cortina;
  if (!estadoApp.cortina) { pane.style.clip = ''; return; }
  const tamanho = mapa.getSize();
  const nw = mapa.containerPointToLayerPoint([0, 0]);
  const se = mapa.containerPointToLayerPoint(tamanho);
  const x = nw.x + tamanho.x * estadoApp.fracCortina;
  pane.style.clip = `rect(${nw.y}px, ${x}px, ${se.y}px, ${nw.x}px)`;
  barra.style.left = `${estadoApp.fracCortina * 100}%`;
  barra.setAttribute('aria-valuenow', String(Math.round(estadoApp.fracCortina * 100)));
}

function ligarCortina() {
  mapa.on('move zoom resize viewreset', aplicarCortina);
  const definir = (frac) => {
    estadoApp.fracCortina = Math.min(0.98, Math.max(0.02, frac));
    aplicarCortina();
  };
  barra.addEventListener('pointerdown', (e) => {
    barra.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  barra.addEventListener('pointermove', (e) => {
    if (!barra.hasPointerCapture(e.pointerId)) return;
    const r = mapa.getContainer().getBoundingClientRect();
    definir((e.clientX - r.left) / r.width);
  });
  barra.addEventListener('keydown', (e) => {
    const passo = { ArrowLeft: -0.02, ArrowRight: 0.02, PageDown: -0.1, PageUp: 0.1 }[e.key];
    if (passo) { definir(estadoApp.fracCortina + passo); e.preventDefault(); }
    if (e.key === 'Home') { definir(0); e.preventDefault(); }
    if (e.key === 'End') { definir(1); e.preventDefault(); }
  });
  aplicarCortina();
}

// ---------- Pontos ----------
const camadasPontos = {};

function criarPontos(geojson, porId, dados) {
  camadasPontos.rtk = L.layerGroup();
  camadasPontos.sig = L.layerGroup();

  for (const f of geojson.features) {
    const p = f.properties;
    const [lng, lat] = f.geometry.coordinates;
    const estilo = p.rtk
      ? { radius: 4.5, color: '#111', weight: 1.5, fillColor: '#fff', fillOpacity: 1 }
      : { radius: 3.5, color: '#fff', weight: 1, fillColor: '#111', fillOpacity: 1 };
    const m = L.circleMarker([lat, lng], { ...estilo, pane: 'pontos', bubblingMouseEvents: false });
    m.bindPopup(() => popupPonto(p, porId, L.latLng(lat, lng)), { maxWidth: 280 });
    (p.rtk ? camadasPontos.rtk : camadasPontos.sig).addLayer(m);
  }

  // Pontos mais pequenos com o mapa afastado, para nao taparem a classificacao.
  const ajustarRaio = () => {
    const z = mapa.getZoom();
    const [rtk, sig] = z <= 11 ? [2.5, 2] : z <= 13 ? [3.5, 2.8] : [4.5, 3.5];
    camadasPontos.rtk.eachLayer((m) => m.setRadius(rtk));
    camadasPontos.sig.eachLayer((m) => m.setRadius(sig));
  };
  mapa.on('zoomend', ajustarRaio);
  ajustarRaio();

  $('#n-rtk').textContent = fmtInteiro.format(dados.pontos.rtk);
  $('#n-sig').textContent = fmtInteiro.format(dados.pontos.sig);
  if (estadoApp.rtk) camadasPontos.rtk.addTo(mapa);
  if (estadoApp.sig) camadasPontos.sig.addTo(mapa);
}

function popupPonto(p, porId, latlng) {
  const c = porId.get(p.classe);
  const prev = porId.get(p.previsao);
  const origem = p.rtk
    ? `Levantado no terreno com GNSS RTK${p.data ? ` a ${fmtData.format(new Date(p.data))}` : ''}`
    : 'Marcado à mão no SIG';
  const especie = p.especie ? `<p class="popup-linha"><em>${escapar(p.especie)}</em></p>` : '';
  const previsao = prev
    ? `<p class="popup-linha">Previsão sem ver o ponto: <strong>${escapar(prev.nome)}</strong>
       <span class="${prev.id === c.id ? 'acertou' : 'falhou'}">(${prev.id === c.id ? 'certa' : 'errada'})</span></p>`
    : '';
  return `<div class="popup-titulo"><span class="amostra" style="background:${c.cor}"></span>${escapar(c.nome)}</div>
    ${especie}
    <p class="popup-linha">${origem}</p>
    ${previsao}
    <p class="popup-coord">${coordenadas(latlng)}</p>`;
}

// ---------- Legenda (classes, areas e F1) ----------
let itensLegenda = new Map();

function criarLegenda(dados, porId, raster, camadaLulc) {
  const lista = $('#legenda');
  const ordenadas = [...dados.classes].sort((a, b) => b.area_ha - a.area_ha);
  const maxPct = Math.max(...ordenadas.map((c) => c.area_pct));

  for (const c of ordenadas) {
    const li = document.createElement('li');
    li.dataset.codigo = c.codigo;
    const baixo = c.f1 < F1_BAIXO;
    li.innerHTML = `<button type="button" aria-pressed="false"
        aria-label="${escapar(c.nome)}: ${fmtInteiro.format(c.area_ha)} hectares, ${fmtPct.format(c.area_pct)}% do concelho, F1 ${fmt2.format(c.f1)}. Destacar esta classe no mapa."
        title="${escapar(c.descricao)}">
      <span class="nome"><span class="amostra" style="background:${c.cor}"></span><span>${escapar(c.nome)}</span></span>
      <span class="area">
        <span class="area-texto">${fmtInteiro.format(c.area_ha)} ha <small>${fmtPct.format(c.area_pct)}%</small></span>
        <span class="barra"><span style="width:${(100 * c.area_pct / maxPct).toFixed(1)}%"></span></span>
      </span>
      <span class="f1${baixo ? ' baixo' : ''}">${fmt2.format(c.f1)}</span>
    </button>`;
    li.querySelector('button').addEventListener('click', () => {
      estadoApp.classe = estadoApp.classe === c.id ? null : c.id;
      aplicarIsolamento(porId, camadaLulc);
      gravarUrl();
    });
    lista.appendChild(li);
    itensLegenda.set(c.codigo, li);
  }
  $('#total-area').textContent = `Área classificada: ${fmtInteiro.format(dados.area_total_ha)} ha. As áreas são contadas no raster original de 10 m. F1 abaixo de ${fmt2.format(F1_BAIXO)} a vermelho.`;
  if (estadoApp.classe) aplicarIsolamento(porId, camadaLulc);
}

function aplicarIsolamento(porId, camadaLulc) {
  const c = estadoApp.classe ? porId.get(estadoApp.classe) : null;
  $('#legenda').classList.toggle('com-isolada', Boolean(c));
  for (const [codigo, li] of itensLegenda) {
    const ativa = c && c.codigo === codigo;
    li.classList.toggle('isolada', Boolean(ativa));
    li.querySelector('button').setAttribute('aria-pressed', String(Boolean(ativa)));
  }
  camadaLulc.isolar(c ? c.codigo : null);
}

// ---------- Leitura sob o cursor e clique ----------
function codigoEm(latlng, dados, raster) {
  const g = dados.grelha_3857;
  const p = L.CRS.EPSG3857.project(latlng);
  const col = Math.floor((p.x - g.x0) / g.dx);
  const lin = Math.floor((g.y0 - p.y) / g.dy);
  if (col < 0 || lin < 0 || col >= raster.largura || lin >= raster.altura) return NODATA;
  return raster.codigos[lin * raster.largura + col];
}

function ligarLeitura(dados, raster, porCodigo) {
  const leitura = $('#leitura');
  let pendente = null;
  let ultimo = null;

  const destacar = (codigo) => {
    if (codigo === ultimo) return;
    if (ultimo !== null && itensLegenda.has(ultimo)) itensLegenda.get(ultimo).classList.remove('sob-cursor');
    if (codigo !== null && itensLegenda.has(codigo)) itensLegenda.get(codigo).classList.add('sob-cursor');
    ultimo = codigo;
  };

  mapa.on('mousemove', (e) => {
    pendente = e.latlng;
    requestAnimationFrame(() => {
      if (!pendente) return;
      const latlng = pendente;
      pendente = null;
      const codigo = codigoEm(latlng, dados, raster);
      const c = porCodigo.get(codigo);
      if (!c) { leitura.hidden = true; destacar(null); return; }
      leitura.innerHTML = `<span class="amostra" style="background:${c.cor}"></span><strong>${escapar(c.nome)}</strong>
        <span>F1 ${fmt2.format(c.f1)}</span><span class="coord">${coordenadas(latlng)}</span>`;
      leitura.hidden = false;
      destacar(codigo);
    });
  });
  mapa.on('mouseout', () => { pendente = null; leitura.hidden = true; destacar(null); });

  mapa.on('click', (e) => {
    const c = porCodigo.get(codigoEm(e.latlng, dados, raster));
    if (!c) return;
    L.popup({ maxWidth: 280 })
      .setLatLng(e.latlng)
      .setContent(`<div class="popup-titulo"><span class="amostra" style="background:${c.cor}"></span>${escapar(c.nome)}</div>
        <p class="popup-linha">${escapar(c.descricao)}</p>
        <p class="popup-linha">F1 desta classe na avaliação independente: <strong>${fmt2.format(c.f1)}</strong></p>
        <p class="popup-linha">Ocupa ${fmtInteiro.format(c.area_ha)} ha, ${fmtPct.format(c.area_pct)}% do concelho</p>
        <p class="popup-coord">${coordenadas(e.latlng)}</p>`)
      .openOn(mapa);
  });
}

// ---------- Precisao ----------
function criarPrecisao(dados, porId) {
  const m = dados.metricas;
  const f = dados.metricas_mapa_final;
  const linha = (rotulo, x, classe = '') => `<tr class="${classe}"><th scope="row">${rotulo}</th>
    <td>${fmtPct.format(100 * x.acuracia)}%</td><td>${fmt3.format(x.kappa)}</td><td>${fmt3.format(x.f1_macro)}</td></tr>`;
  $('#metricas').innerHTML = linha('Modelo', m) + linha('Mapa final', f, 'final');
  const errou = f.pontos_piorados === f.pontos_afetados ? (f.pontos_afetados === 2 ? 'errou nos dois' : 'errou em todos')
    : `acertou em ${f.pontos_melhorados} e errou em ${f.pontos_piorados}`;
  $('#nota-pos').textContent = `${fmtInteiro.format(dados.pontos.total)} pontos, cada um previsto por um modelo que nunca o viu. `
    + 'O mapa final inclui as correções da água e dos caminhos.';
  $('#sobre-pos').textContent = `As correções mudam ${fmtPct.format(f.pixeis_alterados_pct)}% dos pixeis (${fmtInteiro.format(f.area_alterada_ha)} ha), quase todos para Urbano. `
    + `Só ${f.pontos_afetados} pontos caem em pixeis corrigidos, e a correção ${errou}. `
    + 'Quase não há pontos em caminhos, por isso o ganho dessa correção fica por medir.';

  const porF1 = [...dados.classes].sort((a, b) => b.f1 - a.f1);
  $('#tabela-classes').innerHTML = porF1.map((c) => `<tr>
      <td title="${escapar(c.nome)}">${escapar(nomeCurto(c))}</td><td>${fmt2.format(c.precisao)}</td><td>${fmt2.format(c.sensibilidade)}</td>
      <td class="${c.f1 < F1_BAIXO ? 'baixo' : ''}">${fmt2.format(c.f1)}</td><td>${fmtInteiro.format(c.pontos)}</td></tr>`).join('');

  const ids = dados.matriz.classes;
  const nomes = ids.map((id) => porId.get(id).nome);
  const abrev = nomes.map((n) => n.slice(0, 3));
  let html = `<thead><tr><th scope="col"><span class="visualmente-oculto">Registada \\ prevista</span></th>${
    abrev.map((a, i) => `<th scope="col" title="${escapar(nomes[i])}"><abbr title="${escapar(nomes[i])}">${escapar(a)}</abbr></th>`).join('')}</tr></thead><tbody>`;
  dados.matriz.valores.forEach((linha, i) => {
    const total = linha.reduce((s, v) => s + v, 0);
    html += `<tr><th scope="row" title="${escapar(nomes[i])}">${escapar(nomeCurto(porId.get(ids[i])))}</th>`;
    linha.forEach((v, j) => {
      const frac = total ? v / total : 0;
      const fundo = v ? `background:rgba(22,64,96,${(0.08 + 0.92 * frac).toFixed(3)});` : '';
      const cor = frac > 0.45 ? 'color:#fff;' : '';
      const classes = [i === j ? 'diagonal' : '', v ? '' : 'vazio'].join(' ').trim();
      html += `<td class="${classes}" style="${fundo}${cor}" title="${escapar(nomes[i])} prevista como ${escapar(nomes[j])}: ${v} de ${total} pontos (${fmtPct.format(100 * frac)}%)">${v}</td>`;
    });
    html += '</tr>';
  });
  $('#matriz').innerHTML = `${html}</tbody>`;
}

// ---------- Metodo ----------
function criarMetodo(dados) {
  const p = dados.pontos;
  const d1 = fmtDataCurta.format(new Date(p.primeiro_dia));
  const d2 = fmtData.format(new Date(p.ultimo_dia));
  $('#metodo-treino').textContent =
    `O modelo aprendeu com ${fmtInteiro.format(p.total)} pontos. ${fmtInteiro.format(p.rtk)} foram levantados no terreno com GNSS RTK, `
    + `em ${p.dias_campo} dias de campo entre ${d1} e ${d2}. Os outros ${fmtInteiro.format(p.sig)} foram marcados à mão no SIG, `
    + `incluindo todos os de Água e de Rocha. Juntam-se ${fmtInteiro.format(dados.poligonos)} polígonos desenhados sobre o ortofoto, `
    + `com até 10 pixeis de cada (${fmtInteiro.format(dados.pixeis_poligonos)} no total).`;
}

// ---------- Controlos ----------
function ligarControlos(camadaLulc) {
  for (const r of document.querySelectorAll('input[name="fundo"]')) {
    r.checked = r.value === estadoApp.fundo;
    r.addEventListener('change', () => { estadoApp.fundo = r.value; aplicarFundo(); gravarUrl(); });
  }

  const op = $('#opacidade');
  const opValor = $('#opacidade-valor');
  op.value = estadoApp.opacidade;
  opValor.textContent = `${estadoApp.opacidade}%`;
  op.addEventListener('input', () => {
    estadoApp.opacidade = Number(op.value);
    opValor.textContent = `${op.value}%`;
    camadaLulc.setOpacity(estadoApp.opacidade / 100);
  });
  op.addEventListener('change', gravarUrl);

  const cortina = $('#cortina');
  cortina.checked = estadoApp.cortina;
  cortina.addEventListener('change', () => { estadoApp.cortina = cortina.checked; aplicarCortina(); gravarUrl(); });
  ligarCortina();

  for (const [id, chave] of [['#pontos-rtk', 'rtk'], ['#pontos-sig', 'sig']]) {
    const caixa = $(id);
    caixa.checked = estadoApp[chave];
    caixa.addEventListener('change', () => {
      estadoApp[chave] = caixa.checked;
      if (caixa.checked) camadasPontos[chave].addTo(mapa); else camadasPontos[chave].remove();
      gravarUrl();
    });
  }

  const nomes = $('#nomes');
  nomes.checked = estadoApp.nomes;
  nomes.addEventListener('change', () => {
    estadoApp.nomes = nomes.checked;
    if (nomes.checked) camadaNomes.addTo(mapa); else camadaNomes.remove();
    gravarUrl();
  });
}

function ligarPainelPrecisao() {
  const painel = $('#painel-precisao');
  const abrir = $('#abrir-precisao');
  const aplicar = (foco) => {
    painel.hidden = !estadoApp.precisao;
    abrir.hidden = estadoApp.precisao;
    abrir.setAttribute('aria-expanded', String(estadoApp.precisao));
    mapa.invalidateSize();
    aplicarCortina();
    if (foco) (estadoApp.precisao ? $('#fechar-precisao') : abrir).focus();
    gravarUrl();
  };
  abrir.addEventListener('click', () => { estadoApp.precisao = true; aplicar(true); });
  $('#fechar-precisao').addEventListener('click', () => { estadoApp.precisao = false; aplicar(true); });
  aplicar(false);
}

function ligarSobre() {
  const dialogo = $('#sobre');
  const abrir = (seccao) => {
    if (!dialogo.open) dialogo.showModal();
    const alvo = seccao ? document.getElementById(seccao) : null;
    dialogo.querySelector('.sobre-corpo').scrollTop = 0;
    if (alvo) alvo.scrollIntoView({ block: 'start' });
  };
  $('#abrir-sobre').addEventListener('click', () => abrir(null));
  for (const b of document.querySelectorAll('[data-abrir-sobre]')) {
    b.addEventListener('click', () => abrir(b.dataset.abrirSobre));
  }
  $('#fechar-sobre').addEventListener('click', () => dialogo.close());
  // Clique fora da caixa (no fundo escurecido) fecha
  dialogo.addEventListener('click', (e) => { if (e.target === dialogo) dialogo.close(); });
  // O indice navega dentro do dialogo sem mexer no endereco (que guarda a vista do mapa)
  for (const a of dialogo.querySelectorAll('.sobre-indice a')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById(a.getAttribute('href').slice(1)).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
}

function ligarFolha() {
  const pega = document.querySelector('.pega');
  const painel = $('#painel');
  pega.addEventListener('click', () => {
    const expandido = painel.classList.toggle('expandido');
    pega.setAttribute('aria-expanded', String(expandido));
    pega.setAttribute('aria-label', expandido ? 'Recolher painel' : 'Expandir painel');
  });
}

iniciar();
