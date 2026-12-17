// Peças do catálogo que servem num tubo (família + diâmetro).
// mesmo: só aquele tubo (pode ter rosca do próprio tubo, ex.: 20 mm x 1/2")
// reducoes: reduções, adaptadores e transições para outro tubo/bitola
import { FAMILIAS, MC_FEMEA, MC_COT_FEMEA, MC_COT_MACHO } from './rules.js';
import { bitolasDe, formaDe } from './CatalogoPeca.jsx';

const sa = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ACO = ['aco_npt', 'aco_npt300', 'aco_solda', 'liquida'];
const FORA = /^(tubo|suporte|abracadeira|fita|veda|teflon|tinta|graxa|parafuso|bucha de nylon|chumbador)/;
const OUTRO_MAT = { multicamada: /cobre|eletros|pead|pex/, cobre: /multi|eletros|pead|pex/, pead: /multi|pex/ };
const MAT = { multicamada: /multi/, cobre: /cobre/, pead: /eletros|pead|\bpe\b|pe100|polietileno|\bef\b|valvula de bloqueio \d+ ?mm/ };

const mmDe = (t) => [...t.matchAll(/(\d+)\s*mm/g)].map((m) => m[1]);

export function tipoPeca(desc) {
  const t = sa(desc);
  if (/^cotovelo|^curva/.test(t)) return 'cotovelo';
  if (/^te\b|^te\s/.test(t)) return 'te';
  if (/^luva|^uniao/.test(t)) return 'luva';
  if (/^conector|^adaptador|^terminal/.test(t)) return 'conector';
  if (/^niple/.test(t)) return 'niple';
  if (/^bucha|^reduc/.test(t)) return 'reducao';
  if (/^cap\b|^tampao|^plug/.test(t)) return 'tampao';
  if (/^valv|^registro/.test(t)) return 'valvula';
  return 'outra';
}

export function pecasDoTubo(catalogo, fam, diam) {
  const mesmo = [], reducoes = [];
  const F = FAMILIAS[fam], D = F?.diametros?.[diam] || {};
  const padrao = new Set(Object.values(D).filter((v) => typeof v === 'string'));
  for (const c of catalogo || []) {
    const t = sa(c.desc);
    if (FORA.test(t) || c.cod === D.tubo) continue;
    if (MAT[fam]) {
      if (!MAT[fam].test(t)) continue;
      const mm = mmDe(t);
      if (!mm.includes(String(diam))) continue;
      const transicao = /\(pe x|x cobre|x aco|pe x/.test(t) || (OUTRO_MAT[fam] && OUTRO_MAT[fam].test(t.replace(MAT[fam], '')) && fam !== 'pead');
      (mm.every((x) => x === String(diam)) && !transicao && !/redu/.test(t) ? mesmo : reducoes).push(c);
    } else if (ACO.includes(fam)) {
      if (/multi|cobre|eletros|pead|pex|\bpe\b/.test(t)) continue;
      if (fam !== 'aco_solda' && /\bsold/.test(t) && !/npt/.test(t)) continue;
      const bs = bitolasDe(c.desc), alvo = String(diam).replace(/"/g, '').trim().replace(/\s+/, '-');
      if (!bs.includes(alvo)) continue;
      if (fam !== 'aco_solda' && /sch ?40/.test(t) && !/npt|rosc|150|300/.test(t)) continue;
      if (/redu|bucha/.test(t)) { reducoes.push(c); continue; }
      (bs.every((b) => b === alvo) ? mesmo : reducoes).push(c);
    }
  }
  const ordem = { cotovelo: 0, te: 1, luva: 2, conector: 3, niple: 4, tampao: 5, valvula: 6, reducao: 7, outra: 8 };
  const nota = (c) => (padrao.has(c.cod) ? -10 : 0) + (ordem[tipoPeca(c.desc)] ?? 9) + (/admiss|continental/.test(sa(c.desc)) ? 20 : 0) + (fam === 'aco_npt' && /300/.test(c.desc) ? 3 : 0);
  mesmo.sort((a, b) => nota(a) - nota(b));
  reducoes.sort((a, b) => nota(a) - nota(b));
  return { mesmo, reducoes };
}

// válvulas, P13, plugues e tampões da rosca da ponta (para o fim do tubo)
export function acabamentosRosca(catalogo, rosca) {
  const alvo = String(rosca || '1/2"').replace(/"/g, '').trim().replace(/\s+/, '-');
  return (catalogo || []).filter((c) => {
    const f = formaDe(c.desc);
    if (!['p13', 'valvula', 'tampao', 'flexivel'].includes(f)) return false;
    const bs = bitolasDe(c.desc);
    return bs.length && bs.every((b) => b === alvo);
  });
}

// combos prontos do fim do tubo, montados para o tubo do trecho
export function combosFim(catalogo, fam, diam, rosca) {
  const cat = catalogo || [];
  const alvo = String(rosca || '1/2"').replace(/"/g, '').trim().replace(/\s+/, '-');
  const existe = (cod) => cod && cat.some((c) => c.cod === cod);
  const p13 = (cat.filter((c) => formaDe(c.desc) === 'p13' && !/tamp/i.test(c.desc)).find((c) => bitolasDe(c.desc)[0] === alvo) || {}).cod;
  const { mesmo } = pecasDoTubo(cat, fam, diam);
  const achar = (rx) => mesmo.find((c) => rx.test(sa(c.desc)) && bitolasDe(c.desc).includes(alvo))?.cod;
  let cotF, conF;
  if (fam === 'multicamada') {
    cotF = achar(/^cotovelo.*rosca femea/);
    conF = MC_FEMEA[diam]?.[rosca] || achar(/^conector.*rosca femea/);
  } else if (fam === 'cobre') {
    cotF = achar(/^cotovelo.*(rf|femea)/) || achar(/^cotovelo.*x/);
    conF = achar(/^conector.*(rf|femea)/);
  } else if (ACO.includes(fam)) {
    cotF = FAMILIAS[fam]?.diametros?.[diam]?.cotovelo || achar(/^cotovelo/);
    conF = FAMILIAS[fam]?.diametros?.[diam]?.luva || achar(/^luva/);
  }
  const lista = [];
  if (p13 && existe(cotF)) lista.push({ id: 'cot_p13', nome: 'Cotovelo + P13', pecas: [{ cod: cotF, desenho: 'cotovelo' }, { cod: p13, desenho: 'p13' }] });
  if (p13 && existe(conF)) lista.push({ id: 'so_p13', nome: 'Só P13', pecas: [{ cod: conF, desenho: 'conexao' }, { cod: p13, desenho: 'p13' }] });
  return lista;
}

export const ACABA = ['p13', 'valvula', 'tampao', 'flexivel', 'regulador'];
export const temAcabamento = (n) => (n?.pecas || []).some((p) => ACABA.includes(p.desenho));

// ---- o que vai na ponta (receitas simples) ----
export const RECEITAS = [
  { id: 'tampao', nome: 'Plugado', sub: 'só fechar a ponta', ic: '⛔' },
  { id: 'valvula', nome: 'Válvula + plugue', sub: 'ponto para o futuro', ic: '🔴' },
  { id: 'p13', nome: 'Válvula P13', sub: 'botijão / regulador P13', ic: '🟡' },
  { id: 'aparelho', nome: 'Aparelho', sub: 'válvula + flexível', ic: '🍳' },
  { id: 'regulador', nome: 'Regulador', sub: 'equipamento', ic: '🔵' },
  { id: 'tomada', nome: 'Kit tomada', sub: 'abastecimento 1" (líquida)', ic: '⛽', liquida: true },
];

export function receitaDoNo(n) {
  if (!n) return null;
  if (n.tipo === 'tampao') return 'tampao';
  if (n.tipo === 'equipamento' && n.equip === 'tomada') return 'tomada';
  if (n.tipo === 'equipamento' && (n.equip || 'regulador') === 'regulador') return 'regulador';
  if (n.tipo === 'ponto') return n.valvTipo === 'p13' ? 'p13' : n.flex || n.aparelho ? 'aparelho' : 'valvula';
  return null;
}

const alvoR = (r) => String(r || '1/2"').replace(/"/g, '').trim().replace(/\s+/, '-');
export function p13De(cat, rosca) {
  const a = alvoR(rosca), lst = (cat || []).filter((c) => /p13/i.test(c.desc));
  return {
    valv: lst.find((c) => !/tamp/i.test(c.desc) && bitolasDe(c.desc)[0] === a)?.cod || '',
    tamp: lst.find((c) => /tamp/i.test(c.desc) && bitolasDe(c.desc)[0] === a)?.cod || '',
  };
}
export const cotDirPadrao = (dir) => (dir && Math.abs(dir[2]) > 0.5 ? '+x' : '-z');

// patch completo do nó para a receita (rid) com ou sem cotovelo
export function patchReceita(cat, ctx, rid, cot, cotDir, aparelho = '') {
  if (rid === 'tampao') return { tipo: 'tampao' };
  if (rid === 'regulador') return { tipo: 'equipamento', equip: 'regulador' };
  const fam = ctx?.fam, diam = ctx?.diam, r = ctx?.rosca || '1/2"', D = FAMILIAS[fam]?.diametros?.[diam] || {};
  const { mesmo } = pecasDoTubo(cat, fam, diam);
  const a = alvoR(r), achar = (rx) => mesmo.find((c) => rx.test(sa(c.desc)) && bitolasDe(c.desc).includes(a))?.cod || '';
  const ACO_ = ['aco_npt', 'aco_npt300', 'aco_solda', 'liquida'].includes(fam);
  const p = { tipo: 'ponto', valvTipo: 'reta', valvCod: '', plugCod: '', conCod: '', cotCod: '', cotDir: '', flex: rid === 'aparelho', aparelho: rid === 'aparelho' ? aparelho : '' };
  const dirC = cot ? cotDir || cotDirPadrao(ctx?.dir) : '';
  if (rid === 'p13') {
    const P = p13De(cat, r);
    Object.assign(p, { valvTipo: 'p13', valvCod: P.valv, plugCod: P.tamp || '-' });
    if (fam === 'multicamada') { if (cot) Object.assign(p, { conCod: '-', cotCod: MC_COT_FEMEA[diam]?.[r] || achar(/^cotovelo.*femea/), cotDir: dirC }); else p.conCod = MC_FEMEA[diam]?.[r] || achar(/^conector.*femea/); }
    else if (fam === 'cobre') { p.conCod = achar(/^conector.*(rf|femea)/); if (cot) Object.assign(p, { cotCod: D.cotovelo || achar(/^cotovelo/), cotDir: dirC }); }
    else if (ACO_) { if (cot) Object.assign(p, { conCod: '-', cotCod: D.cotovelo || achar(/^cotovelo/), cotDir: dirC }); else p.conCod = D.luva || achar(/^luva/); }
    return p;
  }
  if (cot) {
    if (fam === 'multicamada') Object.assign(p, { conCod: '-', cotCod: MC_COT_MACHO[diam]?.[r] || achar(/^cotovelo.*macho/), cotDir: dirC });
    else if (ACO_) { const nip = (cat || []).find((c) => /^niple duplo/i.test(c.desc) && bitolasDe(c.desc)[0] === a)?.cod || ''; Object.assign(p, { conCod: nip, cotCod: D.cotovelo || achar(/^cotovelo/), cotDir: dirC }); }
    else Object.assign(p, { cotCod: D.cotovelo || achar(/^cotovelo/), cotDir: dirC });
  }
  return p;
}

// conexões de rosca (aço/latão) da bitola da ponta: niple, luva, cotovelo NPT, bucha… (depois do conector)
export function pecasRosca(catalogo, rosca) {
  const alvo = String(rosca || '1/2"').replace(/"/g, '').trim().replace(/\s+/, '-');
  return (catalogo || []).filter((c) => {
    const t = sa(c.desc);
    if (/multi|cobre|eletros|pead|pex|\bpe\b|sch ?40|solda/.test(t) || FORA.test(t)) return false;
    if (!['cotovelo', 'te', 'luva', 'niple', 'reducao', 'tampao', 'conector'].includes(tipoPeca(c.desc))) return false;
    const bs = bitolasDe(c.desc);
    return bs.length && bs.includes(alvo);
  });
}
