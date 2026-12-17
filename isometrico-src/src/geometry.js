import { FAMILIAS, reducaoCod, transicao, ehTransicao, MC_MACHO, MC_FEMEA } from './rules.js';
import CATALOGO from './catalog.json';
import { vazaoDe } from './Pecas3D.jsx';

// Eixos: +X desce para a direita, +Y desce para a esquerda, +Z sobe.
export const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
export const DIRS = {
  '+x': [1, 0, 0], '-x': [-1, 0, 0],
  '+y': [0, 1, 0], '-y': [0, -1, 0],
  '+z': [0, 0, 1], '-z': [0, 0, -1],
};
export function proj([x, y, z]) {
  return [(x - y) * C30, (x + y) * S30 - z];
}
// direção de tela (unitária) de cada eixo
export const SCREEN_DIR = Object.fromEntries(Object.entries(DIRS).map(([k, v]) => [k, proj(v)]));

export function snapDir(dx, dy) {
  let best = null, bestDot = -Infinity;
  const len = Math.hypot(dx, dy) || 1;
  for (const [k, [sx, sy]] of Object.entries(SCREEN_DIR)) {
    const d = (dx * sx + dy * sy) / len;
    if (d > bestDot) { bestDot = d; best = k; }
  }
  return best;
}

export const uid = () => Math.random().toString(36).slice(2, 9);

export function segDir(model, s) {
  const a = model.nodes[s.a].p, b = model.nodes[s.b].p;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d) || 1;
  return d.map((v) => v / L);
}
export function segLen(model, s) {
  const a = model.nodes[s.a].p, b = model.nodes[s.b].p;
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

// zonas de pressão: da central (ou do início) até o regulador de 2º estágio vale a pressão da rede primária;
// depois de regulador (equipamento) ou de ponto com regulador, 280 mmca.
export function zonasPressao(model, dados) {
  const A = adj(model), zona = {}, porNo = {};
  const cs = Object.values(model.centrais || {});
  const pRede = pressaoNormG(dados.pressao) || (cs.length ? (cs.every((c) => (c.regulagem || 'A') === 'A') ? '280 mmca' : '1,5 kgf/cm²') : '280 mmca');
  const raizes = cs.map((c) => c.node).filter((id) => A[id]);
  if (!raizes.length) { const r = Object.keys(model.nodes).find((id) => model.nodes[id].tipo === 'inicio') || Object.keys(A).find((id) => A[id].length === 1); if (r) raizes.push(r); }
  const fila = raizes.map((id) => [id, pRede]);
  const visto = new Set(raizes);
  while (fila.length) {
    const [id, p] = fila.shift();
    const n = model.nodes[id];
    const depois = n && n.tipo === 'equipamento' && ((n.equip || 'regulador') === 'regulador' || (n.equip === 'medidor' && n.medReg !== '-')) ? '280 mmca' : p;
    porNo[id] = p;
    for (const { s, o } of A[id] || []) {
      if (zona[s.id]) continue;
      const z = pressaoNormG(s.pressao) || depois; // pressão definida à mão no trecho vale dali para frente
      zona[s.id] = z;
      if (!visto.has(o)) { visto.add(o); fila.push([o, z]); }
    }
  }
  return { zona, porNo, pRede };
}
const pressaoNormG = (p) => (/3,0|alta/i.test(p || '') ? '3,0 kgf/cm²' : /1,5|m[ée]dia/i.test(p || '') ? '1,5 kgf/cm²' : /280|baixa/i.test(p || '') ? '280 mmca' : '');
export function regulaPonto(n, p) {
  if (n.regPonto === '-') return null;
  if (n.regPonto) return n.regPonto;
  if (n.aparelho && !n.altaPressao && p && p !== '280 mmca') return regPontoPara(vazaoDe(n) || 1);
  return null;
}
// medidores (LAO) — vazão máxima GLP em m³/h; 1 m³ de GLP vapor = 2,314 kg (padrão Paraná)
export const KG_M3 = 2.314;
export const MEDIDORES = [['G 0,6', 0.8, 'PI2752'], ['G 1,6', 2.0, 'PI2760'], ['G 2,5', 3.2, 'PI2770'], ['G 4', 4.8, 'PI2780'], ['G 6', 8, 'PI2723'], ['G 10', 13, 'PI2771']];
// medidor deve trabalhar até 80% da vazão máxima (NBR 15526)
export const medidorPara = (m3h) => MEDIDORES.find(([, max]) => m3h <= max * 0.8) || MEDIDORES[MEDIDORES.length - 1];
// vazão a jusante de cada nó (kg/h), somando os equipamentos dos pontos
export function vazaoJusante(model, raizes) {
  const A = adj(model), memo = {}, visto = new Set();
  const desce = (id) => {
    visto.add(id);
    const n = model.nodes[id];
    let q = n?.tipo === 'ponto' && n.aparelho ? vazaoDe(n) : 0;
    for (const { o } of A[id] || []) if (!visto.has(o)) q += desce(o);
    return (memo[id] = q);
  };
  for (const r of raizes) if (!visto.has(r)) desce(r);
  return memo;
}
export function infoMedidores(model, dados) {
  const ZP = zonasPressao(model, dados), out = {};
  const ids = Object.keys(model.nodes).filter((id) => model.nodes[id].tipo === 'equipamento' && model.nodes[id].equip === 'medidor');
  if (!ids.length) return out;
  const A = adj(model);
  const cs = Object.values(model.centrais || {}).map((c) => c.node).filter((id) => A[id]);
  const raiz = cs.length ? cs : [Object.keys(model.nodes).find((id) => model.nodes[id].tipo === 'inicio') || Object.keys(A).find((id) => A[id].length === 1)].filter(Boolean);
  const vj = vazaoJusante(model, raiz);
  for (const id of ids) {
    const n = model.nodes[id], kgh = n.medVazao ?? vj[id] ?? 0, m3h = kgh / KG_M3;
    const auto = medidorPara(m3h);
    const pIn = ZP.porNo[id];
    const reg = n.medReg === '-' ? null : n.medReg || (pIn && pIn !== '280 mmca' ? regPontoPara(Math.max(kgh, 0.5)) : null);
    out[id] = { kgh, m3h, medidor: n.medCod || auto[2], auto, reg, pIn };
  }
  return out;
}
// regulador de 2º estágio sugerido pela vazão do equipamento (kg/h)
export const REG_PONTO = [[2, 'PI2661'], [4, 'PI9517'], [5, 'PI2630'], [10, 'PI2520'], [15, 'PI2550'], [30, 'PI2560']];
export const regPontoPara = (kgh) => (REG_PONTO.find(([v]) => kgh <= v) || REG_PONTO[REG_PONTO.length - 1])[1];

function adj(model) {
  const m = {};
  for (const id in model.nodes) m[id] = [];
  for (const s of Object.values(model.segs)) {
    m[s.a]?.push({ s, o: s.b });
    m[s.b]?.push({ s, o: s.a });
  }
  return m;
}

// Layout visual: escala real (todas as medidas proporcionais).
export function layout(model) {
  const p3 = layout3(model);
  const out = {};
  for (const id in p3) out[id] = proj(p3[id]);
  return out;
}

export function layout3(model) {
  const ids = Object.keys(model.nodes);
  const pos = {};
  if (!ids.length) return pos;
  const segs = Object.values(model.segs);
  // escala fiel: o comprimento desenhado é exatamente proporcional à medida (sem compressão)
  void segs;
  const vis = (L) => L;
  const A = adj(model);
  for (const start of ids) {
    if (pos[start]) continue;
    pos[start] = model.nodes[start].p.slice();
    const q = [start];
    while (q.length) {
      const n = q.shift();
      for (const { s, o } of A[n]) {
        if (pos[o]) continue;
        const d = segDir(model, s);
        const sign = s.a === n ? 1 : -1;
        const L = vis(segLen(model, s));
        pos[o] = pos[n].map((v, i) => v + sign * d[i] * L);
        q.push(o);
      }
    }
  }
  return pos;
}

// Move todos os nós alcançáveis a partir de "from" sem atravessar o trecho "seg".
export function moveBranch(model, seg, from, delta) {
  const A = adj(model);
  const seen = new Set([from]);
  const q = [from];
  const other = seg.a === from ? seg.b : seg.a;
  while (q.length) {
    const n = q.shift();
    for (const { s, o } of A[n]) {
      if (s.id === seg.id) continue;
      if (o === other && !seen.has(o)) continue; // evita voltar pelo outro lado em ciclos simples
      if (!seen.has(o)) { seen.add(o); q.push(o); }
    }
  }
  for (const id of seen) {
    const p = model.nodes[id].p;
    model.nodes[id].p = [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]];
  }
}

const CAT = Object.fromEntries(CATALOGO.map((i) => [i.cod, i.desc]));
// Estoque desligado por enquanto (cada base terá o seu). Para religar no futuro, basta MOSTRAR_ESTOQUE = true.
export const MOSTRAR_ESTOQUE = false;
const EST = MOSTRAR_ESTOQUE ? Object.fromEntries(CATALOGO.filter((i) => i.est != null).map((i) => [i.cod, { qtd: i.est, un: i.un }])) : {};
export function setCatalog(list) {
  for (const k of Object.keys(CAT)) delete CAT[k];
  for (const k of Object.keys(EST)) delete EST[k];
  for (const i of list) { CAT[i.cod] = i.desc; if (MOSTRAR_ESTOQUE && i.est != null) EST[i.cod] = { qtd: +i.est, un: i.un }; }
}
export const estoqueOf = (cod) => EST[cod];
export const descOf = (cod) => CAT[cod] || '';
// conexões com rosca escolhidas numa junção de tubo multicamada: qual conector falta para ligar o tubo na rosca
export function conectoresFaltando(model, id, todos = false) {
  const n = model.nodes[id];
  if (!n || n.tipo === 'ponto' || n.cadeia) return [];
  // a rosca da conexão já liga direto num tubo de aço (transição multicamada → aço): não precisa de conector
  if (Object.values(model.segs || {}).some((s) => (s.a === id || s.b === id) && /aco|liquida/i.test(s.f || ''))) return [];
  const out = [];
  for (const [k, cod] of Object.entries(n.trocas || {})) {
    if (!cod || cod === '-') continue;
    const t = descOf(cod);
    if (!/MULTI/i.test(t) || !/(ROSCA CENTRAL|COTOVELO.*ROSCA)/i.test(t)) continue;
    const mm = (t.match(/(\d+)\s*MM/i) || [])[1], rosca = ((t.match(/X\s*(\d+(?:\s\d)?\/\d|\d)"/i) || [])[1] || '') + '"';
    const femea = /F[ÊE]MEA/i.test(t);
    const con = (femea ? MC_MACHO : MC_FEMEA)[mm]?.[rosca] || null;
    const ok = (n.conOk || {})[k] === cod;
    if (todos || !ok) out.push({ k, cod, desc: t, con, conDesc: con ? descOf(con) : '', ok, femea, mm, rosca });
  }
  return out;
}
export const catalogoAtual = () => Object.entries(CAT).map(([cod, desc]) => ({ cod, desc }));
// tê multicamada com rosca central (macho) para ponto no meio da rede
export const teRoscaCentral = (d, rosca, femea = false) => {
  const r = String(rosca).replace('"', '');
  const alvo = new RegExp('^TE P/ MULTI\\. C/ ROSCA CENTRAL ' + (femea ? 'F[ÊE]MEA' : 'MACHO') + ' ' + d + 'MM X ' + r.replace('/', '\\/') + '"?$', 'i');
  return (CATALOGO.find((c) => alvo.test(c.desc.trim())) || {}).cod || '';
};

const DESC_FALTA = {
  valvula: (r) => `Válvula esférica ${r || ''} (sem código)`,
  plug: (r) => `Plugue ${r || ''} (sem código)`,
  cap: (r) => `Tampão ${r || ''} (sem código)`,
};

// Gera a lista de peças a partir da geometria confirmada (rede pode misturar materiais).
export const famDe = (s, dados) => s.f || dados.familia;
// título de cada bloco da lista de peças
export function tituloGrupo(g, lista) {
  const cs = lista?.centrais || [];
  if (g === 'central') return `Central de GLP — base ${cs.map((c) => c.base).join(', ')}${cs.some((c) => c.liq) ? ' · c/ kit líquido nos tanques' : ''}`;
  if (g === 'liqtanque') { const c = cs.find((x) => x.liq); return `Material por tanque dentro da central (rede líquida)${c ? ` — ${c.qtd} × ${c.tanque}` : ''}`; }
  if (g === 'tomada') return 'Tomada de abastecimento — ponta do tubo';
  return 'Rede de distribuição';
}
const TOMADA_1 = [
  ['PI2410', 1, "Válvula de enchimento 3/4''"], ['PI1830', 1, 'Bucha de redução 1" x 3/4"'], ['PI0611', 1, 'Cotovelo NPT 150 libras 1"'],
  ['PI1260', 3, 'Niple duplo 300 lbs 1"'], ['PI1021', 2, 'Tê 150 lbs 1"'], ['PI1820', 2, 'Bucha de redução 1" x 1/2"'], ['PI1780', 2, 'Bucha de redução 1/2 x 1/4"'],
  ['PI41012', 1, 'Valvula de alivio de pressão 1 1/2" x 1/2"'], ['PI0076', 1, 'Manometro 0-35 inox rosca de 1/4'], ['PI41016', 1, 'Valvula esf tripartida PR 1"'],
];
// material por tanque dentro da central (lista padrão da tomada de abastecimento)
const TOMADA_TANQUE = [['PI1021', 1, 'Tê 150 lbs 1"'], ['PI1260', 1, 'Niple duplo 300 lbs 1"'], ['PI41016', 1, 'Valvula esf tripartida PR 1"'], ['PI5087', 1, 'Mangote para pit stop macho 1"'], ['PI1471', 1, 'Luva de 150 libras 1"'], ['PI1830', 1, 'Bucha de redução 1" x 3/4"'], ['PI0107', 1, 'Valvula adaptadora em latão B 3/4" x 1 3/4" ACME (3175 Rego)']];
const EQUIP_DESC = { regulador: 'Regulador de pressão (definir modelo)', medidor: 'Medidor de gás (definir modelo)' };

let montarFn = null;
export const registrarMontarCentral = (f) => { montarFn = f; };
export function gerarLista(model, dados) {
  const linhas = new Map();
  const avisos = [];
  const porNo = {};
  let noAtual = null;
  const ZP = zonasPressao(model, dados);
  const MEDINFO = infoMedidores(model, dados);
  // regulador de 2º estágio no ponto: automático quando chega 1,5/3,0 kgf/cm² e o equipamento é de baixa pressão
  const regDoPonto = (id, n) => regulaPonto(n, ZP.porNo[id]);
  let grpAtual = null;
  const add = (cod0, qtd, un = 'und', descAlt = '') => {
    let cod = cod0;
    if (noAtual) {
      const k0 = cod0 || descAlt;
      (porNo[noAtual.id] = porNo[noAtual.id] || []).push({ k: k0, cod: cod0, desc: cod0 ? descOf(cod0) || descAlt : descAlt, qtd, troca: noAtual.n.trocas?.[k0] });
      if (noAtual.n.cadeia && noAtual.cad) return; // ponta montada à mão: vale a lista do consultor
      const tr = noAtual.n.trocas?.[k0];
      if (tr === '-') return;
      if (tr) cod = tr;
    }
    if (!(cod || descAlt) || !qtd) return;
    const key = (grpAtual ? grpAtual + '|' : '') + (cod || descAlt);
    const cur = linhas.get(key) || { cod: cod || '', desc: cod ? descOf(cod) || descAlt : descAlt, qtd: 0, un, auto: true, ...(grpAtual ? { grupo: grpAtual, key } : {}) };
    cur.qtd += qtd;
    linhas.set(key, cur);
  };
  const addItens = (itens, nomeFalta) => {
    for (const it of itens) {
      if (it.cod) add(it.cod, it.qtd || 1);
      else add('', it.qtd || 1, 'und', it.desc || (DESC_FALTA[it.role] || (() => nomeFalta))(it.rosca));
    }
  };
  const FF = (fam) => FAMILIAS[fam] || FAMILIAS[dados.familia];
  const D = (fam, d) => FF(fam).diametros[d] || FF(fam).diametros[Object.keys(FF(fam).diametros)[0]] || {};
  const A = adj(model);
  const fam = (s) => famDe(s, dados);

  // tubos e suportes por material + diâmetro (só rede nova)
  const comp = {}, aparente = {}, nSup = {};
  for (const s of Object.values(model.segs)) {
    if (s.existente) continue;
    const k = fam(s) + '|' + s.d;
    comp[k] = (comp[k] || 0) + segLen(model, s);
    if (!s.oculto) { aparente[k] = (aparente[k] || 0) + segLen(model, s); nSup[k] = (nSup[k] || 0) + suportesSeg(model, s, dados.espacamento).length; }
  }
  for (const [k, L] of Object.entries(comp)) {
    const [f, d] = k.split('|');
    const comPerda = L * (1 + (dados.perda || 0) / 100);
    add(D(f, d).tubo, Math.ceil(comPerda - 1e-6), 'mts', `Tubo ${d} (sem código)`);
    if (FF(f).suporte && D(f, d).suporte && nSup[k]) add(D(f, d).suporte, nSup[k]);
  }
  for (const sg of Object.values(model.segs)) if (!sg.existente && sg.paredeLuva && (sg.paredes || []).length) add('', sg.paredes.length, 'und', `Tubo luva (camisa de proteção) para tubo ${sg.d} — passagem em parede (sem código)`);

  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  for (const [id, n] of Object.entries(model.nodes)) {
    noAtual = null;
    // no ponto, a válvula/conexão escolhidas já entram pela montagem: não repete a mesma peça guardada em pecas
    const jaNoPonto = n.tipo === 'ponto' ? new Set([n.valvCod, n.cotCod, n.conCod].filter((c) => c && c !== '-')) : new Set();
    for (const pc of n.pecas || []) if (pc.cod && !jaNoPonto.has(pc.cod)) add(pc.cod, pc.qtd || 1);
    const cad = !!(n.cadeia && (A[id] || []).length === 1);
    if (cad) for (const pc of n.cadeia) if (pc.cod) add(pc.cod, pc.qtd || 1, 'und', pc.desc || '');
    noAtual = { id, n, cad };
    const inc = A[id];
    if (n.tipo === 'equipamento' && n.equip === 'tomada') {
      // lista padrão Consigaz: tomada de abastecimento de 1" (material para fase líquida)
      grpAtual = 'tomada'; for (const [c, q, ds] of TOMADA_1) add(c, q, 'und', ds); grpAtual = null;
      // o material por tanque (ligação nos tanques) fica na central: opção ligLiq
    } else if (n.tipo === 'equipamento') {
      if (n.cod) add(n.cod, 1);
      else if (n.equip === 'medidor') {
        const mi = MEDINFO[id] || {};
        const lig = n.medLig === 'flex';
        add('PI2091', 1);
        if (mi.reg) add(mi.reg, 1);
        add('PI1351', 2); // niple 1/2" NPT x 3/8" SAE (saída do regulador/válvula e retorno à rede)
        add('PI1879', 2); // adaptador 3/4" BSP fêmea x 3/8" SAE macho (entrada e saída do medidor)
        if (lig) add('PI2639', 2);
        else { add('PI0440', n.medCobre || 1, 'mts'); add('PI3780', 4); }
        add(mi.medidor || 'PI2760', 1);
      }
      else if (EQUIP_DESC[n.equip || 'regulador']) add('', 1, 'und', EQUIP_DESC[n.equip || 'regulador']);
    }
    const novos = inc.filter((e) => !e.s.existente);
    const exist = inc.filter((e) => e.s.existente);
    if (!novos.length) continue;
    const saida = (e) => { const d = segDir(model, e.s); return e.s.a === id ? d : d.map((v) => -v); };

    if (exist.length) {
      const eE = exist[0], fE = fam(eE.s), dE = eE.s.d;
      if (exist.length === 1 && novos.length === 1) {
        const eN = novos[0], fN = fam(eN.s), dN = eN.s.d;
        const reto = dot(saida(eE), saida(eN)) < -0.99;
        if (ehTransicao(fE, fN)) addItens(transicao(fE, dE, fN, dN, !reto, n.transicao), 'Transição');
        else {
          add(reto ? D(fN, dN).luva : D(fN, dN).cotovelo, 1, 'und', `${reto ? 'Luva' : 'Cotovelo'} ${dN} (sem código)`);
          if (String(dE) !== String(dN)) add(reducaoCod(fN, dE, dN), 1, 'und', `Redução ${dE} x ${dN} (sem código)`);
        }
        continue;
      }
      add(D(fE, dE).te, novos.length, 'und', `Tê ${dE} (sem código)`);
      for (const { s } of novos) {
        if (ehTransicao(fE, fam(s))) addItens(transicao(fE, dE, fam(s), s.d, false, n.transicao), 'Transição');
        else if (String(s.d) !== String(dE)) add(reducaoCod(fE, dE, s.d), 1, 'und', `Redução ${dE} x ${s.d} (sem código)`);
      }
      continue;
    }

    if (novos.length === 1) {
      const f = fam(novos[0].s), F = FF(f), d = D(f, novos[0].s.d);
      if (n.tipo === 'ponto') {
        // válvula (modelo escolhido), flexível e equipamento são independentes
        const comFlex = n.flex ?? !!n.aparelho;
        let itens = F.ponto(d);
        if (n.semValv) itens = itens.filter((it) => it.role !== 'valvula');
        else if (n.valvCod) itens = itens.map((it) => (it.role === 'valvula' ? { ...it, cod: n.valvCod } : it));
        if (n.conCod === '-') itens = itens.filter((it) => it.role !== 'conexao');
        else if (n.conCod) { if (itens.some((it) => it.role === 'conexao')) itens = itens.map((it) => (it.role === 'conexao' ? { ...it, cod: n.conCod } : it)); else itens.unshift({ cod: n.conCod, role: 'conexao' }); }
        if (n.plugCod === '-') itens = itens.filter((it) => it.role !== 'plug'); else if (n.plugCod) itens = itens.map((it) => (it.role === 'plug' ? { ...it, cod: n.plugCod } : it));
        if (n.cotCod && n.cotDir) { const ic = itens.findIndex((it) => it.role === 'conexao'); itens.splice(ic + 1, 0, { cod: n.cotCod, role: 'cotovelo' }); }
        if (comFlex || n.aparelho) itens = itens.filter((it) => it.role !== 'plug');
        { const rg = regDoPonto(id, n); if (rg) itens.push({ cod: rg, role: 'regulador' }); }
      if (comFlex) itens.push({ cod: n.flexCod || 'PI2851' });
        addItens(itens, 'Ponto');
      } else if (n.tipo === 'tampao') addItens(F.tampao(d), 'Tampão');
      else if (n.tipo === 'valvula') addItens(F.valvulaLinha(d), 'Válvula');
      else if (n.tipo === 'interliga') add(d.te, 1, 'und', `Tê ${novos[0].s.d} (sem código)`);
      continue;
    }

    const ordemD = (f, d) => Object.keys(FF(f).diametros).indexOf(String(d));
    if (n.tipo === 'ponto' && novos.length >= 2 && novos.every((e) => !ehTransicao(fam(novos[0].s), fam(e.s)))) {
      // ponto no meio da rede: o tubo continua e a saída para o equipamento sai de um tê
      const f = fam(novos[0].s), F = FF(f);
      const dMax = novos.map((e) => e.s.d).sort((a, b) => ordemD(f, b) - ordemD(f, a))[0], d = D(f, dMax);
      const reto = novos.length === 2 && dot(saida(novos[0]), saida(novos[1])) < -0.99;
      let itens = F.ponto(d);
      const teRC = f === 'multicamada' && reto ? teRoscaCentral(dMax, d.rosca) : '';
      if (teRC) { add(teRC, 1, 'und', `Tê rosca central ${dMax} x ${d.rosca}`); itens = itens.filter((it) => it.role !== 'conexao'); }
      else add(d.te, novos.length - 1, 'und', `Tê ${dMax} (sem código)`);
      for (const e of novos) if (String(e.s.d) !== String(dMax)) add(reducaoCod(f, dMax, e.s.d), 1, 'und', `Redução ${dMax} x ${e.s.d} (sem código)`);
      const comFlex = n.flex ?? !!n.aparelho;
      if (n.semValv) itens = itens.filter((it) => it.role !== 'valvula');
      else if (n.valvCod) itens = itens.map((it) => (it.role === 'valvula' ? { ...it, cod: n.valvCod } : it));
      if (n.conCod === '-') itens = itens.filter((it) => it.role !== 'conexao');
      else if (n.conCod) { itens = itens.filter((it) => it.role !== 'conexao'); itens.unshift({ cod: n.conCod, role: 'conexao' }); }
      if (n.plugCod === '-') itens = itens.filter((it) => it.role !== 'plug'); else if (n.plugCod) itens = itens.map((it) => (it.role === 'plug' ? { ...it, cod: n.plugCod } : it));
      if (n.cotCod && n.cotDir) { const ic = itens.findIndex((it) => it.role === 'conexao'); itens.splice(ic + 1, 0, { cod: n.cotCod, role: 'cotovelo' }); }
      if (comFlex || n.aparelho) itens = itens.filter((it) => it.role !== 'plug');
      { const rg = regDoPonto(id, n); if (rg) itens.push({ cod: rg, role: 'regulador' }); }
      if (comFlex) itens.push({ cod: n.flexCod || 'PI2851' });
      addItens(itens, 'Ponto');
      continue;
    }
    if (novos.length === 2) {
      const [e1, e2] = novos, f1 = fam(e1.s), f2 = fam(e2.s);
      const reto = dot(saida(e1), saida(e2)) < -0.99;
      if (ehTransicao(f1, f2)) {
        addItens(transicao(f1, e1.s.d, f2, e2.s.d, !reto, n.transicao), 'Transição');
      } else {
        const dMax = ordemD(f1, e1.s.d) >= ordemD(f1, e2.s.d) ? e1.s.d : e2.s.d;
        if (!reto) add(D(f1, dMax).cotovelo, 1, 'und', `Cotovelo ${dMax} (sem código)`);
        if (String(e1.s.d) !== String(e2.s.d)) add(reducaoCod(f1, e1.s.d, e2.s.d), 1, 'und', `Redução ${e1.s.d} x ${e2.s.d} (sem código)`);
        if (n.tipo === 'valvula') addItens(FF(f1).valvulaLinha(D(f1, dMax)), 'Válvula');
      }
      continue;
    }

    // 3 ou mais saídas: tê do material do eixo principal
    let principal = [novos[0], novos[1]];
    for (let i = 0; i < novos.length; i++) for (let j = i + 1; j < novos.length; j++) if (dot(saida(novos[i]), saida(novos[j])) < -0.99) principal = [novos[i], novos[j]];
    const fP = fam(principal[0].s);
    const dP = principal.map((e) => e.s.d).reduce((m, d) => (ordemD(fP, d) > ordemD(fP, m) ? d : m));
    add(D(fP, dP).te, novos.length - 2, 'und', `Tê ${dP} (sem código)`);
    for (const e of novos) {
      const f = fam(e.s);
      if (ehTransicao(fP, f)) addItens(transicao(fP, dP, f, e.s.d, false, n.transicao), 'Transição');
      else if (String(e.s.d) !== String(dP)) add(reducaoCod(fP, dP, e.s.d), 1, 'und', `Redução ${dP} x ${e.s.d} (sem código)`);
    }
    if (novos.length > 3) avisos.push('Cruzeta montada com 2 tês — conferir.');
  }
  // conexão trocada por uma com rosca (tê rosca central, cotovelo rosca): o conector que liga o tubo à rosca
  // só entra quando o consultor confirma (n.conOk[k] === cod); senão fica como erro na revisão e no desenho
  for (const [id, n] of Object.entries(model.nodes)) {
    for (const f of conectoresFaltando(model, id, true)) {
      if (f.ok && f.con) { noAtual = null; add(f.con, 1); }
      else if (!f.con) avisos.push(`Conexão com rosca (${f.cod} ${f.desc}): não achei o conector para ligar o tubo — inclua manualmente.`);
    }
  }
  for (const [id, n] of Object.entries(model.nodes)) {
    if (n.tipo !== 'ponto' || !n.aparelho) continue;
    const p = ZP.porNo[id];
    if (p && p !== '280 mmca' && !n.altaPressao && n.regPonto === '-') avisos.push(`Ponto com ${n.aparelho.replace('_', ' ')} recebe ${p} sem regulador: inclua regulador de 2º estágio (280 mmca) ou marque o equipamento como de alta pressão.`);
    if (p === '280 mmca' && n.altaPressao) avisos.push(`Equipamento de alta pressão (${n.aparelho.replace('_', ' ')}) ligado em rede de 280 mmca: ele precisa de 1,5 kgf/cm².`);
  }
  // conexão escolhida com diâmetro diferente do tubo
  for (const [id, n] of Object.entries(model.nodes)) {
    const dTubo = new Set((A[id] || []).map((e) => String(e.s.d)));
    for (const cod of Object.values(n.trocas || {})) {
      const t = descOf(cod), mm = (t.match(/(\d+)\s*MM/i) || [])[1];
      if (mm && /MULTI/i.test(t) && dTubo.size && !dTubo.has(mm)) avisos.push(`Atenção: ${cod} ${t} é de ${mm} mm, mas o tubo neste ponto é ${[...dTubo].join('/')} mm.`);
    }
  }
  // pontas de tubo sem acabamento
  {
    const pontas = Object.entries(model.nodes).filter(([id, n]) => (A[id] || []).length === 1 && n.tipo === 'livre' && !(n.pecas || []).some((x) => ['p13', 'valvula', 'tampao', 'flexivel', 'regulador'].includes(x.desenho)) && !A[id][0].s.existente && !Object.values(model.centrais || {}).some((c) => c.node === id)).length;
    const semInicio = Object.keys(model.centrais || {}).length ? pontas : pontas - 1; // sem central, uma ponta é o início da rede
    if (semInicio > 0) avisos.push(`${semInicio} ponta(s) de tubo sem acabamento: coloque ponto de consumo, tampão ou válvula no fim do trecho.`);
  }
  noAtual = null;

  const out = [...linhas.values()].map((l) => ({ ...l, grupo: l.grupo || 'rede' }));
  // peças das centrais de GLP (montadas a partir dos projetos padrão Consigaz)
  const centrais = [];
  for (const c of Object.values(model.centrais || {})) {
    if (!montarFn) break;
    if (c.semPecas) continue; // central existente: só representativa, sem peças na lista
    const mc = montarFn(c);
    if (!mc || !mc.itens.length) continue;
    centrais.push({ id: c.id, base: mc.base, exato: mc.exato, notas: mc.notas, titulo: mc.titulo, liq: !!(c.ligLiq || c.tomada), qtd: c.qtd, tanque: c.tanque });
    for (const it of mc.itens) {
      if (/^TANQUE/i.test(it.desc) && !it.cod) continue; // tanque é da Consigaz (não vai na requisição de peças)
      const grupo = it.grp === 'tanque' ? 'liqtanque' : it.grp === 'tomada' ? 'tomada' : 'central';
      if (grupo === 'tomada' && Object.values(model.nodes).some((x) => x.equip === 'tomada')) continue; // a tomada já está desenhada na ponta: não repete
      const key = (grupo === 'central' ? 'C|' : grupo + '|') + (it.cod || it.desc);
      const ex = out.find((l) => l.key === key);
      if (ex) ex.qtd += it.qtd;
      else out.push({ key, cod: it.cod, desc: it.desc, qtd: it.qtd, un: /^m/i.test(it.un) ? 'mts' : 'und', auto: true, grupo, deCentral: true, estimado: it.estimado });
    }
    for (const n of mc.notas || []) avisos.push('Central: ' + n);
  }
  for (const aj of dados.ajustes || []) {
    const ex = out.find((l) => (l.key || l.cod || l.desc) === aj.key);
    if (aj.tipo === 'qtd' && ex) { ex.qtd = aj.qtd; ex.auto = false; }
    if (aj.tipo === 'remover' && ex) ex.removido = true;
  }
  for (const m of dados.extras || []) {
    if (m.motivo) { out.push({ cod: m.cod || '', desc: (m.cod && descOf(m.cod)) || m.desc, qtd: m.qtd, un: m.un || 'und', auto: false, extra: true, motivo: m.motivo, grupo: 'adicional', key: 'ad:' + m.motivo + ':' + (m.cod || m.desc) }); continue; }
    const ex = out.find((l) => l.cod && l.cod === m.cod);
    if (ex) { ex.qtd += m.qtd; ex.auto = false; }
    else out.push({ cod: m.cod, desc: descOf(m.cod) || m.desc, qtd: m.qtd, un: m.un || 'und', auto: false, extra: true });
  }
  const final = out.filter((l) => !l.removido && l.qtd > 0);
  for (const l of final) {
    if (!l.cod) { if (!l.motivo) avisos.push(`Peça sem código no catálogo: ${l.desc}`); continue; }
    const e = EST[l.cod];
    if (!e) continue;
    l.estoque = e.qtd; l.estoqueUn = e.un;
    const comparavel = l.un !== 'mts' || e.un === 'M';
    if (comparavel && e.qtd < l.qtd) avisos.push(`Estoque insuficiente: ${l.cod} ${l.desc} (precisa ${l.qtd}, saldo ${e.qtd})`);
  }
  const ORD = { central: 0, liqtanque: 1, tomada: 2, rede: 3, adicional: 4 };
  final.sort((a, b) => (ORD[a.grupo] ?? 3) - (ORD[b.grupo] ?? 3));
  return { linhas: final, avisos, comprimentos: comp, centrais, porNo };
}

export const fmtM = (v) => v.toFixed(2).replace('.', ',');

// pontos 2D extras (cantos das centrais) para enquadrar o desenho
let extFn = null;
export const registrarExtCentral = (f) => { extFn = f; };
// distância (no plano) de um ponto até a área ocupada pela central
export function distCentral(c, pt) {
  const o = c.o; if (!o) return Infinity;
  const [EX, EY] = extFn ? extFn(c) : [c.w || 0, c.d || 0];
  const dx = Math.max(o[0] - pt[0], 0, pt[0] - (o[0] + EX)), dy = Math.max(o[1] - pt[1], 0, pt[1] - (o[1] + EY));
  return Math.hypot(dx, dy);
}
export function pontosCentrais(model) {
  const out = [];
  const p3 = layout3(model);
  for (const c of Object.values(model.centrais || {})) {
    const o = origemCentral(c, p3);
    if (!o) continue;
    const [EX, EY, H = 2.2] = extFn ? extFn(c) : [c.w, c.d];
    for (const x of [0, EX]) for (const y of [0, EY]) for (const z of [-0.15, H]) out.push(proj([o[0] + x, o[1] + y, o[2] + z]));
  }
  // kit tomada na ponta: ocupa ~1 m além do ponto (entra no enquadramento da folha)
  for (const [id, n] of Object.entries(model.nodes || {})) {
    if (n.equip !== 'tomada' || !p3[id]) continue;
    const q = p3[id];
    for (const dx of [-1.1, 1.1]) for (const dy of [-1.1, 1.1]) for (const dz of [-0.2, 0.6]) out.push(proj([q[0] + dx, q[1] + dy, q[2] + dz]));
  }
  return out;
}

// posição (canto) da central: independente da rede; projetos antigos usam o nó de saída
export function origemCentral(c, p3) {
  if (c.o) return c.o;
  const n3 = p3[c.node];
  return n3 ? [n3[0] - c.w, n3[1] - c.d / 2, n3[2] - 0.6] : null;
}

// posições dos suportes de um trecho (0–1 ao longo do tubo): manual (s.supPos) ou automático pelo espaçamento
export function suportesSeg(model, s, esp = 1) {
  if (!s || s.existente || s.oculto) return [];
  if (Array.isArray(s.supPos)) return s.supPos;
  const L = segLen(model, s);
  if (L < 0.4) return []; // pedaço curto entre conexões: sem suporte automático (polui o desenho)
  const n = Math.ceil(L / (esp || 1) - 1e-6);
  return Array.from({ length: n }, (_, j) => (j + 0.5) / n);
}

// Gira um trecho para outra direção; a parte da rede depois dele acompanha (gira junto).
// Mantém fixo o lado que tem a central / início. 180° = espelha só o eixo do trecho.
export function girarTrecho(m, sid, v) {
  const s = m.segs[sid]; if (!s) return 'Trecho não encontrado.';
  const A = m.nodes[s.a].p, B = m.nodes[s.b].p;
  const raiz = new Set([...Object.values(m.centrais || {}).map((c) => c.node), ...Object.entries(m.nodes).filter(([, n]) => n.tipo === 'inicio').map(([id]) => id)]);
  const lado = (ini, sem) => { const vis = new Set([ini]), fila = [ini]; while (fila.length) { const x = fila.pop(); for (const q of Object.values(m.segs)) { if (q.id === sem) continue; const o = q.a === x ? q.b : q.b === x ? q.a : null; if (o && !vis.has(o)) { vis.add(o); fila.push(o); } } } return vis; };
  const ladoB = lado(s.b, sid);
  if (ladoB.has(s.a)) return 'Este trecho faz parte de um anel fechado; não dá para girar sozinho.';
  let mov = ladoB, P = A, u = B.map((x, i) => x - A[i]), alvo = v;
  if ([...ladoB].some((id) => raiz.has(id))) { mov = lado(s.a, sid); P = B; u = A.map((x, i) => x - B[i]); alvo = v.map((x) => -x); }
  const L = Math.hypot(...u) || 1; u = u.map((x) => Math.round(x / L));
  if ([...mov].some((id) => raiz.has(id))) return 'Os dois lados deste trecho estão ligados à central/início; não dá para girar.';
  const dot = u[0] * alvo[0] + u[1] * alvo[1] + u[2] * alvo[2];
  if (dot === 1) return null;
  let rot;
  if (dot === -1) { const ax = u.findIndex((x) => x !== 0); rot = (p) => p.map((x, i) => (i === ax ? -x : x)); }
  else { const k = [u[1] * alvo[2] - u[2] * alvo[1], u[2] * alvo[0] - u[0] * alvo[2], u[0] * alvo[1] - u[1] * alvo[0]]; // eixo de 90°
    rot = (p) => { const kp = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]], kd = k[0] * p[0] + k[1] * p[1] + k[2] * p[2]; return p.map((_, i) => kp[i] + k[i] * kd); }; }
  const r2 = (x) => Math.round(x * 100) / 100;
  const KEY = { '1,0,0': '+x', '-1,0,0': '-x', '0,1,0': '+y', '0,-1,0': '-y', '0,0,1': '+z', '0,0,-1': '-z' };
  const VK = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
  const rd = (k) => (VK[k] ? KEY[rot(VK[k]).map((x) => Math.round(x) || 0).join(',')] || k : k);
  for (const id of mov) {
    const n = m.nodes[id]; if (!n) continue;
    const q = rot(n.p.map((x, i) => x - P[i]));
    n.p = q.map((x, i) => r2(x + P[i]) || 0);
    if (n.cotDir) n.cotDir = rd(n.cotDir);
    if (n.cadeia) n.cadeia = n.cadeia.map((c) => (c.dir ? { ...c, dir: rd(c.dir) } : c));
  }
  return null;
}

export const hashModelo = (m) => { const t = JSON.stringify({ n: m.nodes, s: m.segs, c: m.centrais }); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h >>> 0); };

// Ponto com 3 tubos em 3 direções diferentes (nenhum par em linha) não tem tê que sirva.
export function juntaImpossivel(m, id) {
  const ss = Object.values(m.segs).filter((s) => s.a === id || s.b === id);
  if (ss.length !== 3) return false;
  const p0 = m.nodes[id].p;
  const v = ss.map((s) => { const o = m.nodes[s.a === id ? s.b : s.a].p, L = Math.hypot(...o.map((q, i) => q - p0[i])) || 1; return o.map((q, i) => (q - p0[i]) / L); });
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (v[i][0] * v[j][0] + v[i][1] * v[j][1] + v[i][2] * v[j][2] < -0.99) return false;
  return true;
}
// Corrige: o tê vai para um pedaço de tubo de 10 cm ao lado, e no ponto fica um cotovelo.
// O ramal que muda de lugar (de preferência o 'mover') anda 10 cm junto com o resto dele.
export function corrigirJunta(m, id, mover) {
  if (!juntaImpossivel(m, id)) return null;
  const ss = Object.values(m.segs).filter((s) => s.a === id || s.b === id);
  const N = m.nodes[id].p, outro = (s) => (s.a === id ? s.b : s.a);
  const raiz = new Set([...Object.values(m.centrais || {}).map((c) => c.node), ...Object.entries(m.nodes).filter(([, n]) => n.tipo === 'inicio').map(([k]) => k)]);
  const comp = (ini, semSeg) => { const vis = new Set([ini]), f = [ini]; while (f.length) { const x = f.pop(); for (const q of Object.values(m.segs)) { if (q.id === semSeg) continue; const o = q.a === x ? q.b : q.b === x ? q.a : null; if (o && !vis.has(o)) { vis.add(o); f.push(o); } } } return vis; };
  const ordem = [...ss].sort((a, b) => (b.id === mover) - (a.id === mover));
  for (const sm of ordem) {
    const lado = comp(outro(sm), sm.id);
    if (lado.has(id) || [...lado].some((k) => raiz.has(k))) continue; // anel ou lado da central: não mexe
    const runs = ss.filter((s) => s !== sm).map((s) => ({ s, L: Math.hypot(...m.nodes[outro(s)].p.map((q, i) => q - N[i])) })).filter((x) => x.L > 0.25).sort((a, b) => b.L - a.L);
    if (!runs.length) continue;
    const { s: sr, L } = runs[0], O = m.nodes[outro(sr)].p, u = O.map((q, i) => (q - N[i]) / L), dd = 0.1;
    const r2 = (x) => Math.round(x * 100) / 100;
    const mid = 'n' + Math.random().toString(36).slice(2, 9);
    m.nodes[mid] = { p: N.map((q, i) => r2(q + u[i] * dd)), tipo: 'livre', nota: '' };
    const s1 = 's' + Math.random().toString(36).slice(2, 9), s2 = 's' + Math.random().toString(36).slice(2, 9);
    m.segs[s1] = { ...sr, id: s1, a: id, b: mid, paredes: undefined, supPos: undefined };
    m.segs[s2] = { ...sr, id: s2, a: mid, b: outro(sr) };
    delete m.segs[sr.id];
    for (const k of lado) m.nodes[k].p = m.nodes[k].p.map((q, i) => r2(q + u[i] * dd));
    if (sm.a === id) sm.a = mid; else sm.b = mid;
    return 'Corrigido: tê num pedaço de tubo de 10 cm e cotovelo no ponto (o ramal andou 10 cm).';
  }
  return 'Não consegui corrigir sozinho aqui (ramal ligado à central ou em anel). Ajuste à mão.';
}

// ── vários pontos (redes) na mesma prancha: cada trecho tem s.rede (sem = 'r1')
export const CORES_PONTO = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2'];
export const redeDe = (s) => s.rede || 'r1';
export function redesDe(model, dados) {
  const ids = [...new Set(Object.values(model.segs).map(redeDe))];
  const meta = dados?.redes || {};
  const todos = [...new Set([...Object.keys(meta), ...ids])].filter((id) => ids.includes(id) || meta[id]);
  return todos.map((id, i) => ({ id, nome: meta[id]?.nome || `Ponto ${i + 1}`, cor: meta[id]?.cor || CORES_PONTO[i % CORES_PONTO.length] }));
}
export function subModelo(model, rid) {
  const segs = Object.fromEntries(Object.entries(model.segs).filter(([, s]) => redeDe(s) === rid));
  const ns = new Set(Object.values(segs).flatMap((s) => [s.a, s.b]));
  const nodes = Object.fromEntries(Object.entries(model.nodes).filter(([id]) => ns.has(id)));
  const centrais = Object.fromEntries(Object.entries(model.centrais || {}).filter(([, c]) => ns.has(c.node)));
  return { ...model, segs, nodes, centrais };
}
