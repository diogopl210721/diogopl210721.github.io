import { vazaoDe } from './Pecas3D.jsx';
import { segLen, famDe, uid, zonasPressao } from './geometry.js';
import { FAMILIAS } from './rules.js';

// ───────── central sugerida pela vazão (vaporização natural) ─────────
const VAP = [['B100', 2.5, 'v'], ['B190', 4, 'v'], ['B500', 7, 'h'], ['B1000', 11, 'h'], ['B2000', 22, 'h'], ['B4000', 44, 'v']];
export function sugerirCentral(kgh) {
  if (!kgh) return null;
  for (const [t, v, o] of VAP) for (let q = 1; q <= 4; q++) if (q * v >= kgh) return { tanque: t, qtd: q, orient: o, vap: 0, vapCap: 250, cap: q * v, regulagem: 'A', laterais: 'alvenaria', filtro: false, bloqueador: false };
  // acima da vaporização natural: tanques + vaporizador(es)
  const caps = [150, 250, 500];
  const vapCap = caps.find((c) => c * 2 >= kgh) || 500;
  const vap = Math.max(1, Math.ceil(kgh / vapCap));
  return { tanque: 'B4000', qtd: 2, orient: 'v', vap, vapCap, cap: vap * vapCap, regulagem: 'A', laterais: 'alvenaria', filtro: true, bloqueador: true };
}

// ───────── diâmetro interno aproximado (mm) ─────────
const POL = { '1/2"': 15.8, '3/4"': 20.9, '1"': 26.6, '1 1/4"': 35.1, '1 1/2"': 40.9, '2"': 52.5, '2 1/2"': 62.7, '3"': 77.9, '4"': 102.3 };
const MC = { 16: 12, 20: 16, 26: 20, 32: 26, 40: 33, 50: 42, 63: 54 };
const CU = { 15: 13.4, 22: 20.2, 28: 26.2, 35: 32.8, 42: 39.8, 54: 51.6, 66: 64.3, 79: 76.4 };
export function diInterno(fam, d) {
  const k = String(d).trim();
  if (POL[k] || POL[k + '"']) return POL[k] || POL[k + '"'];
  const n = parseFloat(k);
  if (fam === 'multicamada') return MC[n] || n * 0.8;
  if (fam === 'cobre') return CU[n] || n * 0.92;
  if (fam === 'pead') return n * 0.818;
  return n * 0.8;
}

// ───────── perda de carga por trecho (NBR 15526 — fórmulas de Pole/Renouard) ─────────
// Q em m³/h (GLP vapor = 2,314 kg/m³, padrão Paraná), D em mm, L em m, S = 1,8 (densidade relativa do GLP)
const S = 1.8;
export function perdaCarga(model, dados) {
  const media = /m[ée]dia|alta|1,5|3,0/i.test(dados.pressao || '') || (!dados.pressao && Object.values(model.centrais || {}).some((c) => (c.regulagem || 'A') !== 'A'));
  const P0 = Number(dados.pIni) || (media ? 150 : 2.8); // kPa manométrica na saída da central
  const limite = Number(dados.perdaMax) || (media ? P0 * 0.3 : P0 * 0.1);
  // cada trecho calcula na pressão da sua zona: depois de regulador de 2º estágio (ou pressão fixada no trecho) a perda recomeça em 280 mmca com limite de 10%
  let ZP = null; try { ZP = zonasPressao(model, dados); } catch { /* */ }
  const zonaDe = (s) => {
    const z = ZP?.zona?.[s.id];
    if (!z) return { z: 'raiz', media, P0, lim: limite };
    const m = z !== '280 mmca', p0 = z === (ZP.pRede || '') && Number(dados.pIni) ? Number(dados.pIni) : z === '280 mmca' ? 2.8 : z.startsWith('3,0') ? 300 : 150;
    return { z, media: m, P0: p0, lim: z === (ZP.pRede || '') && Number(dados.perdaMax) ? Number(dados.perdaMax) : (m ? p0 * 0.3 : p0 * 0.1) };
  };
  const adj = {};
  for (const id in model.nodes) adj[id] = [];
  // fase líquida não entra no cálculo de vapor (Pole/Renouard)
  for (const s of Object.values(model.segs)) { if (/liquida/i.test(s.f || '')) continue; adj[s.a]?.push([s, s.b]); adj[s.b]?.push([s, s.a]); }
  const centrais = Object.values(model.centrais || {}).map((c) => c.node).filter((id) => adj[id]?.length);
  const inicios = Object.keys(model.nodes).filter((id) => model.nodes[id].tipo === 'inicio' && adj[id]?.length);
  // cada central (e cada início) é uma raiz: todas as redes são calculadas
  const raizes = [...new Set([...centrais, ...inicios])];
  if (!raizes.length) { const r0 = Object.keys(adj).find((id) => adj[id].length === 1); if (r0) raizes.push(r0); }
  const raiz = raizes[0];
  if (!raiz) return { trechos: [], pontos: [], limite, P0, media };
  const trechos = [], pontos = [], visto = new Set(raizes);
  const desce = (id) => { // retorna vazão kg/h a jusante do nó
    const n = model.nodes[id];
    let q = n.tipo === 'ponto' && n.aparelho ? vazaoDe(n) : 0;
    for (const [s, o] of adj[id]) {
      if (visto.has(o)) continue;
      visto.add(o);
      const qa = desce(o);
      trechos.push({ s, de: id, para: o, kgh: qa });
      q += qa;
    }
    return q;
  };
  let qTotal = 0;
  const porNo = {};
  const blocos = [];
  for (const r of raizes) { const ini = trechos.length; qTotal += desce(r); blocos.push(trechos.splice(ini).reverse()); porNo[r] = { pAcum: 0, P: null, z: null }; }
  // ordena da raiz para as pontas (pós-ordem invertida), rede por rede
  trechos.push(...blocos.flat());
  const fimZona = new Set();
  trechos.forEach((t, i) => {
    t.n = i + 1;
    const fam = famDe(t.s, dados);
    t.d = t.s.d; t.fam = fam; t.L = segLen(model, t.s) * (1 + (Number(dados.perda) || 0) / 100) * 1.2; // +20% p/ conexões
    t.di = diInterno(fam, t.s.d);
    const Q = t.kgh / 2.314; // m³/h (GLP Paraná: 2,314 kg/m³)
    const Z = zonaDe(t.s); t.zona = Z.z; t.lim = Z.lim; t.media = Z.media;
    let ant = porNo[t.de] || { pAcum: 0, P: null, z: null };
    if (ant.P == null || ant.z !== Z.z) {
      // fim da zona de cima (regulador): a perda acumulada até aqui também tem que caber no limite dela
      if (ant.z != null && !fimZona.has(t.de) && ant.lim) { fimZona.add(t.de); const nd0 = model.nodes[t.de]; pontos.push({ id: t.de, nome: 'Regulador', n: nd0, acum: ant.pAcum, P: ant.P, ok: ant.pAcum <= ant.lim, lim: ant.lim, media: ant.media, zona: ant.z, fimZona: true }); }
      t.inicioZona = ant.z != null;
      ant = { pAcum: 0, P: Z.P0, z: Z.z };
    }
    const media = Z.media, limite = Z.lim;
    let dp;
    if (!media) dp = (2273 * S * t.L * Q ** 1.82) / t.di ** 4.82;
    else { const P1 = ant.P + 101.33; const P2q = P1 * P1 - (4.67e5 * S * t.L * Q ** 1.82) / t.di ** 4.82; dp = P2q > 0 ? P1 - Math.sqrt(P2q) : ant.P; }
    t.dp = dp; t.acum = ant.pAcum + dp;
    t.vel = Q > 0 ? (Q / 3600) / (Math.PI * (t.di / 2000) ** 2) * (101.33 / (Math.max(ant.P, 0) + 101.33)) : 0;
    t.ok = t.vel <= 20 && !(t.acum > limite && dp > limite * 0.25);
    porNo[t.para] = { pAcum: t.acum, P: ant.P - dp, z: Z.z, lim: limite, media };
    const nd = model.nodes[t.para];
    if (nd.tipo === 'ponto') pontos.push({ id: t.para, nome: nd.aparelho ? null : 'Ponto', aparelho: nd.aparelho, n: nd, acum: t.acum, P: Z.P0 - t.acum, ok: t.acum <= limite, lim: limite, media, zona: Z.z });
  });
  // o pior ponto é o que mais passa do limite da SUA zona
  const pp = pontos.slice().sort((a, b) => b.acum / b.lim - a.acum / a.lim)[0];
  if (pp) return { trechos, pontos, limite: pp.lim, P0: pp.media ? (pp.zona === 'raiz' ? P0 : pp.P + pp.acum) : 2.8, media: pp.media, qTotal, pior: pp.acum };
  return { trechos, pontos, limite, P0, media, qTotal, pior: 0 };
}

// ───────── dimensionamento automático da bitola ─────────
// Para cada trecho editável (rede nova, bitola não escolhida à mão), escolhe a menor bitola da família,
// nunca menor que a desenhada (dBase), que deixa a perda de carga até o pior ponto dentro do limite
// e a velocidade até 20 m/s. A bitola não aumenta no sentido do fluxo (pai >= filho).
export const bitolasDe = (fam) => Object.keys(FAMILIAS[fam]?.diametros || {}).sort((a, b) => diInterno(fam, a) - diInterno(fam, b));
const nD = (x) => String(x).replace(/["\s]/g, '');
const mesmoD = (a, b) => nD(a) === nD(b);
export function dimensionar(model, dados) {
  const vazio = { mudancas: [], antes: 0, depois: 0, limite: 0, atende: true, calculado: false };
  let pc0; try { pc0 = perdaCarga(model, dados); } catch { return vazio; }
  if (!pc0.trechos.length || !(pc0.qTotal > 0)) return { ...vazio, limite: pc0.limite };
  const m = JSON.parse(JSON.stringify({ nodes: model.nodes, segs: model.segs, centrais: model.centrais || {} }));
  const editavel = (sg) => !sg.existente && !sg.dForcado && bitolasDe(famDe(sg, dados)).length > 0; // escolhido à mão: só sobe se o cálculo exigir
  const idx = (sg) => bitolasDe(famDe(sg, dados)).findIndex((x) => mesmoD(x, sg.d));
  const setD = (sg, d) => { sg.d = /^\d+$/.test(String(d)) ? Number(d) : d; };
  for (const sg of Object.values(m.segs)) if (editavel(sg) && !sg.dManual) setD(sg, sg.dBase ?? sg.d);
  const podeSubir = (sg) => { const L = bitolasDe(famDe(sg, dados)), i = idx(sg); return i >= 0 && i < L.length - 1; };
  const subir = (sg) => { const L = bitolasDe(famDe(sg, dados)), i = idx(sg); if (i < 0 || i >= L.length - 1) return false; setD(sg, L[i + 1]); return true; };
  let pc = pc0;
  for (let it = 0; it < 150; it++) {
    pc = perdaCarga(m, dados);
    let alvo = pc.trechos.find((t) => t.vel > 20 && editavel(t.s) && podeSubir(t.s))?.s;
    if (!alvo && pc.pior > pc.limite && pc.pontos.length) {
      const porPara = Object.fromEntries(pc.trechos.map((t) => [t.para, t]));
      const fora = pc.pontos.filter((p) => p.acum > p.lim).sort((a, b) => b.acum / b.lim - a.acum / a.lim);
      for (const pt of fora) {
        const cam = []; let id = pt.id, g = 0;
        while (porPara[id] && g++ < 500) { const t = porPara[id]; cam.push(t); if (t.inicioZona) break; id = t.de; }
        const c = cam.filter((t) => editavel(t.s) && podeSubir(t.s)).sort((a, b) => b.dp - a.dp)[0];
        if (c) { alvo = c.s; break; }
      }
    }
    if (!alvo || !subir(alvo)) break;
  }
  // a bitola não aumenta no sentido do fluxo: o trecho de cima fica pelo menos igual ao de baixo
  for (let volta = 0; volta < 20; volta++) {
    let mudou = false;
    pc = perdaCarga(m, dados);
    const porPara = Object.fromEntries(pc.trechos.map((t) => [t.para, t]));
    for (const t of pc.trechos) {
      const pai = porPara[t.de];
      if (t.inicioZona || !pai || !editavel(pai.s) || famDe(pai.s, dados) !== famDe(t.s, dados)) continue; // depois do regulador é outra rede
      if (idx(pai.s) >= 0 && idx(t.s) > idx(pai.s)) { setD(pai.s, t.s.d); mudou = true; }
    }
    if (!mudou) break;
  }
  pc = perdaCarga(m, dados);
  const nPor = Object.fromEntries(pc.trechos.map((t) => [t.s.id, t]));
  const mudancas = Object.values(model.segs).filter((sg) => m.segs[sg.id] && !mesmoD(m.segs[sg.id].d, sg.d))
    .map((sg) => ({ id: sg.id, de: sg.d, para: m.segs[sg.id].d, fam: famDe(sg, dados), n: nPor[sg.id]?.n, kgh: nPor[sg.id]?.kgh || 0, sobe: bitolasDe(famDe(sg, dados)).indexOf(String(m.segs[sg.id].d)) > bitolasDe(famDe(sg, dados)).indexOf(String(sg.d)) }));
  return { mudancas, antes: pc0.pior, depois: pc.pior, limite: pc.limite, atende: pc.pior <= pc.limite && pc.trechos.every((t) => t.vel <= 20), calculado: true, qTotal: pc0.qTotal };
}
export function aplicarDimensionamento(m, mudancas) {
  for (const x of mudancas) {
    const sg = m.segs[x.id]; if (!sg) continue;
    if (sg.dBase == null) sg.dBase = sg.d;
    if (sg.dManual) { sg.dBase = sg.d; delete sg.dManual; }
    sg.d = x.para;
    if (String(sg.dBase) === String(sg.d)) { delete sg.dBase; delete sg.dAuto; } else sg.dAuto = true;
  }
  return mudancas.length;
}

// ───────── modelos de projeto prontos ─────────
const r2 = (v) => Math.round(v * 100) / 100;
function montar(pts, ligs, d) {
  const nodes = {}, segs = {}, ids = pts.map(() => uid());
  pts.forEach(([p, extra], i) => { nodes[ids[i]] = { p: p.map(r2), tipo: 'livre', nota: '', ...extra }; });
  for (const [a, b] of ligs) { const id = uid(); segs[id] = { id, a: ids[a], b: ids[b], d }; }
  return { nodes, segs };
}
const ap = (aparelho, more = {}) => ({ tipo: 'ponto', aparelho, flex: true, ...more });
export const MODELOS = [
  {
    id: 'restaurante', nome: 'Restaurante pequeno', desc: 'Fogão 6 bocas, chapa, fritadeira e forno',
    criar: (d) => montar([
      [[0, 0, 0.5], { tipo: 'inicio' }], [[6, 0, 0.5]], [[6, 0, 2.6]], [[6, 5, 2.6]], [[6, 5, 0.9], ap('fogao_ind', { bocas: 6, dupla: false })],
      [[8, 5, 2.6]], [[8, 5, 0.9], ap('chapa')], [[10, 5, 2.6]], [[10, 5, 0.9], ap('fritadeira')], [[12, 5, 2.6]], [[12, 5, 0.9], ap('forno')],
    ], [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [5, 6], [5, 7], [7, 8], [7, 9], [9, 10]], d),
  },
  {
    id: 'padaria', nome: 'Padaria', desc: '2 fornos de panificadora, fogão 4 bocas e chapa',
    criar: (d) => montar([
      [[0, 0, 0.5], { tipo: 'inicio' }], [[8, 0, 0.5]], [[8, 0, 2.8]], [[8, 4, 2.8]], [[8, 4, 1.2], ap('forno')],
      [[11, 4, 2.8]], [[11, 4, 1.2], ap('forno')], [[14, 4, 2.8]], [[14, 4, 0.9], ap('fogao_ind', { bocas: 4, dupla: true })], [[16, 4, 2.8]], [[16, 4, 0.9], ap('chapa')],
    ], [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [5, 6], [5, 7], [7, 8], [7, 9], [9, 10]], d),
  },
  {
    id: 'residencia', nome: 'Residência', desc: 'Cooktop e aquecedor de passagem',
    criar: (d) => montar([
      [[0, 0, 0.5], { tipo: 'inicio' }], [[5, 0, 0.5]], [[5, 0, 2.5]], [[5, 4, 2.5]], [[5, 4, 1.0], ap('cooktop')], [[9, 4, 2.5]], [[9, 4, 1.4], ap('aquecedor')],
    ], [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [5, 6]], d),
  },
  {
    id: 'industria', nome: 'Cozinha industrial', desc: 'Fogão 12 bocas duplo, 2 fritadeiras, broiler e polenteira',
    criar: (d) => montar([
      [[0, 0, 0.5], { tipo: 'inicio' }], [[10, 0, 0.5]], [[10, 0, 3]], [[10, 6, 3]], [[10, 6, 0.9], ap('fogao_ind', { bocas: 12, dupla: true })],
      [[13, 6, 3]], [[13, 6, 0.9], ap('fritadeira')], [[15, 6, 3]], [[15, 6, 0.9], ap('fritadeira')], [[17, 6, 3]], [[17, 6, 0.9], ap('broiler')], [[19, 6, 3]], [[19, 6, 0.9], ap('polenteira')],
    ], [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [5, 6], [5, 7], [7, 8], [7, 9], [9, 10], [9, 11], [11, 12]], d),
  },
];

// consumo (kg/h) dos equipamentos da rede ligada numa central; com uma central só, vale o total do projeto
export function consumoCentral(model, c, total) {
  const cs = Object.values(model.centrais || {});
  if (cs.length <= 1) return total;
  const viz = {};
  for (const s of Object.values(model.segs || {})) { if (/liquida/i.test(s.f || '')) continue; (viz[s.a] ||= []).push(s.b); (viz[s.b] ||= []).push(s.a); }
  const vis = new Set([c.node]), fila = [c.node]; let kg = 0;
  while (fila.length) { const id = fila.pop(); const n = model.nodes[id]; if (n?.tipo === 'ponto' && n.aparelho) kg += vazaoDe(n); for (const o of viz[id] || []) if (!vis.has(o) && !cs.some((x) => x.node === o)) { vis.add(o); fila.push(o); } }
  return kg;
}
