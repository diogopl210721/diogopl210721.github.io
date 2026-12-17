// Kit tomada de abastecimento a distância (rede líquida) — lista padrão Consigaz, material para fase líquida
export const KIT_TOMADA = [
  ['PI2410', "Válvula de enchimento 3/4''", 1], ['PI1830', 'Bucha de redução 1" x 3/4"', 1], ['PI0611', 'Cotovelo NPT 150 libras 1"', 1],
  ['PI1260', 'Niple duplo 300 lbs 1"', 3], ['PI1021', 'Tê 150 lbs 1"', 2], ['PI1820', 'Bucha de redução 1" x 1/2"', 2], ['PI1780', 'Bucha de redução 1/2 x 1/4"', 2],
  ['PI41012', 'Valvula de alivio de pressão 1 1/2" x 1/2"', 1], ['PI0076', 'Manometro 0-35 inox rosca de 1/4', 1], ['PI41016', 'Valvula esf tripartida PR 1"', 1],
];
// tanques que recebem rede líquida: B190 (P190) e estacionários; B100/P45/P13 não
export const aceitaLiquida = (c) => !!c && !['P13', 'P20', 'P45', 'B100', 'P100'].includes(c.tanque);
export const KIT_TOMADA_TANQUE = [
  ['PI1021', 'Tê 150 lbs 1"', 1], ['PI1260', 'Niple duplo 300 lbs 1"', 1], ['PI41016', 'Valvula esf tripartida PR 1"', 1], ['PI5087', 'Mangote para pit stop macho 1"', 1],
  ['PI1471', 'Luva de 150 libras 1"', 1], ['PI1830', 'Bucha de redução 1" x 3/4"', 1], ['PI0107', 'Valvula adaptadora em latão B 3/4" x 1 3/4" ACME (3175 Rego)', 1],
];
// Motor de peças da central de GLP.
// Base: 157 listas de peças padrão Consigaz (PP.C...) extraídas dos projetos.
// Escolhe o projeto padrão mais próximo da central escolhida e, quando não existe
// um padrão exato (ex.: 4 x B4000 + 2 vaporizadores), estima a diferença a partir
// de padrões vizinhos e marca as linhas como "estimado".
import PADROES from './centraisPadrao.json';

export const ARRANJOS = {
  linha: 'Em linha',
  paralelo: 'Paralelo',
  agrupado: 'Agrupado',
  em_l: 'Em L',
  em_u: 'Em U',
  nicho: 'Nicho',
};
export const VAPS = [
  { cap: 100, tipo: 'e', nome: '100 kg/h elétrico' },
  { cap: 150, tipo: 'e', nome: '150 kg/h elétrico' },
  { cap: 250, tipo: 'e', nome: '250 kg/h elétrico' },
  { cap: 300, tipo: 'g', nome: '300 kg/h a gás' },
];
export const REGULAGENS = {
  A: { nome: 'Baixa pressão · Aliança / Imar', rx: /baixa/i },
  B: { nome: 'Alta pressão · Clesse', rx: /clesse/i },
  C: { nome: 'Alta pressão · Aliança', rx: /^(?!.*baixa).*alian/i },
  D: { nome: 'Alta pressão · Famabras', rx: /fam?a?bras/i },
};

const pequeno = (t) => t === 'B100' || t === 'B190';
export const arranjosDe = (t) => [...new Set(PADROES.filter((p) => p.t === t).map((p) => p.a))];
export const temOrientacao = (t) => new Set(PADROES.filter((p) => p.t === t).map((p) => p.o)).size > 1 || t === 'B500';

// seção conforme a regulagem escolhida (B100/B190 têm 2-3 listas alternativas)
// seções do padrão: as de regulagem são alternativas (escolhe uma); as demais (ex.: Pit Stop) somam
const ehPit = (s) => /pit/i.test(s[0]);
const ehReg = (s) => /regulador|press[ãa]o|clesse|alian|imar|fam?a?bras/i.test(s[0]);
function secaoDe(p, reg, comPit = false) {
  const R = REGULAGENS[reg || 'A'];
  const regs = p.s.filter((s) => ehReg(s) && !ehPit(s));
  const outras = p.s.filter((s) => !ehReg(s) && (comPit || !ehPit(s)));
  const escolhida = regs.length ? (regs.find((s) => R.rx.test(s[0])) || regs.find((s) => /alta/i.test(s[0])) || regs[0]) : null;
  const itens = [...outras.flatMap((s) => s[1]), ...(escolhida ? escolhida[1] : [])];
  return [escolhida ? escolhida[0] : (outras[0] ? outras[0][0] : 'Padrão'), itens];
}
const secaoPit = (p) => p.s.filter(ehPit).flatMap((s) => s[1]);
const mapa = (sec) => {
  const m = new Map();
  for (const [q, u, cod, desc] of sec[1]) {
    const k = cod === '-' ? 'X:' + desc : cod;
    const cur = m.get(k);
    if (cur) cur.qtd += q; else m.set(k, { qtd: q, un: u === 'm' ? 'mts' : 'und', cod: cod === '-' ? '' : cod, desc });
  }
  return m;
};
const ehTanque = (it) => /^TANQUE/i.test(it.desc);
const ehVap = (it) => /VAPORIZADOR/i.test(it.desc);
const ehFiltroP90 = (it) => it.cod === 'PI2900' || /FILTRO P-?90/i.test(it.desc);
const fixo = (it) => /REGULADOR|FILTRO|MAN[ÔO]METRO|SEGURAN|VAPORIZADOR|CAVALETE|KIT|LIMITADOR/i.test(it.desc);

function candidatos(c) {
  const vapCap = c.vap > 0 ? c.vapCap || 150 : 0;
  return PADROES.filter((p) => p.t === c.tanque)
    .map((p) => {
      let custo = 0;
      if (p.a !== (c.arranjo || p.a)) custo += 30;
      if (!pequeno(c.tanque) && p.o !== (c.orient || 'v')) custo += 20;
      if ((p.v > 0) !== (vapCap > 0)) custo += 100;
      else if (vapCap && p.v !== vapCap) custo += 10 + Math.abs(p.v - vapCap) / 50;
      if (!!p.p !== (c.pit === 'central')) custo += 60;
      if (pequeno(c.tanque) && c.coletor && p.c && p.c[0] !== c.coletor[0]) custo += 15;
      custo += Math.abs(p.n - c.qtd) * 4;
      return { p, custo };
    })
    .sort((a, b) => a.custo - b.custo);
}

// diferença por tanque estimada entre dois padrões da mesma família
function inclinacao(c, base, reg) {
  const fam = PADROES.filter((p) => p.t === base.t && p.a === base.a && p.o === base.o && p.v === base.v && p.p === base.p && p.c === base.c && p.n !== base.n);
  let outro = fam.sort((a, b) => Math.abs(a.n - c.qtd) - Math.abs(b.n - c.qtd))[0];
  let refBase = base;
  if (!outro) {
    // B4000/B500 só têm 1 tanque: usa a família equivalente do B2000
    const alt = PADROES.filter((p) => p.t === 'B2000' && p.v === base.v && p.p === base.p && p.o === base.o);
    const porArr = alt.filter((p) => p.a === (base.a === 'paralelo' ? 'paralelo' : 'linha'));
    const fonte = (porArr.length > 1 ? porArr : alt).sort((a, b) => a.n - b.n);
    if (fonte.length < 2) return null;
    refBase = fonte[0]; outro = fonte[1];
  }
  const A = mapa(secaoDe(refBase, reg)), B = mapa(secaoDe(outro, reg));
  const dn = outro.n - refBase.n;
  const slope = new Map();
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const qa = A.get(k)?.qtd || 0, qb = B.get(k)?.qtd || 0;
    const it = A.get(k) || B.get(k);
    if (ehTanque(it) || fixo(it)) continue;
    const s = (qb - qa) / dn;
    if (Math.abs(s) > 1e-6) slope.set(k, { ...it, s });
  }
  return slope;
}

// kit de um vaporizador adicional em paralelo (estimado a partir das bitolas do padrão)
const VAP_COD = { 100: 'PA0522', 150: 'PA0521', 250: 'PA0541', 300: 'PA0570' };
function kitVaporizador(m, cap) {
  const lista = [...m.values()];
  const maisUsado = (rx) => lista.filter((it) => rx.test(it.desc)).sort((a, b) => b.qtd - a.qtd)[0];
  const vap = lista.find(ehVap);
  const kit = [];
  const add = (it, q) => { if (it) kit.push({ ...it, qtd: q }); };
  add(vap ? { ...vap, cod: VAP_COD[cap] || vap.cod, desc: vap.desc.replace(/\d+ KG\/H/i, `${cap} KG/H`) } : null, 1);
  add(maisUsado(/TRIPARTIDA/i), 2);
  add(maisUsado(/UNI[ÃA]O 300/i) || maisUsado(/UNI[ÃA]O/i), 2);
  add(maisUsado(/NIPLE DUPLO/i), 6);
  add(maisUsado(/T[ÊE] (NPT )?300/i) || maisUsado(/^T[ÊE]/i), 2);
  add(maisUsado(/COTOVELO/i), 2);
  add(lista.find((it) => /SEGURAN/i.test(it.desc)), 1);
  add(maisUsado(/^TUBO/i), 3);
  return kit;
}

const arred = (it) => (it.un === 'mts' ? Math.ceil(it.qtd * 10 - 1e-6) / 10 : Math.max(0, Math.round(it.qtd)));

// kit Pit Stop (abastecimento de empilhadeiras) do padrão PT mais próximo
function kitPitStop(tanque, orient) {
  const pts = PADROES.filter((p) => p.p && secaoPit(p).length);
  const ref = pts.filter((p) => p.t === tanque).sort((a, b) => (a.o === orient ? 0 : 1) - (b.o === orient ? 0 : 1) || a.n - b.n)[0]
    || pts.filter((p) => p.t === 'B2000').sort((a, b) => a.n - b.n)[0];
  return ref ? { ref, itens: secaoPit(ref) } : null;
}
export function montarCentral(c) {
  if (c.pit === 'exclusivo') {
    // tanque somente para o Pit Stop: tanque + lista de peças do pit stop (padrão PT)
    const k = kitPitStop(c.tanque, c.orient);
    if (!k) return { itens: [], req: [], notas: ['Sem padrão de Pit Stop.'], base: null };
    const m = mapa(['Pit Stop', k.itens]);
    for (const [, it] of m) if (ehTanque(it)) { it.qtd = c.qtd; it.desc = `TANQUE MODELO ${c.tanque}${c.orient === 'h' ? 'H' : 'V'}`; }
    const itens = [...m.values()].map((it) => ({ ...it, qtd: it.un === 'mts' ? Math.ceil(it.qtd) : Math.round(it.qtd) })).filter((it) => it.qtd > 0);
    const notas = [`Tanque exclusivo para Pit Stop (abastecimento de empilhadeiras) — lista do Pit Stop do padrão ${k.ref.id}.`];
    if (k.ref.t !== c.tanque) notas.push(`Não há padrão de Pit Stop para ${c.tanque}: usado o de ${k.ref.t}, conferir as válvulas do tanque.`);
    return { itens, req: (k.ref.r || []).map(([q, cod, desc]) => ({ qtd: q, un: 'und', cod, desc })), notas, base: k.ref.id, exato: k.ref.t === c.tanque, secao: 'Pit Stop', obs: k.ref.obs || [] };
  }
  const cand = candidatos(c);
  if (!cand.length) return { itens: [], req: [], notas: ['Sem projeto padrão para este recipiente.'], base: null };
  const base = cand[0].p;
  const reg = c.regulagem || 'A';
  const sec = secaoDe(base, reg, c.pit === 'central');
  const m = mapa(sec);
  const notas = [];
  const est = new Set();
  // Pit Stop interligado na central sem padrão PT: acrescenta a lista do pit stop (sem o tanque)
  if (c.pit === 'central' && !base.p) {
    const k = kitPitStop(c.tanque, c.orient);
    if (k) {
      for (const [q, u, cod, desc] of k.itens) {
        if (/^TANQUE/i.test(desc)) continue;
        const key = cod === '-' ? 'X:' + desc : cod;
        const cur = m.get(key) || { qtd: 0, un: u === 'm' ? 'mts' : 'und', cod: cod === '-' ? '' : cod, desc };
        cur.qtd += q; m.set(key, cur);
      }
      notas.push(`Pit Stop interligado: lista do Pit Stop do padrão ${k.ref.id} acrescentada.`);
    }
  }
  // 1) quantidade de tanques
  if (base.n !== c.qtd) {
    const sl = inclinacao(c, base, reg);
    const dn = c.qtd - base.n;
    if (sl) {
      for (const [k, it] of sl) {
        const cur = m.get(k) || { ...it, qtd: 0 };
        cur.qtd += it.s * dn;
        m.set(k, cur); est.add(k);
      }
      notas.push(`Quantidades ajustadas de ${base.n} para ${c.qtd} tanques a partir dos padrões vizinhos.`);
    } else notas.push(`Não há padrão com ${c.qtd} tanques: lista do padrão de ${base.n} tanque(s), conferir.`);
  }
  for (const [k, it] of m) if (ehTanque(it)) { it.qtd = c.qtd; it.desc = it.desc.replace(/^TANQUE/i, 'TANQUE'); }
  // 2) vaporizadores: troca a capacidade e soma os adicionais em paralelo
  const nVap = c.vap || 0;
  const cap = c.vapCap || base.v || 250;
  if (base.v && nVap > 0 && base.v !== cap) {
    for (const [k, it] of [...m]) if (ehVap(it)) { m.delete(k); const nk = VAP_COD[cap] || k; m.set(nk, { ...it, cod: VAP_COD[cap] || it.cod, desc: it.desc.replace(/\d+ KG\/H/i, `${cap} KG/H`) }); est.add(nk); }
    notas.push(`Padrão de vaporizador ${base.v} kg/h usado como referência para ${cap} kg/h.`);
  }
  const somaKit = (vezes) => {
    for (const it of kitVaporizador(m, cap)) {
      const k = it.cod || 'X:' + it.desc;
      const cur = m.get(k) || { ...it, qtd: 0 };
      cur.qtd += it.qtd * vezes;
      m.set(k, cur); est.add(k);
    }
  };
  if (base.v > 0 && nVap > 1) {
    somaKit(nVap - 1);
    notas.push(`${nVap - 1} vaporizador(es) adicional(is) de ${cap} kg/h em paralelo: válvulas, uniões, niples, tês, cotovelos e tubo estimados.`);
  } else if (!base.v && nVap > 0) {
    const ref = PADROES.find((p) => p.t === c.tanque && p.v > 0) || PADROES.find((p) => p.v > 0);
    const mr = mapa(secaoDe(ref, reg));
    for (const it of kitVaporizador(mr, cap)) { const k = it.cod || 'X:' + it.desc; const cur = m.get(k) || { ...it, qtd: 0 }; cur.qtd += it.qtd * nVap; m.set(k, cur); est.add(k); }
    notas.push(`${nVap} vaporizador(es) de ${cap} kg/h acrescentado(s) (padrão sem vaporizador), com conexões estimadas pelo padrão ${ref.id}.`);
  } else if (base.v > 0 && nVap === 0) {
    for (const [k, it] of [...m]) if (ehVap(it)) m.delete(k);
    notas.push('Vaporizador do padrão retirado conforme escolha (conferir conexões da casa de equipamentos).');
  }
  // 2b) bloqueador de líquido na saída de vapor (após vaporizador/filtro)
  if (c.bloqueador) {
    const lista = [...m.values()];
    const pega = (rx, cod, desc) => { const x = lista.filter((i) => rx.test(i.desc)).sort((a, b) => b.qtd - a.qtd)[0]; return x ? { cod: x.cod, desc: x.desc } : { cod, desc }; };
    const kit = [
      [{ cod: '', desc: 'BLOQUEADOR DE LÍQUIDO (FASE VAPOR) 1" NPT' }, 1],
      [pega(/ESF[ÉE]RICA MONOBLOCO.*1"|ESF[ÉE]RICA.*1''/i, 'PI2201', 'VÁLVULA ESFÉRICA MONOBLOCO DE 600 WOG 1"'), 3],
      [pega(/UNI[ÃA]O 300.*1/i, 'PI2080', "UNIÃO 300 LIBRAS 1''"), 2],
      [pega(/NIPLE DUPLO 300 L.*1"/i, 'PI1260', 'NIPLE DUPLO 300 LBS 1"'), 6],
      [pega(/T[ÊE] NPT 300.*1"/i, 'PI1030', 'TE NPT 300 LIBRAS 1"'), 2],
      [pega(/COTOVELO NPT 150.*1"/i, 'PI0611', 'COTOVELO NPT 150 LIBRAS 1"'), 2],
      [pega(/ESF[ÉE]RICA MONOBLOCO.*1\/2/i, 'PI2190', 'VALVULA ESFÉRICA MONOBLOCO DE 600 WOG 1/2"'), 1],
      [pega(/BUCHA.*1" X 1\/2/i, 'PI1800', 'BUCHA DE REDUÇÃO 1" X 1/2"'), 1],
    ];
    for (const [it, q] of kit) { const k = it.cod || 'X:' + it.desc; const cur = m.get(k) || { ...it, un: 'und', qtd: 0 }; cur.qtd += q; m.set(k, cur); est.add(k); }
    notas.push('Bloqueador de líquido com by-pass (3 válvulas) e dreno 1/2" acrescentado na saída de vapor — estimado (não há padrão Consigaz com bloqueador).');
  }
  // (lista padrão Consigaz: LISTA PADRÃO PARA TOMADA DE ABASTECIMENTO de 1")
  // 2c) rede líquida: tomada de abastecimento a distância (lista padrão Consigaz — material para fase líquida)
  if (c.tomada) {
    const add = (cod, desc, q) => { const k = 'TOM|' + cod; const cur = m.get(k) || { cod, desc, un: 'und', qtd: 0, grp: 'tomada' }; cur.qtd += q; m.set(k, cur); };
    for (const [cod, desc, q] of KIT_TOMADA) add(cod, desc, q);
    notas.push('Rede líquida: tomada de abastecimento de 1" (lista padrão de fase líquida). O tubo da rede líquida sai do desenho.');
  }
  // 2d) ligação da rede líquida nos tanques: material por tanque × quantidade de tanques (lista separada)
  if (c.ligLiq || c.tomada) {
    const add = (cod, desc, q) => { const k = 'TQ|' + cod; const cur = m.get(k) || { cod, desc, un: 'und', qtd: 0, grp: 'tanque' }; cur.qtd += q; m.set(k, cur); };
    for (const [cod, desc, qq] of KIT_TOMADA_TANQUE) add(cod, desc, qq * c.qtd);
    notas.push(`Rede líquida: ligação nos tanques — ${c.qtd} tanque${c.qtd > 1 ? 's' : ''} × ${KIT_TOMADA_TANQUE.length} peças (lista padrão "material por tanque dentro da central").`);
  }
  // 3) filtro P90
  const temF = [...m.values()].some(ehFiltroP90);
  if (c.filtro && !temF) {
    m.set('PI2900', { qtd: 1, un: 'und', cod: 'PI2900', desc: 'FILTRO P-90' });
    for (const [cod, desc, q] of [['PI2201', 'VÁLVULA ESFÉRICA MONOBLOCO DE 600 WOG 1"', 2], ['PI2051', 'UNIÃO 150 LIBRAS 1"', 2]]) {
      const cur = m.get(cod) || { qtd: 0, un: 'und', cod, desc };
      cur.qtd += q; m.set(cod, cur); est.add(cod);
    }
    est.add('PI2900');
    notas.push('Filtro P-90 acrescentado (padrão sem filtro): válvulas e uniões de entrada/saída estimadas.');
  }
  if (!c.filtro && temF) { for (const [k, it] of m) if (ehFiltroP90(it)) m.delete(k); notas.push('Filtro P-90 do padrão retirado conforme escolha.'); }
  if (base.a !== (c.arranjo || base.a)) notas.push(`Não há padrão "${ARRANJOS[c.arranjo]}" para ${c.tanque}: usado "${ARRANJOS[base.a]}".`);
  const itens = [...m.entries()].map(([k, it]) => ({ ...it, qtd: arred(it), estimado: est.has(k) })).filter((it) => it.qtd > 0);
  const req = (base.r || []).map(([q, cod, desc]) => ({ qtd: q, cod: cod === '-' ? '' : cod, desc }));
  return { itens, req, notas, base: base.id, exato: base.n === c.qtd && cand[0].custo < 5 && nVap === (base.v ? 1 : 0) && !c.bloqueador && base.v === (nVap ? cap : base.v), secao: sec[0], obs: base.obs || [] };
}
