// Croqui (planta vista de cima, em metros): rua, calçada, divisa, edificações, pisos, central, bobtail, mangueira, cotas, setas e textos.
// Usado dentro da Avaliação do local (já vem com a central e os objetos da foto) e na aba Croqui (só o croqui).
import React, { createContext, forwardRef, useContext, useEffect, useMemo, useRef, useState } from 'react';
const FS = createContext(1); // aumenta os textos quando o desenho está pequeno na tela/folha
import { TIPOS_OBJ } from './afastamentos.js';
import { LOGO, LOGO_W, LOGO_H } from './logo.js';
import { supa } from './supa.js';
import { layoutCentral } from './Sheet.jsx';
import Ic from './icones.jsx';
import { EscolhaCentral } from './Editor.jsx';

const fmt = (n, d = 2) => (Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '–');
const r1 = (v) => Math.round(v * 10) / 10;
const uid = () => Math.random().toString(36).slice(2, 9);
const num = (t) => Number(String(t ?? '').replace(',', '.')) || 0;

// ── símbolos (tamanho real em metros) e o afastamento que cada um pede da central
export const SIMBOLOS = {
  bobtail: { nome: 'Bobtail', w: 9, h: 2.5, g: 'gas' },
  tomada: { nome: 'Tomada de abastecimento', w: 0.7, h: 0.4, g: 'gas' },
  extintor: { nome: 'Extintor', w: 0.4, h: 0.4, g: 'gas' },
  placa: { nome: 'Placa de sinalização', w: 0.8, h: 0.15, g: 'gas' },
  hidrante: { nome: 'Hidrante', w: 0.5, h: 0.5, g: 'gas' },
  janela: { nome: 'Janela', w: 1.2, h: 0.2, req: 'janela', g: 'edif' },
  porta: { nome: 'Porta', w: 0.9, h: 0.2, req: 'porta', g: 'edif' },
  portao: { nome: 'Portão', w: 3, h: 0.25, g: 'edif' },
  ventilacao: { nome: 'Ventilação', w: 0.6, h: 0.2, req: 'ventilacao', g: 'edif' },
  ar_cond: { nome: 'Ar-condicionado', w: 0.9, h: 0.4, req: 'ar_cond', g: 'edif' },
  chama: { nome: 'Churrasqueira / forno', w: 1, h: 0.8, req: 'chama', g: 'edif' },
  guarita: { nome: 'Guarita', w: 2, h: 2, g: 'edif' },
  pilar: { nome: 'Pilar', w: 0.3, h: 0.3, g: 'edif' },
  poste: { nome: 'Poste de luz', w: 0.4, h: 0.4, req: 'iluminacao', g: 'eletr' },
  transformador: { nome: 'Transformador', w: 1.2, h: 0.8, req: 'eletrico', g: 'eletr' },
  padrao: { nome: 'Padrão de energia', w: 0.6, h: 0.3, req: 'eletrico', g: 'eletr' },
  eletrico: { nome: 'Ponto elétrico / painel', w: 0.6, h: 0.3, req: 'eletrico', g: 'eletr' },
  ralo: { nome: 'Ralo / bueiro', w: 0.4, h: 0.4, req: 'ralo', g: 'outros' },
  caixa_gordura: { nome: 'Caixa de gordura', w: 0.6, h: 0.6, req: 'ralo', g: 'outros' },
  caixa_agua: { nome: "Caixa d'água", w: 1.6, h: 1.6, g: 'outros' },
  arvore: { nome: 'Árvore', w: 3, h: 3, g: 'outros' },
  norte: { nome: 'Norte', w: 1.6, h: 1.6, g: 'outros' },
};
const GRUPOS_SIMB = { gas: 'Gás', edif: 'Edificação', eletr: 'Elétrica', outros: 'Outros' };
// estilos de linha da ferramenta Divisa (com afastamento quando é elétrico)
export const LINHAS = { divisa: { nome: 'Divisa' }, alambrado: { nome: 'Cerca / alambrado' }, cercaEl: { nome: 'Cerca elétrica', req: 3 }, redeEl: { nome: 'Rede elétrica aérea', req: 1.8 }, grade: { nome: 'Grade' } };
// tubos (mesmos materiais e cores do isométrico)
export const TUBOS = {
  multicamada: { nome: 'Multicamada', d: [16, 20, 26, 32], u: 'mm', cor: ['#7d7000', '#e6d80c', '#fffbd2'], con: ['#a07419', '#e9c86e'] },
  cobre: { nome: 'Cobre', d: [15, 22, 28, 35, 42, 54], u: 'mm', cor: ['#4f5a0c', '#b5bf2a', '#f2f6c6'], con: ['#9a5027', '#f2a77a'] },
  aco_npt: { nome: 'Aço', d: ['1/2"', '3/4"', '1"', '1 1/4"', '1 1/2"', '2"'], u: '', cor: ['#5a3d08', '#b8862a', '#f4dfb2'], con: ['#535b64', '#a3abb4'] },
  pead: { nome: 'PEAD', d: [20, 32, 40, 50, 63], u: 'mm', cor: ['#5e4300', '#c99a12', '#f6e2a6'], con: ['#2b2b2b', '#7a7a7a'], ent: true },
  liquida: { nome: 'Rede líquida', d: ['3/4"', '1"', '1 1/4"'], u: '', cor: ['#8f969c', '#ffffff', '#ffffff'], con: ['#9a3412', '#f97316'] },
};
const nomeKit = (k) => `${k.qtd || 1}×${k.tanque}${k.orient === 'h' ? ' H' : ''}${k.vap ? ` + ${k.vap} vap.` : ''}${k.filtro ? ' + filtro' : ''}${k.bloqueador ? ' + bloq.' : ''}`;
const nomeTubo = (it) => { const f = TUBOS[it.fam || 'multicamada'] || TUBOS.multicamada; return `${f.nome} ${it.diam ?? f.d[1] ?? f.d[0]}${f.u ? ' ' + f.u : ''}`; };
export const TEXTURAS = { grama: 'Gramado', paver: 'Paver', concreto: 'Concreto', asfalto: 'Asfalto', terra: 'Terra / brita' };
const FERR = [
  ['sel', 'Mover'], ['edif', 'Edificação'], ['piso', 'Piso'], ['rua', 'Rua'], ['divisa', 'Divisa'], ['muro', 'Muro'], ['texto', 'Texto'],
  ['central', 'Central'], ['bobtail', 'Bobtail'], ['mang', 'Mangueira'], ['tubo', 'Tubo'], ['cota', 'Cota'], ['seta', 'Seta'], ['simb', 'Símbolo'],
];
const MED = createContext(false); // mostrar o tamanho de cada coisa
const HIT = createContext(0); // largura da área de toque em volta de linhas e itens pequenos (só no editor)

// ── geometria
const rot = ([x, y], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
const cantos = (it) => { const a = ((it.rot || 0) * Math.PI) / 180, hw = (it.w || 1) / 2, hh = (it.h || 1) / 2; return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map((p) => { const q = rot(p, a); return [it.x + q[0], it.y + q[1]]; }); };
const compr = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
// curva suave pelos pontos (mangueira)
const caminhoSuave = (pts) => { if (pts.length < 3) return 'M' + pts.map((p) => p.join(' ')).join(' L'); let d = `M${pts[0][0]} ${pts[0][1]}`; for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; d += ` Q${pts[i][0]} ${pts[i][1]} ${m[0]} ${m[1]}`; } const l = pts[pts.length - 1]; return d + ` L${l[0]} ${l[1]}`; };
const comprSuave = (pts) => { if (pts.length < 3) return compr(pts); const s = []; const P = (t, a, b, c) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * b[0] + t * t * c[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * b[1] + t * t * c[1]]; let ini = pts[0]; s.push(ini); for (let i = 1; i < pts.length - 1; i++) { const fim = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; for (let k = 1; k <= 12; k++) s.push(P(k / 12, ini, pts[i], fim)); ini = fim; } s.push(pts[pts.length - 1]); return compr(s); };
// distância de um ponto à central (retângulo girado)
function distCentral(p, c) { const a = (-(c.rot || 0) * Math.PI) / 180, q = rot([p[0] - c.x, p[1] - c.y], a); return Math.hypot(Math.max(Math.abs(q[0]) - c.w / 2, 0), Math.max(Math.abs(q[1]) - c.h / 2, 0)); }
// ponto da central (retângulo girado) mais perto de p
function pertoCentral(c, p) { const a = ((c.rot || 0) * Math.PI) / 180, q = rot([p[0] - c.x, p[1] - c.y], -a), l = [Math.max(-c.w / 2, Math.min(c.w / 2, q[0])), Math.max(-c.h / 2, Math.min(c.h / 2, q[1]))], w = rot(l, a); return [c.x + w[0], c.y + w[1]]; }
// pontos de amostra do contorno de um item (para achar a menor distância até a central)
function amostras(it) {
  const seg = (a, b, out) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.1)); for (let i = 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
  const out = [];
  if (it.t === 'rua' && it.pts) { const off = (it.larg || 7) / 2 + (it.calc ?? 2); for (let i = 1; i < it.pts.length; i++) { const a = it.pts[i - 1], b = it.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; for (const sg of [1, -1]) seg([a[0] + n[0] * off * sg, a[1] + n[1] * off * sg], [b[0] + n[0] * off * sg, b[1] + n[1] * off * sg], out); } return out; }
  if (it.pts) { for (let i = 1; i < it.pts.length; i++) seg(it.pts[i - 1], it.pts[i], out); return out; }
  const S = it.t === 'simb' ? SIMBOLOS[it.k] : null, w = it.w || S?.w, h = it.h || S?.h;
  if (w && h) { const cs = cantos({ ...it, w, h }); for (let i = 0; i < 4; i++) seg(cs[i], cs[(i + 1) % 4], out); return out; }
  return [[it.x, it.y]];
}
export function cotaEntre(c, it) {
  let best = null;
  for (const p of amostras(it)) { const q = pertoCentral(c, p), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { d, a: q, b: p }; }
  for (const q of cantos(c)) for (const p of amostras(it)) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best.d) best = { d, a: q, b: p }; }
  return best;
}
// cotas automáticas seguem a central e o item quando eles se mexem
export function resolverCotas(itens) {
  const por = Object.fromEntries(itens.map((i) => [i.id, i]));
  return itens.flatMap((i) => {
    if (i.t !== 'cota' || !i.auto) return [i];
    const c = por[i.auto.a]; if (!c) return [];
    if (i.auto.dim) { const cs = cantos(c), an = ((c.rot || 0) * Math.PI) / 180, off = 0.7; const [p, q, n] = i.auto.dim === 'w' ? [cs[0], cs[1], [Math.sin(an), -Math.cos(an)]] : [cs[1], cs[2], [Math.cos(an), Math.sin(an)]]; return [{ ...i, ref: [c.x, c.y], pts: [[p[0] + n[0] * off, p[1] + n[1] * off], [q[0] + n[0] * off, q[1] + n[1] * off]] }]; }
    const o = por[i.auto.b]; if (!o) return [];
    const r = cotaEntre(c, o); if (!r || r.d < 0.05) return [];
    return [{ ...i, ref: [c.x, c.y], pts: [r.a, r.b] }];
  });
}
export function caixaItens(itens0) {
  const itens = resolverCotas(itens0);
  const xs = [], ys = [];
  for (const it of itens) {
    const S = it.t === 'simb' ? SIMBOLOS[it.k] : null;
    const pts = it.pts || (S ? cantos({ ...it, w: (it.w || S.w) + 0.6, h: (it.h || S.h) + 1.2 }) : it.w ? cantos(it) : it.t === 'texto' ? cantos({ ...it, w: String(it.nome || 'Texto').length * (it.tam || 0.6) * 0.62 * (it.ft || 1), h: (it.tam || 0.6) * 1.4 }) : [[it.x, it.y]]);
    const m = it.t === 'rua' ? (it.larg || 7) / 2 + (it.calc ?? 2) : it.t === 'central' ? (it.zonas === true ? 3.2 : 1.2) : it.t === 'texto' || S ? 0.2 : 0.8;
    for (const p of pts) { xs.push(p[0] - m, p[0] + m); ys.push(p[1] - m, p[1] + m); }
  }
  if (!xs.length) return [0, 0, 30, 20];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// afastamentos que não atendem (símbolo × central)
export function conflitos(itens) {
  const cs = itens.filter((i) => i.t === 'central'), out = [];
  for (const s of itens) {
    const k = s.t === 'simb' ? SIMBOLOS[s.k]?.req : null; if (!k) continue;
    for (const c of cs) { const d = distCentral([s.x, s.y], c), req = TIPOS_OBJ[k]?.req || 3; if (d < req) out.push({ id: s.id, c: c.id, d, req, nome: s.nome || SIMBOLOS[s.k].nome }); }
  }
  for (const l of itens) {
    const req = l.t === 'divisa' ? LINHAS[l.estilo]?.req : null; if (!req) continue;
    for (const c of cs) { let d = 1e9; for (let k = 1; k < l.pts.length; k++) { const a = l.pts[k - 1], b = l.pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.2)); for (let q = 0; q <= n; q++) d = Math.min(d, distCentral([a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n], c)); } if (d < req) out.push({ id: l.id, c: c.id, d, req, nome: l.nome || LINHAS[l.estilo].nome }); }
  }
  return out;
}
const mangs = (itens) => itens.filter((i) => i.t === 'mang').map((m) => comprSuave(m.pts));

// ── desenho de cada item (em metros)
function Defs() {
  return (
    <defs>
      <pattern id="cq-grama" patternUnits="userSpaceOnUse" width="0.8" height="0.8"><rect width="0.8" height="0.8" fill="#9bd77e" /><circle cx="0.2" cy="0.25" r="0.18" fill="#8acb6c" /><circle cx="0.6" cy="0.6" r="0.2" fill="#a9df8d" /><path d="M0.12 0.5l0.04-0.14l0.04 0.14M0.5 0.22l0.04-0.14l0.04 0.14M0.66 0.42l0.03-0.1l0.03 0.1M0.28 0.75l0.03-0.1l0.03 0.1" stroke="#4d9a35" strokeWidth="0.025" fill="none" /></pattern>
      <pattern id="cq-paver" patternUnits="userSpaceOnUse" width="0.4" height="0.4"><rect width="0.4" height="0.4" fill="#a8a29e" />{[[0, 0, 0.2, 0.1, '#c9b8a6'], [0.2, 0, 0.2, 0.1, '#bfae9b'], [0.1, 0.1, 0.2, 0.1, '#d3c3b1'], [-0.1, 0.1, 0.2, 0.1, '#c4b29f'], [0.3, 0.1, 0.2, 0.1, '#c4b29f'], [0, 0.2, 0.2, 0.1, '#bba994'], [0.2, 0.2, 0.2, 0.1, '#cdbca9'], [0.1, 0.3, 0.2, 0.1, '#c2b09c'], [-0.1, 0.3, 0.2, 0.1, '#d1c0ad'], [0.3, 0.3, 0.2, 0.1, '#d1c0ad']].map(([x, y, w, h, c], i) => <rect key={i} x={x + 0.008} y={y + 0.008} width={w - 0.016} height={h - 0.016} rx="0.012" fill={c} />)}</pattern>
      <pattern id="cq-concreto" patternUnits="userSpaceOnUse" width="0.8" height="0.8"><rect width="0.8" height="0.8" fill="#eceeef" /><circle cx="0.2" cy="0.3" r="0.02" fill="#b8bec3" /><circle cx="0.6" cy="0.1" r="0.015" fill="#b8bec3" /><circle cx="0.5" cy="0.6" r="0.025" fill="#c4c9cd" /></pattern>
      <pattern id="cq-asfalto" patternUnits="userSpaceOnUse" width="0.5" height="0.5"><rect width="0.5" height="0.5" fill="#3b3f45" /><circle cx="0.1" cy="0.2" r="0.02" fill="#50555c" /><circle cx="0.35" cy="0.4" r="0.02" fill="#50555c" /></pattern>
      <pattern id="cq-terra" patternUnits="userSpaceOnUse" width="0.5" height="0.5"><rect width="0.5" height="0.5" fill="#ead9bf" /><circle cx="0.12" cy="0.15" r="0.03" fill="#c9ad85" /><circle cx="0.38" cy="0.35" r="0.035" fill="#c9ad85" /></pattern>
      <linearGradient id="cq-tanque" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#aeb8c5" /><stop offset="0.22" stopColor="#e9eef3" /><stop offset="0.45" stopColor="#ffffff" /><stop offset="0.75" stopColor="#dfe5ec" /><stop offset="1" stopColor="#9aa6b4" /></linearGradient>
      <radialGradient id="cq-tampo" cx="0.38" cy="0.35" r="0.7"><stop offset="0" stopColor="#ffffff" /><stop offset="0.6" stopColor="#e5eaf0" /><stop offset="1" stopColor="#a3afbd" /></radialGradient>
      <pattern id="cq-brita" patternUnits="userSpaceOnUse" width="0.4" height="0.4"><rect width="0.4" height="0.4" fill="#e7e5e4" /><circle cx="0.1" cy="0.12" r="0.04" fill="#c8c3bd" /><circle cx="0.3" cy="0.28" r="0.035" fill="#b8b2ab" /><circle cx="0.26" cy="0.06" r="0.025" fill="#d6d3d1" /></pattern>
      <linearGradient id="cq-cabine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b3040f" /><stop offset="0.4" stopColor="#ef2b35" /><stop offset="1" stopColor="#a1030c" /></linearGradient>
      <linearGradient id="cq-vidro" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#1e3a5f" /><stop offset="1" stopColor="#4b77a8" /></linearGradient>
      <marker id="cq-seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke" /></marker>
    </defs>
  );
}
// central vista de cima a partir do kit escolhido (mesmo layout do isométrico): abrigo de alvenaria ou área com tela
export function cqDaCentral(kit) {
  try { const L = layoutCentral({ ...kit, rot: 0 }); return { w: L.RW, h: L.RD }; } catch { return null; }
}
function Tanque({ x, y, D, L, horiz }) {
  if (horiz) return <g><rect x={x - L / 2} y={y - D / 2} width={L} height={D} rx={D / 2} fill="url(#cq-tanque)" stroke="#64748b" strokeWidth={0.03} /><rect x={x - L / 2 + D * 0.3} y={y - 0.04} width={L - D * 0.6} height={0.08} fill="#e30613" opacity={0.85} /><circle cx={x} cy={y} r={Math.min(0.14, D * 0.18)} fill="#e2e8f0" stroke="#475569" strokeWidth={0.03} /></g>;
  return <g><circle cx={x + 0.03} cy={y + 0.04} r={D / 2} fill="#0f172a" opacity={0.15} /><circle cx={x} cy={y} r={D / 2} fill="url(#cq-tampo)" stroke="#64748b" strokeWidth={0.03} /><circle cx={x} cy={y} r={D * 0.22} fill="none" stroke="#e30613" strokeWidth={0.035} /><circle cx={x} cy={y} r={D * 0.09} fill="#94a3b8" stroke="#475569" strokeWidth={0.02} /></g>;
}
function CentralPlanta({ it }) {
  let Lc = null; try { if (it.kit) Lc = layoutCentral({ ...it.kit, rot: 0 }); } catch { Lc = null; }
  if (!Lc) { // sem modelo: retângulo simples com recipientes
    const n = Math.max(1, Math.min(it.qtd || 1, 12));
    return <g><rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill="#f1f5f9" stroke="#475569" strokeWidth={0.08} />{Array.from({ length: n }, (_, i) => <Tanque key={i} x={-it.w / 2 + (it.w * (i + 0.5)) / n} y={0} D={Math.min(it.w / n, it.h) * 0.7} />)}</g>;
  }
  const sx = it.w / Lc.RW, sy = it.h / Lc.RD;
  const W = Lc.RW, D = Lc.RD;
  let corpo;
  if (Lc.abrigo) {
    const e = Lc.e, t = Lc.t, mods = Lc.modulos || [[e, W - e]];
    const yCol = e + 0.12;
    corpo = <g>
      <rect x={0} y={0} width={W} height={D} fill="url(#cq-concreto)" />
      {/* paredes: fundo e laterais; frente com portas de grade */}
      <rect x={0} y={0} width={W} height={e} fill="#b45309" /><rect x={0} y={0} width={e} height={D} fill="#b45309" /><rect x={W - e} y={0} width={e} height={D} fill="#b45309" />
      {mods.slice(0, -1).map((m, i) => <rect key={i} x={m[1]} y={0} width={e} height={D} fill="#b45309" />)}
      <rect x={0} y={0} width={W} height={D} fill="none" stroke="#7c2d12" strokeWidth={0.03} />
      {mods.map((m, i) => <g key={'p' + i}><line x1={m[0]} y1={D - 0.03} x2={m[1]} y2={D - 0.03} stroke="#334155" strokeWidth={0.05} strokeDasharray="0.06 0.05" /><path d={`M${m[0]} ${D} A${(m[1] - m[0]) / 2} ${(m[1] - m[0]) / 2} 0 0 0 ${(m[0] + m[1]) / 2} ${D - (m[1] - m[0]) / 2}`} fill="none" stroke="#94a3b8" strokeWidth={0.02} strokeDasharray="0.06 0.05" /></g>)}
      <line x1={e + 0.05} y1={yCol} x2={W - e - 0.05} y2={yCol} stroke="#f59e0b" strokeWidth={0.06} />
      {(Lc.cil || Lc.pos).map((q, i) => <g key={i}><path d={`M${q[0]} ${q[1] - t.D * 0.3} V${yCol}`} stroke="#64748b" strokeWidth={0.03} /><Tanque x={q[0]} y={q[1]} D={t.D} /></g>)}
      <rect x={W - e - 0.32} y={yCol - 0.1} width={0.22} height={0.2} rx={0.04} fill="#2563eb" />
    </g>;
  } else {
    const tt = Lc.tt || Lc.t, FW = Lc.FW, FD = Lc.FD;
    const postes = []; for (let x = 0; x <= FW + 0.01; x += Math.max(0.8, FW / Math.round(FW / 2))) postes.push([x, 0], [x, FD]); for (let y = 0; y <= FD + 0.01; y += Math.max(0.8, FD / Math.round(FD / 2))) postes.push([0, y], [FW, y]);
    corpo = <g>
      <rect x={0} y={0} width={FW} height={FD} fill="url(#cq-brita)" />
      <rect x={0} y={0} width={FW} height={FD} fill="none" stroke="#15803d" strokeWidth={0.05} strokeDasharray="0.12 0.08" />
      {postes.map((p, i) => <rect key={i} x={p[0] - 0.05} y={p[1] - 0.05} width={0.1} height={0.1} fill="#166534" />)}
      <rect x={FW / 2 - 0.6} y={FD - 0.04} width={1.2} height={0.08} fill="#f8fafc" stroke="#166534" strokeWidth={0.03} />
      {Lc.tanques.map((q, i) => <g key={i} opacity={Lc.c.local && Lc.c.local !== 'superficie' ? 0.55 : 1}><Tanque x={q[0]} y={q[1]} D={tt.D} L={tt.L} horiz={Lc.horiz} />{Lc.c.local && Lc.c.local !== 'superficie' && (Lc.horiz ? <rect x={q[0] - tt.L / 2} y={q[1] - tt.D / 2} width={tt.L} height={tt.D} rx={tt.D / 2} fill="none" stroke="#334155" strokeWidth={0.06} strokeDasharray="0.25 0.15" /> : <circle cx={q[0]} cy={q[1]} r={tt.D / 2} fill="none" stroke="#334155" strokeWidth={0.06} strokeDasharray="0.25 0.15" />)}</g>)}
      {Lc.c.local && Lc.c.local !== 'superficie' && <text x={FW / 2} y={0.45} fontSize={0.3} textAnchor="middle" fontWeight="800" fill="#334155" fontFamily="Arial">{Lc.c.local === 'enterrado' ? 'TANQUE ENTERRADO' : 'TANQUE ATERRADO'}</text>}
      {Lc.c.bloqueador && <g><rect x={FW - 0.75} y={FD - 0.55} width={0.5} height={0.3} rx={0.05} fill="#1d4ed8" stroke="#1e3a8a" strokeWidth={0.03} /><text x={FW - 0.5} y={FD - 0.35} fontSize={0.14} textAnchor="middle" fill="#fff" fontWeight="800" fontFamily="Arial">BLOQ</text></g>}
      {Lc.c.tomada && <g><rect x={0.2} y={FD - 0.55} width={0.55} height={0.3} rx={0.05} fill="#f97316" stroke="#9a3412" strokeWidth={0.03} /><text x={0.475} y={FD - 0.35} fontSize={0.13} textAnchor="middle" fill="#fff" fontWeight="800" fontFamily="Arial">LÍQ</text></g>}
      {Lc.temCasa && <g><rect x={0} y={FD} width={FW} height={Lc.casa} fill="#e5e7eb" stroke="#475569" strokeWidth={0.06} />
        {Array.from({ length: Math.max(0, Lc.c.vap || 0) }, (_, i) => <g key={i}><rect x={0.4 + i * 0.9} y={FD + 0.5} width={0.6} height={0.6} rx={0.05} fill="#fca5a5" stroke="#b91c1c" strokeWidth={0.03} /><text x={0.7 + i * 0.9} y={FD + 0.85} fontSize={0.18} textAnchor="middle" fill="#7f1d1d" fontFamily="Arial">VAP</text></g>)}
        {Lc.c.filtro && <circle cx={FW - 0.7} cy={FD + 0.8} r={0.22} fill="#cbd5e1" stroke="#334155" strokeWidth={0.03} />}
        <text x={FW / 2} y={FD + Lc.casa - 0.3} fontSize={0.26} textAnchor="middle" fill="#334155" fontFamily="Arial" fontWeight="700">CASA DE EQUIPAMENTOS</text></g>}
    </g>;
  }
  return <g transform={`scale(${sx} ${sy}) translate(${-W / 2} ${-D / 2})`}>{corpo}</g>;
}

// figuras dos símbolos vistos de cima (centradas, em metros)
export function SimboloDesenho({ k, w, h }) {
  const s2 = Math.min(w, h), ln = { stroke: '#111827', strokeWidth: s2 * 0.08, fill: 'none' };
  switch (k) {
    case 'bobtail': return <g transform={`scale(${w / 9} ${h / 2.5})`}><Bobtail /></g>;
    case 'janela': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e0f2fe" stroke="#111827" strokeWidth={h * 0.2} /><line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke="#0284c7" strokeWidth={h * 0.18} /><line x1={0} y1={-h / 2} x2={0} y2={h / 2} stroke="#111827" strokeWidth={h * 0.15} /></g>;
    case 'porta': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#fff" stroke="#111827" strokeWidth={h * 0.2} /><line x1={-w / 2} y1={h / 2} x2={-w / 2} y2={h / 2 + w} stroke="#78350f" strokeWidth={h * 0.3} /><path d={`M${-w / 2} ${h / 2 + w} A${w} ${w} 0 0 0 ${w / 2} ${h / 2}`} fill="#fef3c722" stroke="#92400e" strokeWidth={h * 0.12} strokeDasharray={`${h * 0.5} ${h * 0.3}`} /></g>;
    case 'portao': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#f8fafc" stroke="#334155" strokeWidth={h * 0.18} />{Array.from({ length: Math.max(3, Math.round(w / 0.25)) }, (_, i) => { const nb = Math.max(3, Math.round(w / 0.25)); return <line key={i} x1={-w / 2 + (w * (i + 0.5)) / nb} y1={-h / 2} x2={-w / 2 + (w * (i + 0.5)) / nb} y2={h / 2} stroke="#334155" strokeWidth={h * 0.12} />; })}<path d={`M${-w * 0.3} ${h * 1.4}H${w * 0.3}`} stroke="#64748b" strokeWidth={h * 0.15} markerEnd="url(#cq-seta)" /></g>;
    case 'ventilacao': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#f1f5f9" stroke="#111827" strokeWidth={h * 0.15} />{[-0.3, -0.1, 0.1, 0.3].map((f) => <line key={f} x1={w * f} y1={-h * 0.35} x2={w * f} y2={h * 0.35} stroke="#475569" strokeWidth={h * 0.12} />)}</g>;
    case 'ar_cond': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h * 0.1} fill="#e2e8f0" stroke="#334155" strokeWidth={h * 0.08} /><circle cx={w * 0.15} cy={0} r={h * 0.36} fill="#cbd5e1" stroke="#334155" strokeWidth={h * 0.06} /><path d={`M${w * 0.15} ${-h * 0.3}L${w * 0.15} ${h * 0.3}M${w * 0.15 - h * 0.3} 0L${w * 0.15 + h * 0.3} 0`} stroke="#334155" strokeWidth={h * 0.06} /><rect x={-w * 0.42} y={-h * 0.3} width={w * 0.25} height={h * 0.6} fill="#94a3b8" /></g>;
    case 'chama': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.05} fill="#78716c" stroke="#292524" strokeWidth={0.04} /><rect x={-w * 0.4} y={-h * 0.38} width={w * 0.8} height={h * 0.76} fill="#1c1917" />{[-0.2, 0, 0.2].map((f) => <path key={f} d={`M${w * f} ${h * 0.25}c${-w * 0.12} ${-h * 0.2} ${w * 0.02} ${-h * 0.3} 0 ${-h * 0.5}c${w * 0.14} ${h * 0.15} ${w * 0.12} ${h * 0.35} 0 ${h * 0.5}z`} fill="#f97316" />)}</g>;
    case 'guarita': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#94a3b8" stroke="#334155" strokeWidth={0.06} /><rect x={-w * 0.4} y={h * 0.38} width={w * 0.8} height={h * 0.08} fill="#bae6fd" /><text x={0} y={h * 0.08} fontSize={w * 0.17} textAnchor="middle" fontWeight="800" fill="#fff" fontFamily="Arial">GUARITA</text></g>;
    case 'pilar': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#475569" stroke="#111827" strokeWidth={w * 0.08} /><path d={`M${-w / 2} ${h / 2}L${w / 2} ${-h / 2}M${-w / 2} 0L0 ${-h / 2}M0 ${h / 2}L${w / 2} 0`} stroke="#94a3b8" strokeWidth={w * 0.06} /></g>;
    case 'poste': return <g><circle r={w * 1.6} fill="#fde68a" opacity={0.35} /><circle r={w * 0.9} fill="#fde047" opacity={0.5} /><circle r={w / 2} fill="#9ca3af" stroke="#374151" strokeWidth={w * 0.1} /><line x1={0} y1={0} x2={w * 1.1} y2={0} stroke="#374151" strokeWidth={w * 0.14} /><circle cx={w * 1.15} cy={0} r={w * 0.22} fill="#facc15" stroke="#854d0e" strokeWidth={w * 0.05} /></g>;
    case 'transformador': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.05} fill="#6b7280" stroke="#111827" strokeWidth={0.05} />{[-0.3, 0, 0.3].map((f) => <circle key={f} cx={w * f} cy={-h * 0.25} r={h * 0.12} fill="#d1d5db" stroke="#111827" strokeWidth={0.02} />)}<path d={`M${-w * 0.3} ${h * 0.18}l${w * 0.1} ${-h * 0.12}l${w * 0.1} ${h * 0.2}l${w * 0.1} ${-h * 0.2}l${w * 0.1} ${h * 0.2}l${w * 0.1} ${-h * 0.2}l${w * 0.1} ${h * 0.12}`} stroke="#facc15" strokeWidth={0.05} fill="none" /></g>;
    case 'padrao': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e5e7eb" stroke="#111827" strokeWidth={h * 0.1} /><circle cx={-w * 0.18} cy={0} r={h * 0.3} fill="#fff" stroke="#111827" strokeWidth={h * 0.06} /><path d={`M${w * 0.22} ${-h * 0.35}L${w * 0.08} ${h * 0.05}H${w * 0.2}L${w * 0.1} ${h * 0.38}L${w * 0.34} ${-h * 0.05}H${w * 0.22}z`} fill="#eab308" stroke="#111827" strokeWidth={h * 0.03} /></g>;
    case 'eletrico': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#fde047" stroke="#111827" strokeWidth={h * 0.1} /><path d={`M${w * 0.05} ${-h * 0.38}L${-w * 0.14} ${h * 0.05}H${0}L${-w * 0.06} ${h * 0.4}L${w * 0.16} ${-h * 0.06}H${w * 0.02}z`} fill="#111827" /></g>;
    case 'ralo': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#d1d5db" stroke="#111827" strokeWidth={w * 0.08} />{[-0.25, -0.08, 0.08, 0.25].map((f) => <line key={f} x1={w * f} y1={-h * 0.38} x2={w * f} y2={h * 0.38} stroke="#111827" strokeWidth={w * 0.06} />)}</g>;
    case 'caixa_gordura': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#a8a29e" stroke="#44403c" strokeWidth={w * 0.06} /><rect x={-w * 0.36} y={-h * 0.36} width={w * 0.72} height={h * 0.72} fill="#d6d3d1" stroke="#44403c" strokeWidth={w * 0.03} /><text x={0} y={h * 0.12} fontSize={w * 0.3} textAnchor="middle" fontWeight="800" fill="#44403c" fontFamily="Arial">CG</text></g>;
    case 'caixa_agua': return <g><circle r={w / 2} fill="#93c5fd" stroke="#1e40af" strokeWidth={0.06} /><circle r={w * 0.38} fill="none" stroke="#bfdbfe" strokeWidth={0.05} /><circle r={w * 0.12} fill="#1e40af" /><text x={0} y={w * 0.3} fontSize={w * 0.12} textAnchor="middle" fontWeight="700" fill="#1e3a8a" fontFamily="Arial">CAIXA D'ÁGUA</text></g>;
    case 'arvore': return <g>{[[0, 0, 0.5], [-0.22, -0.15, 0.3], [0.2, -0.18, 0.3], [0.05, 0.22, 0.32]].map(([x, y, r], i) => <circle key={i} cx={w * x} cy={w * y} r={w * r} fill={i ? '#4ade80' : '#22c55e'} stroke="#15803d" strokeWidth={0.04} opacity={0.9} />)}<circle r={w * 0.06} fill="#78350f" /></g>;
    case 'extintor': return <g><circle r={w / 2} fill="#dc2626" stroke="#7f1d1d" strokeWidth={w * 0.08} /><circle r={w * 0.18} fill="#111827" /><rect x={-w * 0.05} y={-w * 0.75} width={w * 0.1} height={w * 0.3} fill="#111827" /><text x={0} y={w * 1.15} fontSize={w * 0.4} textAnchor="middle" fontWeight="900" fill="#dc2626" fontFamily="Arial">PQS</text></g>;
    case 'hidrante': return <g><circle r={w / 2} fill="#ef4444" stroke="#7f1d1d" strokeWidth={w * 0.08} /><circle r={w * 0.22} fill="#fca5a5" />{[0, 90, 180, 270].map((a) => <rect key={a} x={-w * 0.08} y={-w * 0.7} width={w * 0.16} height={w * 0.22} fill="#b91c1c" transform={`rotate(${a})`} />)}</g>;
    case 'placa': return <g><rect x={-w / 2} y={-h * 2} width={w} height={h * 2.6} fill="#facc15" stroke="#111827" strokeWidth={h * 0.15} /><text x={0} y={-h * 0.3} fontSize={h * 1.3} textAnchor="middle" fontWeight="900" fill="#111827" fontFamily="Arial">!</text><rect x={-w * 0.06} y={h * 0.6} width={w * 0.12} height={h * 0.6} fill="#475569" /></g>;
    case 'tomada': return <g><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h * 0.08} fill="#e30613" stroke="#7f1d1d" strokeWidth={h * 0.06} /><rect x={-w * 0.4} y={-h * 0.32} width={w * 0.8} height={h * 0.64} rx={h * 0.05} fill="#fff" /><circle cx={-w * 0.18} cy={0} r={h * 0.2} fill="#f8fafc" stroke="#111827" strokeWidth={h * 0.04} /><circle cx={w * 0.2} cy={0} r={h * 0.16} fill="#f97316" stroke="#9a3412" strokeWidth={h * 0.04} /></g>;
    case 'norte': return <g><circle r={w / 2} fill="#fff" stroke="#111827" strokeWidth={0.05} /><path d={`M0 ${-w / 2 + 0.1}L${w * 0.16} ${w * 0.16}L0 ${w * 0.06}L${-w * 0.16} ${w * 0.16}z`} fill="#111827" /><text x={0} y={-w / 2 - 0.15} fontSize={w * 0.25} textAnchor="middle" fontWeight="900" fill="#111827" fontFamily="Arial">N</text></g>;
    default: return <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e0f2fe" stroke="#111827" strokeWidth={s2 * 0.08} {...ln} />;
  }
}

// bobtail visto de cima (9 × 2,5 m, frente para a direita): cabine, tanque cilíndrico, carretel da mangueira atrás
function Bobtail() {
  const roda = (x, y) => <rect key={x + '' + y} x={x - 0.5} y={y - 0.17} width={1} height={0.34} rx={0.08} fill="#1f2937" />;
  return (
    <g>
      <ellipse cx={0.1} cy={0.08} rx={4.6} ry={1.28} fill="#0f172a" opacity={0.12} />
      {[3.05, -1.55, -2.75].flatMap((x) => [roda(x, -1.12), roda(x, 1.12)])}
      <rect x={-4.35} y={-0.95} width={6.95} height={1.9} rx={0.1} fill="#475569" />
      {/* tanque */}
      <rect x={-4.15} y={-1.08} width={6.25} height={2.16} rx={1.0} ry={1.08} fill="url(#cq-tanque)" stroke="#64748b" strokeWidth={0.04} />
      {[-3.1, -1.2, 0.7].map((x) => <line key={x} x1={x} y1={-1.02} x2={x} y2={1.02} stroke="#94a3b8" strokeWidth={0.025} />)}
      <rect x={-3.6} y={-0.07} width={5.1} height={0.14} fill="#e30613" opacity={0.9} />
      <rect x={-2.2} y={-0.36} width={1.5} height={0.72} rx={0.06} fill="none" stroke="#64748b" strokeWidth={0.04} strokeDasharray="0.12 0.06" />
      <circle cx={-1.45} cy={0} r={0.26} fill="#e2e8f0" stroke="#475569" strokeWidth={0.05} />
      <circle cx={-1.45} cy={0} r={0.1} fill="#94a3b8" />
      <text x={0.6} y={-0.34} fontSize={0.36} fontWeight="900" fontStyle="italic" fill="#e30613" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif">CONSIGAZ</text>
      <text x={0.6} y={0.62} fontSize={0.3} fontWeight="700" fill="#1e3a8a" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif">GLP</text>
      {/* traseira: armário e carretel da mangueira */}
      <rect x={-4.55} y={-0.9} width={0.45} height={1.8} rx={0.06} fill="#334155" />
      <rect x={-4.5} y={-0.55} width={0.35} height={1.1} fill="#1d4ed8" />
      {[-0.4, -0.2, 0, 0.2, 0.4].map((y) => <line key={y} x1={-4.5} y1={y} x2={-4.15} y2={y} stroke="#93c5fd" strokeWidth={0.03} />)}
      {/* cabine */}
      <path d="M2.35 -1.1 H4.15 Q4.55 -1.1 4.55 -0.7 V0.7 Q4.55 1.1 4.15 1.1 H2.35 Z" fill="url(#cq-cabine)" stroke="#7f1d1d" strokeWidth={0.04} />
      <rect x={2.55} y={-0.92} width={1.25} height={1.84} rx={0.12} fill="#f8fafc" opacity={0.92} />
      <rect x={2.75} y={-0.6} width={0.85} height={1.2} rx={0.08} fill="#e2e8f0" />
      <path d="M3.88 -0.95 L4.32 -0.82 V0.82 L3.88 0.95 Z" fill="url(#cq-vidro)" />
      <rect x={3.7} y={-1.4} width={0.12} height={0.3} rx={0.03} fill="#111827" /><rect x={3.7} y={1.1} width={0.12} height={0.3} rx={0.03} fill="#111827" />
      <rect x={4.48} y={-0.85} width={0.08} height={0.3} fill="#fde68a" /><rect x={4.48} y={0.55} width={0.08} height={0.3} fill="#fde68a" />
    </g>
  );
}
const LABOFF = createContext(null); // deslocamento do nome principal do item (arrastado pelo consultor)
const T = ({ x, y, tam: t0 = 0.55, cor = '#111827', peso = 700, rot: rr = 0, ancora = 'middle', children, fundo, maxW, principal }) => { const lo = useContext(LABOFF); if (principal && lo) { x += lo[0]; y += lo[1]; } let tam = t0 * useContext(FS); if (maxW) tam = Math.min(tam, Math.max(t0, maxW / (String(children ?? '').length * 0.62 + 0.5))); return (
  <g transform={`translate(${x} ${y}) rotate(${rr})`} data-lab={principal ? '1' : undefined} style={principal ? { cursor: 'move' } : undefined}>
    {fundo && <text textAnchor={ancora} dominantBaseline="central" fontSize={tam} fontWeight={peso} fontFamily="Arial, Helvetica, sans-serif" stroke={fundo} strokeWidth={tam * 0.35} strokeLinejoin="round">{children}</text>}
    <text textAnchor={ancora} dominantBaseline="central" fontSize={tam} fontWeight={peso} fontFamily="Arial, Helvetica, sans-serif" fill={cor}>{children}</text>
  </g>
); };
function rotLeg(a) { let r = ((a % 360) + 360) % 360; if (r > 90 && r < 270) r -= 180; return r; }

export function Item(props) { const fs = useContext(FS), ft = props.it.ft || 1, med = useContext(MED); const c0 = ft === 1 ? <ItemCorpo {...props} fsI={fs} /> : <FS.Provider value={fs * ft}><ItemCorpo {...props} fsI={fs} /></FS.Provider>; const corpo = <LABOFF.Provider value={props.it.lab || null}>{c0}</LABOFF.Provider>; return med ? <>{corpo}<Medida it={props.it} /></> : corpo; }
// etiqueta com o tamanho do item (comprimento, largura × profundidade, rua e calçada)
function Medida({ it }) {
  const azul = '#0369a1';
  if (['divisa', 'muro', 'tubo', 'mang'].includes(it.t) && it.pts) {
    const L = it.t === 'mang' ? comprSuave(it.pts) : compr(it.pts), k = it.pts.slice(1).reduce((b, p, i) => (Math.hypot(p[0] - it.pts[i][0], p[1] - it.pts[i][1]) > Math.hypot(it.pts[b + 1][0] - it.pts[b][0], it.pts[b + 1][1] - it.pts[b][1]) ? i : b), 0), a = it.pts[k], b = it.pts[k + 1], an = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], off = it.t === 'muro' ? 0.9 : 0.75;
    if (it.t === 'mang') return null;
    return <T x={m[0] + Math.sin((an * Math.PI) / 180) * off} y={m[1] - Math.cos((an * Math.PI) / 180) * off} tam={0.36} rot={rotLeg(an)} cor={azul} fundo="#fff">{`${fmt(L, 2)} m`}</T>;
  }
  if (it.t === 'rua' && it.pts) { const a = it.pts[0], b = it.pts[1], an = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, m = [(a[0] * 0.25 + b[0] * 0.75), (a[1] * 0.25 + b[1] * 0.75)], of = (it.larg || 7) / 4, ar = (an * Math.PI) / 180; return <T x={m[0] - Math.sin(ar) * of} y={m[1] + Math.cos(ar) * of} tam={0.38} rot={rotLeg(an)} cor="#e0f2fe">{`rua ${fmt(it.larg || 7, 1)} m · calçada ${fmt(it.calc ?? 2, 1)} m`}</T>; }
  if ((it.t === 'edif' || it.t === 'piso') && it.w) { const an = ((it.rot || 0) * Math.PI) / 180, d = it.h / 2 - 0.45; return <T x={it.x - Math.sin(an) * d} y={it.y + Math.cos(an) * d} tam={0.34} rot={rotLeg(it.rot || 0)} cor={it.t === 'edif' ? '#e0f2fe' : azul} fundo={it.t === 'piso' ? '#ffffffcc' : undefined}>{`${fmt(it.w, 2)} × ${fmt(it.h, 2)} m`}</T>; }
  return null;
}
function ItemCorpo({ it, sel, ruim, fsI }) {
  const st = sel ? { filter: 'drop-shadow(0 0 0.15px #2563eb)' } : undefined;
  if (it.t === 'edif' || it.t === 'piso') {
    const p = cantos(it).map((q) => q.join(',')).join(' ');
    const fill = it.t === 'edif' ? it.cor || '#6b7280' : `url(#cq-${it.tex || 'concreto'})`;
    return <g style={st}><polygon points={p} fill={fill} stroke={it.t === 'edif' ? '#374151' : '#9ca3af'} strokeWidth={0.06} />{it.nome && <T principal x={it.x} y={it.y} tam={it.tam || Math.min(0.8, Math.max(0.35, Math.min(it.w, it.h) / 6))} cor={it.t === 'edif' ? '#fff' : '#1f2937'} rot={Math.abs(it.w) < Math.abs(it.h) * 0.7 ? rotLeg((it.rot || 0) - 90) : rotLeg(it.rot || 0)} fundo={it.t === 'piso' ? '#ffffffcc' : undefined} maxW={(Math.abs(it.w) < Math.abs(it.h) * 0.7 ? it.h : it.w) * 0.92}>{it.nome}</T>}</g>;
  }
  if (it.t === 'rua') {
    const d = 'M' + it.pts.map((p) => p.join(' ')).join(' L'), L = it.larg || 7, c = it.calc ?? 2;
    const a = Math.atan2(it.pts[1][1] - it.pts[0][1], it.pts[1][0] - it.pts[0][0]) * 180 / Math.PI, m = it.pts[0].map((v, i) => (v + it.pts[1][i]) / 2);
    return <g style={st}>{c > 0 && <path d={d} stroke="#d1d5db" strokeWidth={L + 2 * c} fill="none" strokeLinejoin="round" />}{c > 0 && <path d={d} stroke="#9ca3af" strokeWidth={L + 0.12} fill="none" strokeLinejoin="round" />}<path d={d} stroke="#2f3338" strokeWidth={L} fill="none" strokeLinejoin="round" /><path d={d} stroke="#f8fafc" strokeWidth={0.15} strokeDasharray="1.2 1" fill="none" />
      <T principal x={m[0] + Math.sin((a * Math.PI) / 180) * (-L / 4)} y={m[1] - Math.cos((a * Math.PI) / 180) * (-L / 4)} tam={0.9} cor="#fff" rot={rotLeg(a)}>{it.nome || 'RUA'}</T>
      {c > 0 && <T x={m[0] + Math.sin((a * Math.PI) / 180) * (L / 2 + c / 2)} y={m[1] - Math.cos((a * Math.PI) / 180) * (L / 2 + c / 2)} tam={0.5} cor="#374151" rot={rotLeg(a)}>{it.calcNome || 'CALÇADA'}</T>}</g>;
  }
  if (it.t === 'divisa' || it.t === 'muro' || it.t === 'tubo') {
    const kL = it.pts.slice(1).reduce((best, p, k) => (Math.hypot(p[0] - it.pts[k][0], p[1] - it.pts[k][1]) > Math.hypot(it.pts[best + 1][0] - it.pts[best][0], it.pts[best + 1][1] - it.pts[best][1]) ? k : best), 0), pA = it.pts[kL], pB = it.pts[kL + 1];
    const d = 'M' + it.pts.map((p) => p.join(' ')).join(' L'), a = Math.atan2(pB[1] - pA[1], pB[0] - pA[0]) * 180 / Math.PI, m = pA.map((v, i) => (v + pB[i]) / 2);
    if (it.t === 'divisa') {
      const es = it.estilo || 'divisa', W = 0.08 * Math.min(4, Math.max(1, fsI * 1.6 - 0.6)), off = 0.55 + W;
      const rotulo = it.nome ?? (es === 'divisa' ? 'DIVISA PROPRIEDADE' : es === 'cercaEl' ? 'CERCA ELÉTRICA' : es === 'redeEl' ? 'REDE ELÉTRICA' : es === 'alambrado' ? 'CERCA' : '');
      const lab = rotulo && <T principal x={m[0] - Math.sin((a * Math.PI) / 180) * off} y={m[1] + Math.cos((a * Math.PI) / 180) * off} tam={0.42} rot={rotLeg(a)} cor={es === 'redeEl' ? '#9a3412' : es === 'cercaEl' ? '#854d0e' : '#111827'} fundo="#fff">{rotulo}</T>;
      const postes = (passo, el) => { const out = []; it.pts.forEach((b, q) => { if (!q) { out.push(el(it.pts[0], 'p0')); return; } const a0 = it.pts[q - 1], L = Math.hypot(b[0] - a0[0], b[1] - a0[1]), n = Math.max(1, Math.round(L / passo)); for (let r = 1; r <= n; r++) out.push(el([a0[0] + ((b[0] - a0[0]) * r) / n, a0[1] + ((b[1] - a0[1]) * r) / n], q + '_' + r)); }); return out; };
      if (es === 'alambrado') return <g style={st}><path d={d} stroke="#15803d" strokeWidth={W} fill="none" strokeDasharray={`${W * 1.2} ${W * 0.8}`} />{postes(2.5, (p, kk) => <rect key={kk} x={p[0] - W * 1.2} y={p[1] - W * 1.2} width={W * 2.4} height={W * 2.4} fill="#166534" />)}{lab}</g>;
      if (es === 'cercaEl') return <g style={st}><path d={d} stroke="#111827" strokeWidth={W * 0.7} fill="none" /><path d={d} stroke="#facc15" strokeWidth={W * 0.7} fill="none" strokeDasharray={`${W * 2} ${W * 2}`} />{postes(3, (p, kk) => <circle key={kk} cx={p[0]} cy={p[1]} r={W * 1.3} fill="#111827" />)}<g transform={`translate(${m[0]} ${m[1]})`}><circle r={W * 3.2} fill="#facc15" stroke="#111827" strokeWidth={W * 0.4} /><path d={`M${W * 0.4} ${-W * 2.2}L${-W * 1.2} ${W * 0.3}H${0}L${-W * 0.6} ${W * 2.2}L${W * 1.3} ${-W * 0.4}H${W * 0.1}z`} fill="#111827" /></g>{lab}</g>;
      if (es === 'redeEl') return <g style={st}><path d={d} stroke="#9a3412" strokeWidth={W * 0.8} fill="none" strokeDasharray={`${W * 6} ${W * 2} ${W} ${W * 2}`} />{postes(30, (p, kk) => <g key={kk}><circle cx={p[0]} cy={p[1]} r={W * 2.4} fill="#9ca3af" stroke="#374151" strokeWidth={W * 0.5} /></g>)}{lab}</g>;
      if (es === 'grade') return <g style={st}><path d={d} stroke="#334155" strokeWidth={W * 1.6} fill="none" /><path d={d} stroke="#f8fafc" strokeWidth={W * 0.7} fill="none" strokeDasharray={`${W * 0.6} ${W * 1.4}`} />{lab}</g>;
      return <g style={st}><path d={d} stroke="#111827" strokeWidth={W * 1.5} fill="none" /><path d={d} stroke="#fff" strokeWidth={W * 0.5} fill="none" />{lab}</g>;
    }
    if (it.t === 'muro') {
      const E = (it.esp || 0.3) * Math.min(6, Math.max(1, fsI * 2.2 - 1.2)), segs = it.pts.slice(1).map((b, k) => { const a0 = it.pts[k], L = Math.hypot(b[0] - a0[0], b[1] - a0[1]), an = (Math.atan2(b[1] - a0[1], b[0] - a0[0]) * 180) / Math.PI, tj = []; for (let r = 0; r < 2; r++) for (let x = r ? -E : 0; x < L; x += E * 2) { const x0 = Math.max(0, x), x1 = Math.min(L, x + E * 2); const g = E * 0.07; if (x1 - x0 > g * 2) { const cor = ['#c2410c', '#a8380b', '#d1541c'][(Math.round(x / (E * 2)) + r * 2) % 3]; tj.push(<g key={r + '_' + x.toFixed(3)}><rect x={x0 + g} y={-E / 2 + r * (E / 2) + g} width={x1 - x0 - g * 2} height={E / 2 - g * 2} rx={g * 0.6} fill={cor} /><rect x={x0 + g * 1.6} y={-E / 2 + r * (E / 2) + g * 1.5} width={Math.max(0, x1 - x0 - g * 3.2)} height={E * 0.07} rx={g * 0.4} fill="#fff" opacity={0.22} /></g>); } } return <g key={k} transform={`translate(${a0[0]} ${a0[1]}) rotate(${an})`}><rect x={-E * 0.04} y={-E / 2 - E * 0.06} width={L + E * 0.08} height={E * 1.12} fill="#5b2a12" /><rect x={0} y={-E / 2} width={L} height={E} fill="#f4e9dc" />{tj}</g>; });
      return <g style={st}>{segs}{it.nome && <T principal x={m[0] - Math.sin((a * Math.PI) / 180) * 0.5} y={m[1] + Math.cos((a * Math.PI) / 180) * 0.5} tam={0.4} rot={rotLeg(a)} cor="#7c2d12" fundo="#fff">{it.nome}</T>}</g>;
    }
    { // tubo de gás: cano amarelo com contorno, brilho e conexões nas dobras (tracejado se enterrado)
      const F = TUBOS[it.fam || 'multicamada'] || TUBOS.multicamada, liq = it.fam === 'liquida';
      const W = 0.16 * Math.min(5, Math.max(1, fsI * 1.8 - 0.8)), tr = it.enterrado ?? F.ent ? `${W * 2.2} ${W * 1.2}` : undefined;
      const rot2 = it.nome ?? nomeTubo(it);
      const juntas = it.pts.slice(1, -1);
      return <g style={st}>
        <path d={d} stroke="#0f172a" strokeOpacity={0.15} strokeWidth={W * 1.5} fill="none" strokeLinejoin="round" transform={`translate(${W * 0.25} ${W * 0.3})`} strokeDasharray={tr} />
        <path d={d} stroke={F.cor[0]} strokeWidth={W * 1.25} fill="none" strokeLinejoin="round" strokeDasharray={tr} />
        <path d={d} stroke={F.cor[1]} strokeWidth={W} fill="none" strokeLinejoin="round" strokeDasharray={tr} />
        <path d={d} stroke={F.cor[2]} strokeWidth={W * 0.28} fill="none" strokeLinejoin="round" transform={`translate(${-W * 0.12} ${-W * 0.14})`} strokeDasharray={tr} opacity={0.9} />
        {juntas.map((p, k) => <rect key={k} x={p[0] - W * 0.85} y={p[1] - W * 0.85} width={W * 1.7} height={W * 1.7} rx={W * 0.35} fill={F.con[1]} stroke={F.con[0]} strokeWidth={W * 0.15} />)}
        {[it.pts[0], it.pts[it.pts.length - 1]].map((p, k) => <circle key={'e' + k} cx={p[0]} cy={p[1]} r={W * 0.8} fill={F.con[1]} stroke={F.con[0]} strokeWidth={W * 0.15} />)}
        {liq && it.tomada !== false && (() => { const p0 = it.pts[0], p1 = it.pts[1], an0 = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI, kk = Math.max(1, fsI * 0.9); return <g transform={`translate(${p0[0]} ${p0[1]}) rotate(${an0}) scale(${kk})`}><g transform="translate(-0.45 0)"><SimboloDesenho k="tomada" w={0.7} h={0.4} /></g><text x={-0.45} y={-0.38} fontSize={0.2} textAnchor="middle" fontWeight="800" fill="#b91c1c" fontFamily="Arial" transform={Math.abs(an0) > 90 ? 'rotate(180 -0.45 -0.45)' : undefined}>TOMADA</text></g>; })()}
        {rot2 && <T principal x={m[0] - Math.sin((a * Math.PI) / 180) * (0.45 + W)} y={m[1] + Math.cos((a * Math.PI) / 180) * (0.45 + W)} tam={0.4} rot={rotLeg(a)} cor={liq ? '#9a3412' : F.cor[0]} fundo="#fff">{rot2}</T>}
      </g>;
    }
  }
  if (it.t === 'mang') {
    const L = comprSuave(it.pts), n2 = it.pts.length, mi = n2 % 2 ? it.pts[(n2 - 1) / 2] : it.pts[n2 / 2 - 1].map((v, i) => (v + it.pts[n2 / 2][i]) / 2), longa = it.max && L > it.max;
    const d = caminhoSuave(it.pts), P = it.pts, f = P[n2 - 1], f0 = P[n2 - 2], ang = (Math.atan2(f[1] - f0[1], f[0] - f0[0]) * 180) / Math.PI, i0 = P[0], i1 = P[1], ang0 = (Math.atan2(i1[1] - i0[1], i1[0] - i0[0]) * 180) / Math.PI;
    return <g style={st}>
      <path d={d} stroke="#0f172a" strokeOpacity={0.18} strokeWidth={0.22} fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(0.05 0.06)" />
      <path d={d} stroke={longa ? '#7f1d1d' : '#111827'} strokeWidth={0.16} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} stroke={longa ? '#ef4444' : '#4b5563'} strokeWidth={0.05} fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(-0.02 -0.025)" />
      <path d={d} stroke="#9ca3af" strokeWidth={0.16} strokeDasharray="0.025 0.35" fill="none" strokeOpacity={0.5} />
      <g transform={`translate(${f[0]} ${f[1]}) rotate(${ang})`}><rect x={-0.34} y={-0.11} width={0.2} height={0.22} rx={0.03} fill="#b45309" /><rect x={-0.16} y={-0.13} width={0.18} height={0.26} rx={0.04} fill="#eab308" stroke="#854d0e" strokeWidth={0.02} /><rect x={0.02} y={-0.07} width={0.1} height={0.14} fill="#ca8a04" /></g>
      <g transform={`translate(${i0[0]} ${i0[1]}) rotate(${ang0})`}><rect x={0} y={-0.1} width={0.22} height={0.2} rx={0.03} fill="#64748b" /><rect x={-0.06} y={-0.13} width={0.08} height={0.26} fill="#334155" /></g>
      <T x={mi[0]} y={mi[1] - 0.6} tam={0.5} cor={longa ? '#dc2626' : '#1f2937'} fundo="#fff">{`🔗 ${fmt(L, 1)} m${longa ? ' ⚠' : ''}`}</T></g>;
  }
  if (it.t === 'cota') {
    const [a, b] = it.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return <g style={st}><path d={`M${a.join(' ')} L${b.join(' ')}`} stroke="#dc2626" strokeWidth={0.06} markerStart="url(#cq-seta)" markerEnd="url(#cq-seta)" fill="none" />{(() => { const ar = (ang * Math.PI) / 180, n = [Math.sin(ar), -Math.cos(ar)], sg = it.ref ? ((m[0] + n[0] - it.ref[0]) ** 2 + (m[1] + n[1] - it.ref[1]) ** 2 >= (m[0] - n[0] - it.ref[0]) ** 2 + (m[1] - n[1] - it.ref[1]) ** 2 ? 1 : -1) : 1, of = 0.32 * fsI; return <T principal x={m[0] + n[0] * of * sg} y={m[1] + n[1] * of * sg} tam={0.42} cor="#b91c1c" rot={rotLeg(ang)} fundo="#fff">{it.nome || `${fmt(L)} m`}</T>; })()}</g>;
  }
  if (it.t === 'seta') {
    const [a, b] = it.pts;
    return <g style={st}><path d={`M${b.join(' ')} L${a.join(' ')}`} stroke="#eab308" strokeWidth={0.08} markerEnd="url(#cq-seta)" fill="none" />{it.nome && <T x={b[0]} y={b[1] + (b[1] >= a[1] ? 0.45 : -0.45)} tam={0.5}>{it.nome}</T>}</g>;
  }
  if (it.t === 'texto') return <g style={st}><T x={it.x} y={it.y} tam={it.tam || 0.6} rot={it.rot || 0} cor={it.cor || '#111827'}>{it.nome || 'Texto'}</T></g>;
  if (it.t === 'central') {
    const a = ((it.rot || 0) * Math.PI) / 180;
    const zona = (r) => { const hw = it.w / 2 + r, hh = it.h / 2 + r; return <rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} rx={r} transform={`translate(${it.x} ${it.y}) rotate(${it.rot || 0})`} fill="none" stroke={r > 2 ? '#ef4444' : '#f59e0b'} strokeWidth={0.05} strokeDasharray="0.3 0.2" />; };
    return <g style={st}>{it.zonas === true && <>{zona(3)}{zona(1.5)}</>}<g transform={`translate(${it.x} ${it.y}) rotate(${it.rot || 0})`}><CentralPlanta it={it} /></g>
      <T principal x={it.x - Math.sin(a) * (it.h / 2 + 0.55)} y={it.y + Math.cos(a) * (it.h / 2 + 0.55)} tam={0.45} cor="#1e3a8a" fundo="#fff">{it.nome || 'Central de GLP'}</T></g>;
  }
  if (it.t === 'simb') {
    const S = SIMBOLOS[it.k] || { w: 1, h: 1 }, w = it.w || S.w, h = it.h || S.h;
    const k = it.k === 'bobtail' ? 1 : Math.max(1, (0.55 * fsI) / Math.max(w, h)); // símbolo pequeno fica legível de longe
    const tr = `translate(${it.x} ${it.y}) rotate(${it.rot || 0}) scale(${k})`;
    const nome = it.nome ?? (['norte', 'bobtail', 'caixa_agua', 'arvore', 'guarita'].includes(it.k) ? '' : S.nome);
    const hv = Math.max(h, w * (it.k === 'porta' ? 1 : 0.3)) * k;
    return <g style={st}><g transform={tr}><SimboloDesenho k={it.k} w={w} h={h} /></g>{ruim && <circle cx={it.x} cy={it.y} r={(Math.max(w, h) * k) / 2 + 0.3} fill="none" stroke="#dc2626" strokeWidth={0.08} />}{nome && <T principal x={it.x} y={it.y + hv / 2 + 0.38} tam={0.32} cor={ruim ? '#b91c1c' : '#1f2937'} fundo="#fff">{nome}</T>}</g>;
  }
  return null;
}
const ORDEM = { piso: 0, rua: 1, edif: 2, divisa: 3, muro: 4, tubo: 5, central: 6, simb: 7, mang: 8, cota: 9, seta: 10, texto: 11 };
function Toque({ it }) {
  const h = useContext(HIT); if (!h) return null;
  if (it.pts) return <path d={'M' + it.pts.map((p) => p.join(' ')).join(' L')} stroke="#000" strokeOpacity={0.001} strokeWidth={h} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  if (it.t === 'texto' || it.t === 'simb') return <circle cx={it.x} cy={it.y} r={h * 0.75} fill="#000" fillOpacity={0.001} />;
  return null;
}
export function Itens({ itens: itens0, sel, ruins = new Set() }) {
  const itens = resolverCotas(itens0);
  return [...itens].sort((a, b) => (ORDEM[a.t] ?? 5) - (ORDEM[b.t] ?? 5)).map((it) => <g key={it.id} data-id={it.id}><Toque it={it} /><Item it={it} sel={sel === it.id} ruim={ruins.has(it.id)} /></g>);
}

// item vindo da IA (foto do rascunho) → item do croqui
const SIMB_IA = { bobtail: 'bobtail', janela: 'janela', porta: 'porta', portao: 'portao', eletrico: 'eletrico', ralo: 'ralo', caixa_agua: 'caixa_agua', pilar: 'pilar', arvore: 'arvore' };
function doIA(x) {
  const n = (v, d = 0) => (Number.isFinite(+v) && v !== null ? r1(+v) : d);
  const pts = Array.isArray(x.pts) ? x.pts.filter((p) => Array.isArray(p) && p.length >= 2 && p.every((v) => Number.isFinite(+v))).map((p) => [r1(+p[0]), r1(+p[1])]) : [];
  const base = { id: uid(), ...(x.nome ? { nome: String(x.nome).slice(0, 60) } : {}) };
  const t = x.tipo === 'mangueira' ? 'mang' : x.tipo;
  if (['rua', 'divisa', 'muro', 'tubo', 'mang', 'cota'].includes(t)) { if (pts.length < 2) return null; return { ...base, t, pts: t === 'cota' ? pts.slice(0, 2) : pts, ...(t === 'rua' ? { larg: 7, calc: 2 } : t === 'mang' ? { max: 30 } : {}), ...(t === 'cota' && x.valor_m ? { nome: `${fmt(+x.valor_m)} m` } : {}) }; }
  if (!Number.isFinite(+x.x) || !Number.isFinite(+x.y) || x.x === null) return null;
  if (t === 'edif' || t === 'piso') return { ...base, t, x: n(x.x), y: n(x.y), w: Math.max(0.3, n(x.w, 4)), h: Math.max(0.3, n(x.h, 4)), rot: n(x.rot), ...(t === 'piso' ? { tex: TEXTURAS[x.textura] ? x.textura : 'concreto' } : {}) };
  if (t === 'central') return { ...base, t, x: n(x.x), y: n(x.y), w: Math.max(0.5, n(x.w, 1.5)), h: Math.max(0.5, n(x.h, 1.25)), rot: n(x.rot), nome: x.nome || 'Central de GLP' };
  if (t === 'texto') return { ...base, t, x: n(x.x), y: n(x.y), tam: 0.6, nome: x.nome || 'Texto' };
  if (SIMB_IA[t]) return { ...base, t: 'simb', k: SIMB_IA[t], x: n(x.x), y: n(x.y), rot: n(x.rot) };
  return null;
}

// ── modelos para começar
const M = (t, o) => ({ id: uid(), t, ...o });
export const MODELOS = {
  frente: { nome: 'Lote de frente para a rua', itens: () => [M('rua', { pts: [[-2, 26], [32, 26]], nome: 'RUA' }), M('divisa', { pts: [[0, 0], [0, 22]] }), M('divisa', { pts: [[30, 0], [30, 22]] }), M('divisa', { pts: [[0, 0], [30, 0]] }), M('piso', { x: 15, y: 18.5, w: 30, h: 7, tex: 'concreto' }), M('edif', { x: 15, y: 7, w: 18, h: 10, nome: 'EDIFICAÇÃO' }), M('simb', { k: 'norte', x: 27, y: 3 })] },
  esquina: { nome: 'Esquina', itens: () => [M('rua', { pts: [[-2, 26], [34, 26]], nome: 'RUA' }), M('rua', { pts: [[34, -2], [34, 30]], nome: 'RUA' }), M('divisa', { pts: [[0, 0], [0, 22]] }), M('divisa', { pts: [[0, 0], [29, 0]] }), M('edif', { x: 12, y: 9, w: 16, h: 12, nome: 'EDIFICAÇÃO' }), M('piso', { x: 15, y: 19, w: 29, h: 6, tex: 'paver' }), M('simb', { k: 'norte', x: 3, y: 3 })] },
  barracao: { nome: 'Barracão / indústria', itens: () => [M('rua', { pts: [[-2, 44], [52, 44]], nome: 'RUA' }), M('divisa', { pts: [[0, 0], [0, 40]] }), M('divisa', { pts: [[50, 0], [50, 40]] }), M('divisa', { pts: [[0, 0], [50, 0]] }), M('piso', { x: 25, y: 33, w: 50, h: 14, tex: 'concreto' }), M('edif', { x: 18, y: 12, w: 28, h: 20, nome: 'BARRACÃO' }), M('edif', { x: 41, y: 8, w: 12, h: 10, nome: 'ESCRITÓRIO' }), M('texto', { x: 25, y: 38, nome: 'ENTRADA', tam: 0.8 }), M('simb', { k: 'norte', x: 46, y: 3 })] },
  condominio: { nome: 'Condomínio / 2 centrais', itens: () => [M('rua', { pts: [[-2, 34], [62, 34]], nome: 'RUA' }), M('divisa', { pts: [[0, 0], [0, 30]] }), M('divisa', { pts: [[60, 0], [60, 30]] }), M('divisa', { pts: [[0, 0], [60, 0]] }), M('edif', { x: 15, y: 11, w: 26, h: 18, nome: 'TORRE 1' }), M('edif', { x: 45, y: 11, w: 26, h: 18, nome: 'TORRE 2' }), M('piso', { x: 30, y: 26, w: 60, h: 8, tex: 'concreto', nome: 'ENTRADA EDIFÍCIO' }), M('simb', { k: 'norte', x: 57, y: 3 })] },
};

// ── a partir da avaliação por foto: central + objetos medidos (coordenadas do chão da foto, em metros)
export function croquiDaAvaliacao(central, cen, objetos) {
  if (!central) return [];
  const MAPA = { janela: 'janela', porta: 'porta', eletrico: 'eletrico', ralo: 'ralo', ventilacao: 'ventilacao', ar_cond: 'ar_cond', chama: 'chama', garagem: 'portao', veiculos: null, iluminacao: 'eletrico', para_raios: 'eletrico' };
  // a câmera fica embaixo do desenho (y para a câmera = para baixo na planta)
  const x0 = central.x, y0 = central.y, it = [M('central', { x: 0, y: 0, w: cen.w, h: cen.d, rot: central.ang || 0, nome: cen.nome, tanque: cen.tanque, qtd: cen.qtd, kit: cen.kit, daFoto: true, doModelo: true })];
  for (const o of objetos || []) {
    if (!o.p) continue; const k = MAPA[o.tipo]; const x = r1(o.p[0] - x0), y = r1(o.p[1] - y0);
    if (k) it.push(M('simb', { k, x, y, nome: o.rotulo || SIMBOLOS[k].nome, daFoto: true }));
    else it.push(M('texto', { x, y, nome: o.rotulo || TIPOS_OBJ[o.tipo]?.nome || o.tipo, tam: 0.4, daFoto: true }));
  }
  return it;
}

// ── observações automáticas (estilo dos croquis Consigaz)
export function obsAutomatica(dados, itens, extra = {}) {
  const cs = itens.filter((i) => i.t === 'central'), mg = mangs(itens), cf = conflitos(itens);
  const pad = (n) => String(n).padStart(2, '0');
  const objetivo = dados.croquiObjetivo || extra.objetivo || 'Instalação de central de GLP para atender à demanda dos equipamentos do cliente.';
  const inst = cs.map((c) => { const kt = c.kit || { tanque: c.tanque || 'B190', qtd: c.qtd || 1 }; let t = `${pad(kt.qtd || 1)} un. ${kt.tanque}${kt.orient === 'h' ? ' horizontal' : kt.tanque && !['B100', 'B190'].includes(kt.tanque) ? ' vertical' : ''}`; if (kt.local && kt.local !== 'superficie') t += ` ${kt.local}`; if (kt.vap) t += ` + ${pad(kt.vap)} vaporizador${kt.vapCap ? ` ${kt.vapCap} kg/h` : ''}`; if (kt.filtro) t += ' + 01 filtro P90'; if (kt.bloqueador) t += ' + 01 bloqueador de líquido'; if (kt.tomada) t += ' + tomada de abastecimento a distância'; return t; }).join(' e ');
  let t = `Objetivo: ${objetivo}`;
  if (inst) t += `\nSerão instalados: ${inst}.`;
  if (mg.length) t += `\nAbastecimento: bobtail com mangueira de ${fmt(Math.max(...mg), 0)} m até a central.`;
  if (cs.length) t += cf.length ? `\nAfastamentos a resolver: ${cf.map((c) => `${c.nome} a ${fmt(c.d, 1)} m (mín. ${fmt(c.req, 1)} m)`).join('; ')}.` : '\nAfastamentos conferidos conforme NBR 13523 / NPT 28.';
  return t;
}

// ── folha CROQUI padrão (A4 paisagem, mesmo tamanho da folha do isométrico)
const W = 1400, H = 990, GX0 = 24, GY0 = 22, GX1 = 984, GY1 = 968, TX0 = 984, TX1 = 1386;
function quebra(txt, n) { const out = []; for (const par of String(txt || '').split('\n')) { let l = ''; for (const w of par.split(/\s+/)) { if ((l + ' ' + w).trim().length > n) { if (l) out.push(l); l = w; } else l = (l + ' ' + w).trim(); } out.push(l); } return out; }
export const CroquiFolha = forwardRef(function CroquiFolha({ croqui, dados }, ref) {
  const itens = croqui?.itens || [];
  const [x0, y0, x1, y1] = caixaItens(itens);
  const k = Math.min((GX1 - GX0 - 60) / Math.max(x1 - x0, 1), (GY1 - GY0 - 90) / Math.max(y1 - y0, 1));
  const ox = GX0 + (GX1 - GX0 - (x1 - x0) * k) / 2 - x0 * k, oy = GY0 + 20 + (GY1 - GY0 - 70 - (y1 - y0) * k) / 2 - y0 * k;
  const ruins = new Set(conflitos(itens).map((c) => c.id));
  const obs = croqui?.obs ?? obsAutomatica(dados, itens);
  const linhas = quebra(obs, 58);
  const barra = [1, 2, 5, 10, 20, 50].find((m) => m * k > 90) || 50;
  const f = croqui?.fundo;
  const campo = (y, rot, val, x = TX0 + 6) => <text x={x} y={y} fontSize="11" fontStyle="italic" fontFamily="Arial">{rot}: {val || ''}</text>;
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', background: '#fff' }}>
      <Defs />
      <rect x={GX0} y={GY0} width={TX1 - GX0} height={GY1 - GY0} fill="#fff" stroke="#111" strokeWidth="1.5" />
      <clipPath id="cq-area"><rect x={GX0 + 2} y={GY0 + 2} width={GX1 - GX0 - 4} height={GY1 - GY0 - 4} /></clipPath>
      <g clipPath="url(#cq-area)"><g transform={`translate(${ox} ${oy}) scale(${k})`}>
        {f?.src && f.mpp && <image href={f.src} x={f.x || 0} y={f.y || 0} width={f.w * f.mpp} height={f.h * f.mpp} opacity={f.opac ?? 0.55} preserveAspectRatio="none" />}
        <FS.Provider value={Math.min(2.6, Math.max(1, 9 / (0.45 * k)))}><MED.Provider value={!!croqui?.medidas}><Itens itens={itens} ruins={ruins} /></MED.Provider></FS.Provider>
      </g></g>
      {/* escala gráfica */}
      <g transform={`translate(${GX0 + 20} ${GY1 - 24})`}><rect width={barra * k} height="6" fill="#111" /><rect width={(barra * k) / 2} height="6" fill="#fff" stroke="#111" strokeWidth="1" /><text y="-4" fontSize="10" fontFamily="Arial">0</text><text x={barra * k} y="-4" fontSize="10" fontFamily="Arial" textAnchor="middle">{barra} m</text><text x={barra * k + 12} y="6" fontSize="10" fontFamily="Arial">escala gráfica</text></g>
      <line x1={TX0} y1={GY0} x2={TX0} y2={GY1} stroke="#111" strokeWidth="1.5" />
      <image href={LOGO} x={TX0 + 10} y={GY0 + 8} width={TX1 - TX0 - 20} height={((TX1 - TX0 - 20) * LOGO_H) / LOGO_W} />
      <line x1={TX0} y1={GY0 + 58} x2={TX1} y2={GY0 + 58} stroke="#111" />
      <text x={(TX0 + TX1) / 2} y={GY0 + 92} fontSize="26" fontStyle="italic" textAnchor="middle" fontFamily="Arial">CROQUI</text>
      {[110, 130, 150, 170, 190, 210, 230].map((y) => <line key={y} x1={TX0} y1={GY0 + y} x2={TX1} y2={GY0 + y} stroke="#111" strokeWidth="0.8" />)}
      <line x1={TX0 + 230} y1={GY0 + 130} x2={TX0 + 230} y2={GY0 + 150} stroke="#111" strokeWidth="0.8" />
      {campo(GY0 + 124, 'CLIENTE', (dados.cliente || '').toUpperCase())}
      {campo(GY0 + 144, 'CÓD', dados.codigo)}{campo(GY0 + 144, 'DATA', (dados.data || '').split('-').reverse().join('/'), TX0 + 236)}
      {campo(GY0 + 164, 'Endereço', (dados.endereco || '').slice(0, 52))}
      <text x={TX0 + 6} y={GY0 + 184} fontSize="11" fontStyle="italic" fontFamily="Arial">{(dados.endereco || '').slice(52, 110)}</text>
      {campo(GY0 + 204, 'Consultor', dados.consultor)}
      {campo(GY0 + 224, 'Desenhado por', dados.desenhista || dados.consultor)}
      <text x={(TX0 + TX1) / 2} y={GY0 + 246} fontSize="12" fontStyle="italic" textAnchor="middle" fontFamily="Arial">OBSERVAÇÕES</text>
      <line x1={TX0} y1={GY0 + 252} x2={TX1} y2={GY0 + 252} stroke="#111" strokeWidth="0.8" />
      {linhas.slice(0, 44).map((l, i) => { const m = l.match(/^(Objetivo:|Serão instalados:|Abastecimento:|Afastamentos[^:]*:)(.*)$/); return <text key={i} x={TX0 + 10} y={GY0 + 274 + i * 15.5} fontSize="11.5" fontFamily="Arial">{m ? <><tspan fontWeight="700">{m[1]}</tspan>{m[2]}</> : l}</text>; })}
    </svg>
  );
});

// ── editor
export default function CroquiEditor({ croqui: cq0, setCroqui, dados, centralPadrao, aoAbrirFolha, rotuloFolha = '📄 Folha do croqui', extraTopo = null }) {
  const [menu, setMenu] = useState(false);
  const croqui = cq0 || { itens: [] };
  const itens = croqui.itens || [];
  const [ferr, setFerr] = useState('sel');
  const [simb, setSimb] = useState('janela');
  const [texPiso, setTexPiso] = useState('grama');
  const [estDiv, setEstDiv] = useState('divisa');
  const [famTubo, setFamTubo] = useState('multicamada');
  const [cfgCentral, setCfgCentral] = useState(false); // configurar a central antes de inserir
  const [kitNovo, setKitNovo] = useState(null);
  const [pergunta, setPergunta] = useState(null); // { id, tipo: 'obj'|'central', n } — cotar automático?
  const [editTxt, setEditTxt] = useState(null); // { id } edição do texto do item selecionado
  const [sel, setSel] = useState(null);
  const [vb, setVb] = useState(null); // viewBox [x, y, w]
  const [hist, setHist] = useState([]);
  const [rasc, setRasc] = useState(null); // desenho em andamento
  const [painel, setPainel] = useState(null); // 'modelos' | 'fundo' | 'ia' | 'simb'
  const [ia, setIa] = useState({});
  const [calib, setCalib] = useState(null); // calibração do fundo: { a?, b? }
  const painelRef = useRef(null), ultToque = useRef({});
  const [cheia, setCheia] = useState(false); // tela cheia (celular)
  const [mais, setMais] = useState(false); // painel de opções do item na tela cheia
  const [, setTam] = useState(0);
  useEffect(() => { const el = wrap.current; if (!el || typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(() => setTam((n) => n + 1)); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { if (!sel) setMais(false); }, [sel]);
  useEffect(() => { const t = setTimeout(() => enquadrar(), 320); return () => clearTimeout(t); }, [cheia]); // eslint-disable-line
  useEffect(() => { document.body.classList.toggle('cq-cheia-on', cheia); return () => document.body.classList.remove('cq-cheia-on'); }, [cheia]);
  const svg = useRef(null), ptrs = useRef(new Map()), arr = useRef(null), wrap = useRef(null);
  const ruins = useMemo(() => new Set(conflitos(itens).map((c) => c.id)), [itens]);
  const cf = useMemo(() => conflitos(itens), [itens]);
  const salvar = (fn, semHist) => { const novo = typeof fn === 'function' ? fn(croqui) : fn; if (!semHist) setHist((h) => [...h.slice(-40), croqui]); setCroqui(novo); };
  const setItens = (fn, semHist) => salvar((c) => ({ ...c, itens: typeof fn === 'function' ? fn(c.itens || []) : fn }), semHist);
  const desfazer = () => setHist((h) => { if (!h.length) return h; setCroqui(h[h.length - 1]); return h.slice(0, -1); });
  // enquadra tudo
  const enquadrar = () => { const [x0, y0, x1, y1] = caixaItens(itens.length ? itens : [{ t: 'texto', x: 0, y: 0 }, { t: 'texto', x: 30, y: 20 }]); const el = wrap.current; const asp = el ? el.clientHeight / el.clientWidth : 0.7; const w = Math.max(x1 - x0 + 6, (y1 - y0 + 6) / asp, 12); setVb([(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - (w * asp) / 2, w]); };
  useEffect(() => { if (!vb) enquadrar(); }, []); // eslint-disable-line
  // a central do croqui acompanha o modelo escolhido (avaliação / projeto)
  useEffect(() => { if (!centralPadrao?.kit) return; const muda = itens.some((i) => i.t === 'central' && i.doModelo && JSON.stringify(i.kit) !== JSON.stringify(centralPadrao.kit)); if (muda) setItens((l) => l.map((i) => (i.t === 'central' && i.doModelo ? { ...i, ...centralPadrao } : i)), true); }, [JSON.stringify(centralPadrao?.kit)]); // eslint-disable-line
  const nAnt = useRef(itens.length);
  useEffect(() => { if (nAnt.current === 0 && itens.length > 1) setTimeout(enquadrar, 30); /* só quando entra um conjunto (modelo, foto, IA) */ nAnt.current = itens.length; }, [itens.length]); // eslint-disable-line
  const asp = wrap.current ? wrap.current.clientHeight / wrap.current.clientWidth : 0.7;
  const V = vb || [-5, -5, 40];
  const pt = (e) => { const s = svg.current; const p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(s.getScreenCTM().inverse()); return [q.x, q.y]; };
  const snap = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
  // ângulo em passos de 15° (linhas retas e alinhadas)
  const orto = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const s15 = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12); if (Math.abs(ang - s15) < 0.06) ang = s15; return snap([a[0] + Math.cos(ang) * L, a[1] + Math.sin(ang) * L]); };
  const it = itens.find((i) => i.id === sel);
  // itens que pedem cota até a central (o que tem afastamento ou desenha o terreno)
  const cotavel = (i) => (i.t === 'simb' && i.k !== 'norte') || ['edif', 'divisa', 'muro', 'rua'].includes(i.t);
  const cotasPara = (novo, lista) => {
    const cs = lista.filter((i) => i.t === 'central'), out = [];
    if (novo.t === 'central') {
      out.push({ id: uid(), t: 'cota', auto: { a: novo.id, dim: 'w' } }, { id: uid(), t: 'cota', auto: { a: novo.id, dim: 'h' } });
      for (const o of lista) if (cotavel(o) && (cotaEntre(novo, o)?.d ?? 99) < 12) out.push({ id: uid(), t: 'cota', auto: { a: novo.id, b: o.id } });
    } else if (cotavel(novo) && cs.length) {
      const c = cs.map((c2) => [c2, cotaEntre(c2, novo)?.d ?? 99]).sort((x, y) => x[1] - y[1])[0][0];
      out.push({ id: uid(), t: 'cota', auto: { a: c.id, b: novo.id } });
    }
    return out;
  };
  const colocar = (novo) => {
    const modo = croqui.cotaAuto, extra = modo === 'nunca' ? [] : cotasPara(novo, itens);
    if (modo === 'sempre') setItens((l) => [...l, novo, ...extra]);
    else { setItens((l) => [...l, novo]); if (extra.length) setPergunta({ id: novo.id, tipo: novo.t === 'central' ? 'central' : 'obj', n: extra.length, d: novo.t !== 'central' ? cotaEntre(itens.filter((i) => i.t === 'central').map((c) => [c, cotaEntre(c, novo)?.d ?? 99]).sort((x, y) => x[1] - y[1])[0][0], novo)?.d : null }); }
    setSel(novo.id); if (!['tubo', 'mang', 'muro', 'divisa'].includes(novo.t)) setFerr('sel'); // linhas continuam na mesma ferramenta
  };
  const aceitarCota = (sempre) => { const novo = itens.find((i) => i.id === pergunta?.id); setPergunta(null); if (!novo && !sempre) return; salvar((cq) => ({ ...cq, ...(sempre ? { cotaAuto: 'sempre' } : {}), itens: [...(cq.itens || []), ...(novo ? cotasPara(novo, cq.itens || []) : [])] })); };
  const mudar = (p, semHist) => setItens((l) => l.map((i) => (i.id === sel ? { ...i, ...p } : i)), semHist);

  const down = (e) => {
    if (e.isPrimary) { ptrs.current.clear(); arr.current = null; } // dedo novo: descarta toques perdidos (evita travar em "pinça")
    ptrs.current.set(e.pointerId, [e.clientX, e.clientY]); try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ok */ }
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; arr.current = { k: 'pinca', d0: Math.hypot(a[0] - b[0], a[1] - b[1]), vb0: V, m0: pt({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }) }; setRasc(null); return; }
    const p = pt(e);
    if (calib) { if (!calib.a) setCalib({ a: p }); else { setCalib({ ...calib, b: p }); } return; }
    if (ferr === 'sel') {
      const h = e.target.closest?.('[data-h]');
      if (h && it) { arr.current = { k: 'alca', h: h.getAttribute('data-h'), it0: it }; salvar((c) => c); return; }
      const g = e.target.closest?.('[data-id]'); const id = g?.getAttribute('data-id');
      if (id && id === sel && e.target.closest?.('[data-lab]')) { const i0 = itens.find((i) => i.id === id); if (i0 && !i0.auto) { arr.current = { k: 'lab', p0: p, it0: i0, hist: false }; return; } }
      if (id) { const i0 = itens.find((i) => i.id === id); setSel(id); arr.current = i0?.auto ? null : { k: 'mover', p0: p, it0: i0, hist: false }; return; }
      setSel(null); arr.current = { k: 'pan', c0: [e.clientX, e.clientY], vb0: V }; return;
    }
    const q = snap(p);
    if (['edif', 'piso'].includes(ferr)) { setRasc({ t: ferr, a: q, b: q }); arr.current = { k: 'rasc' }; return; }
    if (['rua', 'divisa', 'muro', 'tubo', 'mang', 'cota', 'seta'].includes(ferr)) {
      // começando perto da ponta de um tubo/muro/cerca já desenhado: continua a mesma linha
      if (['tubo', 'mang', 'muro', 'divisa'].includes(ferr)) { const lim = Math.max(0.5, hs * 2.5); let best = null; for (const i of itens) { if (i.t !== ferr || !i.pts) continue; for (const [fim, pt] of [['fim', i.pts[i.pts.length - 1]], ['ini', i.pts[0]]]) { const d = Math.hypot(pt[0] - p[0], pt[1] - p[1]); if (d < lim && (!best || d < best.d || (i.id === sel && d <= best.d))) best = { d, id: i.id, fim, pt }; } } if (best) { setRasc({ t: ferr, a: best.pt, b: best.pt, cont: best }); arr.current = { k: 'rasc' }; return; } }
      setRasc({ t: ferr, a: q, b: q }); arr.current = { k: 'rasc' }; return;
    }
    if (ferr === 'texto') { const id = uid(); setItens((l) => [...l, { id, t: 'texto', x: q[0], y: q[1], nome: '', tam: 0.6 }]); setSel(id); setFerr('sel'); setEditTxt({ id, novo: true }); return; }
    if (ferr === 'bobtail' || ferr === 'simb') { const k2 = ferr === 'bobtail' ? 'bobtail' : simb; colocar({ id: uid(), t: 'simb', k: k2, x: q[0], y: q[1], rot: 0 }); return; }
    if (ferr === 'central') { const kit = kitNovo || centralPadrao?.kit || { tanque: 'B190', qtd: 1 }, d = cqDaCentral(kit) || { w: 1.5, h: 1.25 }, igual = !!centralPadrao?.kit && JSON.stringify(kit) === JSON.stringify(centralPadrao.kit), c = { ...d, kit, tanque: kit.tanque, qtd: kit.qtd, nome: igual ? centralPadrao.nome : nomeKit(kit) }; colocar({ id: uid(), t: 'central', x: q[0], y: q[1], rot: 0, ...c, doModelo: igual }); }
  };
  const move = (e) => {
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, [e.clientX, e.clientY]);
    const a = arr.current; if (!a) return;
    if (a.k === 'pinca') { const v = [...ptrs.current.values()]; if (v.length < 2) return; const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); const w = Math.min(400, Math.max(4, (a.vb0[2] * a.d0) / d)); const f = w / a.vb0[2]; setVb([a.m0[0] - (a.m0[0] - a.vb0[0]) * f, a.m0[1] - (a.m0[1] - a.vb0[1]) * f, w]); return; }
    if (a.k === 'pan') { const r = svg.current.getBoundingClientRect(), s = a.vb0[2] / r.width; setVb([a.vb0[0] - (e.clientX - a.c0[0]) * s, a.vb0[1] - (e.clientY - a.c0[1]) * s, a.vb0[2]]); return; }
    const p = pt(e);
    if (a.k === 'rasc') { setRasc((r) => r && { ...r, b: ['edif', 'piso'].includes(r.t) ? snap(p) : orto(r.a, p) }); return; }
    if (a.k === 'lab') { const dx = Math.round((p[0] - a.p0[0]) * 20) / 20, dy = Math.round((p[1] - a.p0[1]) * 20) / 20; if (!dx && !dy) return; if (!a.hist) { setHist((h) => [...h.slice(-40), croqui]); a.hist = true; } const l0 = a.it0.lab || [0, 0]; setItens((l) => l.map((i) => (i.id === a.it0.id ? { ...i, lab: [r1(l0[0] + dx), r1(l0[1] + dy)] } : i)), true); return; }
    if (a.k === 'mover') {
      const dx = Math.round((p[0] - a.p0[0]) * 10) / 10, dy = Math.round((p[1] - a.p0[1]) * 10) / 10; if (!dx && !dy) return;
      if (!a.hist) { setHist((h) => [...h.slice(-40), croqui]); a.hist = true; }
      const i0 = a.it0; const n = i0.pts ? { pts: i0.pts.map((q) => [r1(q[0] + dx), r1(q[1] + dy)]) } : { x: r1(i0.x + dx), y: r1(i0.y + dy) };
      setItens((l) => l.map((i) => (i.id === i0.id ? { ...i, ...n } : i)), true); return;
    }
    if (a.k === 'alca') {
      const i0 = a.it0, q = snap(p);
      if (a.h.startsWith('p')) { const k2 = +a.h.slice(1); const pts = i0.pts.map((v, j) => (j === k2 ? (j > 0 && i0.t !== 'mang' ? orto(i0.pts[j - 1], p) : q) : v)); setItens((l) => l.map((i) => (i.id === i0.id ? { ...i, pts } : i)), true); return; }
      if (a.h === 'g') { let an = (Math.atan2(p[0] - i0.x, -(p[1] - i0.y)) * 180) / Math.PI; const s15 = Math.round(an / 15) * 15; if (Math.abs(an - s15) < 5) an = s15; setItens((l) => l.map((i) => (i.id === i0.id ? { ...i, rot: Math.round(((an % 360) + 360) % 360) } : i)), true); return; }
      if (a.h === 'r') { // redimensionar pelo canto (retângulos)
        const ang = ((i0.rot || 0) * Math.PI) / 180, loc = rot([q[0] - i0.x, q[1] - i0.y], -ang), opp = [-i0.w / 2, -i0.h / 2];
        const w = Math.max(0.3, r1(loc[0] - opp[0])), h = Math.max(0.3, r1(loc[1] - opp[1])); const cLoc = [opp[0] + w / 2, opp[1] + h / 2], cW = rot(cLoc, ang);
        setItens((l) => l.map((i) => (i.id === i0.id ? { ...i, w, h, x: r1(i0.x + cW[0]), y: r1(i0.y + cW[1]) } : i)), true);
      }
    }
  };
  const up = (e) => {
    ptrs.current.delete(e.pointerId);
    const a = arr.current; arr.current = null;
    // toque duplo (sem arrastar) no mesmo item abre a edição do texto
    if (a?.k === 'mover' && !a.hist) { const agora = Date.now(), id = a.it0.id; if (ultToque.current.id === id && agora - ultToque.current.t < 400 && temTexto(a.it0)) { setEditTxt({ id }); ultToque.current = {}; } else ultToque.current = { id, t: agora }; }
    if (a?.k === 'rasc' && rasc) {
      const { t, a: A, b: B, cont } = rasc; setRasc(null);
      if (cont && Math.hypot(B[0] - A[0], B[1] - A[1]) >= 0.3) { setItens((l) => l.map((i) => (i.id === cont.id ? { ...i, pts: cont.fim === 'fim' ? [...i.pts, B] : [B, ...i.pts] } : i))); setSel(cont.id); return; }
      if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 0.3) return;
      const id = uid();
      if (t === 'edif' || t === 'piso') colocar({ id, t, x: r1((A[0] + B[0]) / 2), y: r1((A[1] + B[1]) / 2), w: r1(Math.abs(B[0] - A[0])), h: r1(Math.abs(B[1] - A[1])), rot: 0, ...(t === 'edif' ? { nome: 'EDIFICAÇÃO' } : { tex: texPiso }) });
      else colocar({ id, t, pts: [A, B], ...(t === 'rua' ? { larg: 7, calc: 2, nome: 'RUA' } : t === 'mang' ? { max: 30 } : t === 'divisa' ? { estilo: estDiv } : t === 'tubo' ? { fam: famTubo, diam: TUBOS[famTubo].d[famTubo === 'liquida' ? 1 : Math.min(1, TUBOS[famTubo].d.length - 1)] } : {}) });
    }
  };
  const roda = (e) => { e.preventDefault(); const p = pt(e), f = e.deltaY < 0 ? 0.87 : 1.15, w = Math.min(400, Math.max(4, V[2] * f)), g = w / V[2]; setVb([p[0] - (p[0] - V[0]) * g, p[1] - (p[1] - V[1]) * g, w]); };
  useEffect(() => { const s = svg.current; if (!s) return; s.addEventListener('wheel', roda, { passive: false }); return () => s.removeEventListener('wheel', roda); });
  useEffect(() => { const k = (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { setItens((l) => l.filter((i) => i.id !== sel)); setSel(null); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });

  // fundo (print do mapa/satélite ou foto do terreno) com escala por 2 pontos
  const fundoArq = (file) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const max = 1600, s = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const src = c.toDataURL('image/jpeg', 0.8); const mpp = 40 / c.width; salvar((cq) => ({ ...cq, fundo: { src, w: c.width, h: c.height, mpp, x: V[0], y: V[1], opac: 0.6 } })); setCalib({}); }; im.src = r.result; }; r.readAsDataURL(file); };
  const aplicarCalib = (L) => { const f = croqui.fundo; if (!f || !calib?.a || !calib?.b) return; const d = Math.hypot(calib.b[0] - calib.a[0], calib.b[1] - calib.a[1]); if (!(d > 0.05 && L > 0)) return; const k = L / d; salvar((cq) => ({ ...cq, fundo: { ...f, mpp: f.mpp * k, x: calib.a[0] - (calib.a[0] - f.x) * k, y: calib.a[1] - (calib.a[1] - f.y) * k } })); setCalib(null); };

  // foto do rascunho → IA monta o croqui
  const iaRascunho = async (file, dica) => {
    setIa({ carregando: true });
    try {
      const b64 = await new Promise((ok) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const s = Math.min(1, 1500 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]); }; im.src = r.result; }; r.readAsDataURL(file); });
      const { data, error } = await supa.functions.invoke('iso-ia', { body: { acao: 'croqui_foto', imagem: b64, dica } });
      if (error) throw new Error(error.message); if (data?.erro) throw new Error(data.erro);
      const novos = (data.itens || []).map((x) => doIA(x)).filter(Boolean);
      if (!novos.length) throw new Error('A IA não achou elementos no desenho.');
      salvar((cq) => ({ ...cq, itens: [...(cq.itens || []).filter((i) => i.daFoto), ...novos], obs: data.observacoes ? data.observacoes : cq.obs }));
      setIa({ ok: `${novos.length} elementos montados a partir do desenho. Confira as medidas.` }); setPainel(null); setMenu(false); setTimeout(enquadrar, 50);
    } catch (e) { setIa({ erro: e.message }); }
  };
  const iaObs = async () => {
    setIa({ carregando: 'obs' });
    try {
      const d = { cliente: dados.cliente, consultor: dados.consultor, objetivo: dados.croquiObjetivo, centrais: itens.filter((i) => i.t === 'central').map((c) => c.nome), mangueira_m: mangs(itens).map((v) => r1(v)), afastamentos_problema: cf.map((c) => `${c.nome} ${fmt(c.d, 1)} m (mín ${c.req} m)`), elementos: itens.filter((i) => i.nome).map((i) => i.nome).slice(0, 30), texto_atual: croqui.obs ?? obsAutomatica(dados, itens) };
      const { data, error } = await supa.functions.invoke('iso-ia', { body: { acao: 'croqui_obs', dados: d } });
      if (error) throw new Error(error.message); if (data?.erro) throw new Error(data.erro);
      salvar((cq) => ({ ...cq, obs: data.texto })); setIa({});
    } catch (e) { setIa({ erro: e.message }); }
  };

  const grade = []; { const step = V[2] > 120 ? 10 : V[2] > 50 ? 5 : 1; const x0 = Math.floor(V[0] / step) * step, y0 = Math.floor(V[1] / step) * step; for (let x = x0; x < V[0] + V[2]; x += step) grade.push(<line key={'x' + x} x1={x} y1={V[1]} x2={x} y2={V[1] + V[2] * 2} stroke={x % (step * 5) === 0 ? '#cbd5e1' : '#e2e8f0'} strokeWidth={V[2] / 900} />); for (let y = y0; y < V[1] + V[2] * 2; y += step) grade.push(<line key={'y' + y} x1={V[0]} y1={y} x2={V[0] + V[2]} y2={y} stroke={y % (step * 5) === 0 ? '#cbd5e1' : '#e2e8f0'} strokeWidth={V[2] / 900} />); }
  const grosso = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const hs = (grosso ? 11 : 7) / ((wrap.current?.clientWidth || 800) / V[2]); // tamanho das alças em pixels fixos
  const pxm = (wrap.current?.clientWidth || 800) / V[2], fsEd = Math.min(3, Math.max(1, 10 / (0.45 * pxm)));
  const giro = it && !it.pts && !it.auto ? (() => { const S = it.t === 'simb' ? SIMBOLOS[it.k] : null, hh = it.h || S?.h || 0.6, kS = S && it.k !== 'bobtail' ? Math.max(1, (0.55 * fsEd) / Math.max(S.w, S.h)) : 1, dd = (hh * kS) / 2 + hs * 3, an = ((it.rot || 0) * Math.PI) / 180; return [it.x + Math.sin(an) * dd, it.y - Math.cos(an) * dd]; })() : null;
  const alcas = it && ferr === 'sel' && !it.auto ? (it.pts ? it.pts.map((p, i) => <circle key={i} data-h={'p' + i} cx={p[0]} cy={p[1]} r={hs} fill="#fff" stroke="#2563eb" strokeWidth={hs / 3} />) : [
    ...(it.w && it.t !== 'simb' ? [<circle key="r" data-h="r" cx={cantos(it)[2][0]} cy={cantos(it)[2][1]} r={hs} fill="#fff" stroke="#2563eb" strokeWidth={hs / 3} />] : []),
    <g key="g"><line x1={it.x} y1={it.y} x2={giro[0]} y2={giro[1]} stroke="#16a34a" strokeWidth={hs / 4} strokeDasharray={`${hs / 2} ${hs / 3}`} /><circle data-h="g" cx={giro[0]} cy={giro[1]} r={hs * 1.05} fill="#dcfce7" stroke="#16a34a" strokeWidth={hs / 3} /><path data-h="g" d={`M${giro[0] - hs * 0.5} ${giro[1]} a${hs * 0.5} ${hs * 0.5} 0 1 1 ${hs * 0.5} ${hs * 0.5}`} stroke="#15803d" strokeWidth={hs / 4} fill="none" /></g>,
  ]) : null;
  const rascItem = rasc && (['edif', 'piso'].includes(rasc.t) ? { id: 'r', t: rasc.t, x: (rasc.a[0] + rasc.b[0]) / 2, y: (rasc.a[1] + rasc.b[1]) / 2, w: Math.abs(rasc.b[0] - rasc.a[0]) || 0.1, h: Math.abs(rasc.b[1] - rasc.a[1]) || 0.1, tex: texPiso, nome: `${fmt(Math.abs(rasc.b[0] - rasc.a[0]), 1)} × ${fmt(Math.abs(rasc.b[1] - rasc.a[1]), 1)} m` } : { id: 'r', t: rasc.t === 'seta' || rasc.t === 'mang' ? rasc.t : rasc.t === 'cota' ? 'cota' : rasc.t, pts: [rasc.a, rasc.b], larg: 7, calc: 2 });
  const comp = rasc && !['edif', 'piso'].includes(rasc.t) ? Math.hypot(rasc.b[0] - rasc.a[0], rasc.b[1] - rasc.a[1]) : null;
  const f = croqui.fundo;
  const dica = calib ? (calib.a ? (calib.b ? 'Digite a medida real entre os dois pontos.' : 'Toque no 2º ponto da medida conhecida.') : 'Toque no 1º ponto de uma medida que você conhece no fundo (ex.: largura do lote).') : ferr === 'sel' ? (sel ? 'Arraste para mover. Arraste o nome para mudar ele de lugar. Bolinha verde: girar.' : 'Toque num item para editar. Arraste o vazio para andar; dois dedos dão zoom.') : ['edif', 'piso'].includes(ferr) ? 'Arraste de um canto ao outro.' : ['tubo', 'mang', 'muro', 'divisa'].includes(ferr) ? 'Arraste para desenhar. Para seguir, arraste de novo a partir da ponta (bolinha). Toque em Mover (seta) para terminar.' : ['rua', 'divisa', 'muro', 'tubo', 'mang', 'cota', 'seta'].includes(ferr) ? 'Arraste do começo ao fim (trava em 15°).' : 'Toque onde quer colocar.';

  return (
    <div className={`cqed${cheia ? ' cheia' : ''}`}>
      {cheia && <div className="cq-cheia-top"><b>🗺️ Croqui</b><span className="muted small">{dica}</span><button className="primary" onClick={() => { setCheia(false); setTimeout(enquadrar, 60); }}>✓ Sair</button></div>}
      <div className="cq-ferr">{FERR.map(([k, nm]) => <button key={k} title={nm} aria-label={nm} className={ferr === k ? 'on' : ''} onClick={() => { if (k === 'central') { setKitNovo((kk) => kk || centralPadrao?.kit || { tanque: 'B190', qtd: 1 }); setCfgCentral(true); setMenu(false); return; } setFerr(k); setSel(null); setEditTxt(null); setCalib(null); setMenu(false); setPainel(k === 'simb' ? 'simb' : painel === 'simb' ? null : painel); }}><Ic n={k} s={24} /></button>)}
        <span className="cq-ferr-sep" />
        {aoAbrirFolha && <button title={rotuloFolha} aria-label="Folha" className="cq-ferr-folha" onClick={aoAbrirFolha}><svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 2h9l5 5v15H6z" fill="#fff" stroke="#0f2a4a" strokeWidth="1.6" strokeLinejoin="round" /><path d="M15 2v5h5" fill="none" stroke="#0f2a4a" strokeWidth="1.6" /><path d="M9 12h8M9 15h8M9 18h5" stroke="#e30613" strokeWidth="1.6" /></svg></button>}
        <button title="Mais opções: cliente, medidas, modelos, fundo, observações" aria-label="Mais" className={'cq-ferr-mais' + (menu ? ' on' : '')} onClick={() => { setMenu(!menu); setPainel(painel === 'simb' ? null : painel); }}><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="5" cy="12" r="2.2" fill="currentColor" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /><circle cx="19" cy="12" r="2.2" fill="currentColor" /></svg></button>
      </div>
      {cfgCentral && <div className="modal-bg" style={{ position: 'fixed', zIndex: 90 }} onClick={() => setCfgCentral(false)}><div className="modal" style={{ maxHeight: '88vh', overflowY: 'auto', maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">Configurar a central <button className="link-btn" onClick={() => setCfgCentral(false)}>✕</button></div>
        <p className="muted small" style={{ margin: '0 0 8px' }}>Escolha o recipiente, a quantidade e os equipamentos. Depois toque no croqui onde a central vai ficar.</p>
        <EscolhaCentral c={kitNovo || { tanque: 'B190', qtd: 1 }} set={(pp) => setKitNovo((kk) => ({ ...(kk || { tanque: 'B190', qtd: 1 }), ...pp }))} opcaoPecas={false} />
        <div className="modal-actions"><button onClick={() => setCfgCentral(false)}>Cancelar</button><button className="primary" onClick={() => { setCfgCentral(false); setFerr('central'); setSel(null); }}>✓ Inserir no croqui ({nomeKit(kitNovo || { tanque: 'B190', qtd: 1 })})</button></div>
      </div></div>}
      {(() => { const nm = FERR.find(([k]) => k === ferr)?.[1]; return ferr !== 'sel' && <div className="cq-ferr-nome">{nm}</div>; })()}
      {ferr === 'piso' && <div className="cq-sub"><span>Tipo do piso:</span>{Object.entries(TEXTURAS).map(([k, t]) => <button key={k} className={texPiso === k ? 'on' : ''} onClick={() => setTexPiso(k)}><svg width="22" height="22" viewBox="0 0 1.2 1.2"><Defs /><rect width="1.2" height="1.2" rx="0.15" fill={`url(#cq-${k})`} /></svg>{t}</button>)}</div>}
      {painel === 'simb' && <div className="cq-simb">{Object.entries(GRUPOS_SIMB).map(([g, gn]) => <div key={g} className="cq-simb-g"><span>{gn}</span><div>{Object.entries(SIMBOLOS).filter(([k, x]) => x.g === g && k !== 'bobtail').map(([k, x]) => <button key={k} className={simb === k ? 'on' : ''} onClick={() => { setSimb(k); setFerr('simb'); setPainel(null); }}><svg viewBox="-0.6 -0.6 1.2 1.2" width="30" height="30"><Defs /><g transform={`scale(${0.9 / Math.max(x.w, x.h, 0.5)})`}><SimboloDesenho k={k} w={x.w} h={x.h} /></g></svg><small>{x.nome}{x.req ? ` · ${String(TIPOS_OBJ[x.req].req).replace('.', ',')} m` : ''}</small></button>)}</div></div>)}</div>}
      {ferr === 'divisa' && <div className="cq-sub"><span>Tipo de linha:</span>{Object.entries(LINHAS).map(([k, x]) => <button key={k} className={estDiv === k ? 'on' : ''} onClick={() => setEstDiv(k)}><svg width="26" height="14" viewBox="0 0 6 3"><Defs /><Item it={{ id: 'x', t: 'divisa', estilo: k, nome: '', pts: [[0.3, 1.5], [5.7, 1.5]] }} /></svg>{x.nome}{x.req ? ` · ${String(x.req).replace('.', ',')} m` : ''}</button>)}</div>}
      {ferr === 'tubo' && <div className="cq-sub"><span>Tubo:</span>{Object.entries(TUBOS).map(([k, x]) => <button key={k} className={famTubo === k ? 'on' : ''} onClick={() => setFamTubo(k)}><i className="cq-cor" style={{ background: x.cor[1], borderColor: x.cor[0] }} />{x.nome}</button>)}</div>}
      <div className="cq-area" ref={wrap}>
        <svg ref={svg} viewBox={`${V[0]} ${V[1]} ${V[2]} ${V[2] * asp}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={(e) => ptrs.current.delete(e.pointerId)} style={{ touchAction: 'none' }}>
          <Defs />
          <rect x={V[0]} y={V[1]} width={V[2]} height={V[2] * 2} fill="#f8fafc" />
          {grade}
          {f?.src && <image href={f.src} x={f.x} y={f.y} width={f.w * f.mpp} height={f.h * f.mpp} opacity={f.opac ?? 0.6} preserveAspectRatio="none" style={{ pointerEvents: 'none' }} />}
          <FS.Provider value={fsEd}><HIT.Provider value={V[2] / 26}><MED.Provider value={!!croqui.medidas}><Itens itens={itens} sel={sel} ruins={ruins} /></MED.Provider></HIT.Provider></FS.Provider>
          {rascItem && <g opacity={0.75}><Item it={rascItem} /></g>}
          {comp != null && <T x={rasc.b[0]} y={rasc.b[1] - hs * 2} tam={hs * 1.6} cor="#1d4ed8" fundo="#fff">{fmt(comp, 1)} m</T>}
          {alcas}
          {['tubo', 'mang', 'muro', 'divisa'].includes(ferr) && !rasc && itens.filter((i) => i.t === ferr && i.pts).flatMap((i) => [i.pts[0], i.pts[i.pts.length - 1]].map((pt, k) => <circle key={i.id + k} cx={pt[0]} cy={pt[1]} r={hs} fill="#dbeafe" stroke="#2563eb" strokeWidth={hs / 3} style={{ pointerEvents: 'none' }} />))}
          {calib?.a && <circle cx={calib.a[0]} cy={calib.a[1]} r={hs} fill="#7c3aed" />}{calib?.b && <><circle cx={calib.b[0]} cy={calib.b[1]} r={hs} fill="#7c3aed" /><line x1={calib.a[0]} y1={calib.a[1]} x2={calib.b[0]} y2={calib.b[1]} stroke="#7c3aed" strokeWidth={hs / 2} /></>}
        </svg>
        <div className="cq-zoom"><button onClick={() => setVb([V[0] + V[2] * 0.1, V[1] + V[2] * asp * 0.1, V[2] * 0.8])}>＋</button><button onClick={() => setVb([V[0] - V[2] * 0.125, V[1] - V[2] * asp * 0.125, V[2] * 1.25])}>−</button><button title="Ver tudo" onClick={enquadrar}>⤢</button><button title="Desfazer" disabled={!hist.length} onClick={desfazer}>↶</button>{!cheia && <button className="cq-btn-cheia" title="Tela cheia" onClick={() => { setCheia(true); setTimeout(enquadrar, 180); }}>⛶</button>}</div>
        {!editTxt && !cheia && !pergunta && <div className="cq-dica">{dica}</div>}
        {cf.length > 0 && !it && !pergunta && !editTxt && <div className="cq-alerta flut">⚠ Afastamento: {cf.map((c) => `${c.nome} a ${fmt(c.d, 1)} m da central (mín. ${fmt(c.req, 1)} m)`).join(' · ')}</div>}
        {pergunta && !editTxt && <div className="cq-pergunta" onPointerDown={(e) => e.stopPropagation()}>
          <span>📏 {pergunta.tipo === 'central' ? `Colocar as cotas da central (largura, profundidade${pergunta.n > 2 ? ` e distância até ${pergunta.n - 2} ${pergunta.n - 2 > 1 ? 'itens próximos' : 'item próximo'}` : ''})?` : `Cotar a distância até a central${pergunta.d != null ? ` (${fmt(pergunta.d, 2)} m)` : ''}?`}</span>
          <div><button className="primary" onClick={() => aceitarCota(false)}>✓ Cotar</button><button onClick={() => aceitarCota(true)}>Sempre</button><button onClick={() => setPergunta(null)}>Agora não</button><button className="link-btn" onClick={() => { setPergunta(null); salvar((cq) => ({ ...cq, cotaAuto: 'nunca' }), true); }}>Nunca perguntar</button></div>
        </div>}
        {it && !calib && !editTxt && ferr === 'sel' && <div className="cq-selbar">
          <b>{nomeTipo(it)}</b>
          {temTexto(it) && <button onClick={() => setEditTxt({ id: it.id })}>✏️ Texto</button>}
          {cotavel(it) && itens.some((i) => i.t === 'central') && <button title="Cotar até a central" onClick={() => setItens((l) => [...l, ...cotasPara(it, l)])}>📏</button>}
          {it.t === 'central' && <button title="Cotas da central" onClick={() => setItens((l) => [...l, ...cotasPara(it, l.filter((i) => !(i.auto && i.auto.a === it.id)))])}>📏</button>}
          {(it.w || it.t === 'texto' || it.t === 'simb') && <button onClick={() => mudar({ rot: ((it.rot || 0) + 90) % 360 })} title="Girar 90°">⟳</button>}
          <button onClick={() => { const id = uid(); setItens((l) => [...l, { ...it, id, ...(it.pts ? { pts: it.pts.map((p) => [p[0] + 1, p[1] + 1]) } : { x: it.x + 1, y: it.y + 1 }) }]); setSel(id); }} title="Duplicar">⧉</button>
          <button className="perigo" onClick={() => { setItens((l) => l.filter((i) => i.id !== sel)); setSel(null); }} title="Apagar">🗑</button>
          <button onClick={() => setMais((v) => !v)} title="Mais opções do item">⚙</button>
        </div>}
        {editTxt && itens.find((i) => i.id === editTxt.id) && <EditaTexto it={itens.find((i) => i.id === editTxt.id)} novo={editTxt.novo} fechar={(vals) => { const alvo = itens.find((i) => i.id === editTxt.id); setEditTxt(null); if (!vals) { if (editTxt.novo && !alvo.nome) setItens((l) => l.filter((i) => i.id !== alvo.id), true); return; } if (alvo.t === 'texto' && !vals.nome) { setItens((l) => l.filter((i) => i.id !== alvo.id)); setSel(null); return; } setItens((l) => l.map((i) => (i.id === alvo.id ? { ...i, ...vals } : i))); }} />}
      </div>
      {calib?.b && <div className="cq-prop"><label>Medida real entre os dois pontos (m)<input inputMode="decimal" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') aplicarCalib(num(e.target.value)); }} onBlur={(e) => num(e.target.value) > 0 && aplicarCalib(num(e.target.value))} placeholder="ex.: 12" /></label><button onClick={() => setCalib(null)}>Cancelar</button></div>}
      {it && !calib && mais && <div ref={painelRef} className="cq-sheet"><button className="cq-sheet-x" onClick={() => setMais(false)}>✕ Fechar</button><PainelItem it={it} mudar={mudar} apagar={() => { setItens((l) => l.filter((i) => i.id !== sel)); setSel(null); }} duplicar={() => { const id = uid(); setItens((l) => [...l, { ...it, id, ...(it.pts ? { pts: it.pts.map((p) => [p[0] + 1, p[1] + 1]) } : { x: it.x + 1, y: it.y + 1 }) }]); setSel(id); }} conflito={cf.filter((c) => c.id === it.id)} /></div>}
      {menu && <div className="cq-menu-bg" onClick={() => setMenu(false)} />}
      <div className={'cq-menu' + (menu ? ' aberto' : '')}>
      <div className="cq-menu-top"><b>Mais opções</b><button onClick={() => setMenu(false)}>✕</button></div>
      {extraTopo}
      <div className="cq-acoes">
        <button className={croqui.medidas ? 'on' : ''} onClick={() => salvar((cq) => ({ ...cq, medidas: !cq.medidas }))}>📏 Medidas {croqui.medidas ? 'ligadas' : 'desligadas'}</button>
        <button onClick={() => salvar((cq) => ({ ...cq, cotaAuto: !cq.cotaAuto ? 'sempre' : cq.cotaAuto === 'sempre' ? 'nunca' : undefined }))}>↔️ Cotas até a central: {!croqui.cotaAuto ? 'perguntar' : croqui.cotaAuto === 'sempre' ? 'sempre' : 'nunca'}</button>
        <button onClick={() => setPainel(painel === 'modelos' ? null : 'modelos')}>📋 Modelos</button>
        <button onClick={() => setPainel(painel === 'fundo' ? null : 'fundo')}>🗺 Fundo / satélite</button>
        <button onClick={() => setPainel(painel === 'ia' ? null : 'ia')}>🤖 Foto do rascunho</button>
        {aoAbrirFolha && <button className="primary" onClick={() => { setMenu(false); aoAbrirFolha(); }}>{rotuloFolha}</button>}
      </div>
      {painel === 'modelos' && <div className="cq-painel"><p className="sug">Comece de um modelo e ajuste. {itens.length ? 'O que já está desenhado é substituído (a central fica).' : ''}</p><div className="cq-grid">{Object.entries(MODELOS).map(([k, m]) => <button key={k} onClick={() => { salvar((cq) => ({ ...cq, itens: [...(cq.itens || []).filter((i) => i.t === 'central' || i.daFoto), ...m.itens()] })); setPainel(null); setMenu(false); setTimeout(enquadrar, 30); }}>{m.nome}</button>)}</div></div>}
      {painel === 'fundo' && <div className="cq-painel"><p className="sug">Coloque por baixo um <b>print do Google Maps / satélite</b> ou uma foto de cima do terreno e desenhe por cima. Depois marque uma medida conhecida para acertar a escala.</p>
        <label className="primary wide foto-btn">🖼 Escolher imagem<input type="file" accept="image/*" onChange={(e) => { if (e.target.files[0]) fundoArq(e.target.files[0]); e.target.value = ''; setPainel(null); setMenu(false); }} /></label>
        {f && <><label>Transparência<input type="range" min="0.15" max="1" step="0.05" value={f.opac ?? 0.6} onChange={(e) => salvar((cq) => ({ ...cq, fundo: { ...cq.fundo, opac: +e.target.value } }), true)} /></label><div className="row-btns"><button onClick={() => { setCalib({}); setPainel(null); setMenu(false); }}>📏 Acertar a escala</button><button onClick={() => salvar((cq) => ({ ...cq, fundo: null }))}>🗑 Tirar o fundo</button></div></>}</div>}
      {painel === 'ia' && <div className="cq-painel"><p className="sug">Tire foto do croqui feito à mão (ou de um croqui antigo). A IA monta os elementos editáveis em metros.</p>
        <label className="primary wide foto-btn">{ia.carregando === true ? '⏳ Lendo o desenho…' : '📷 Foto do rascunho'}<input type="file" accept="image/*" disabled={ia.carregando} onChange={(e) => { if (e.target.files[0]) iaRascunho(e.target.files[0]); e.target.value = ''; }} /></label></div>}
      {ia.erro && <div className="mp-te">{ia.erro}</div>}{ia.ok && <div className="ok-box">✓ {ia.ok}</div>}
      <div className="cq-obs"><div className="cq-obs-top"><b>Observações da folha</b><span><button className="link-btn" onClick={() => salvar((cq) => ({ ...cq, obs: undefined }))}>↺ automático</button><button className="link-btn" disabled={ia.carregando === 'obs'} onClick={iaObs}>{ia.carregando === 'obs' ? '⏳' : '🤖'} Melhorar com IA</button></span></div>
        <textarea rows={5} value={croqui.obs ?? obsAutomatica(dados, itens)} onChange={(e) => salvar((cq) => ({ ...cq, obs: e.target.value }), true)} /></div>
      </div>
    </div>
  );
}

const NOMES_T = { edif: 'Edificação', piso: 'Piso', rua: 'Rua', divisa: 'Divisa', muro: 'Muro', tubo: 'Tubo de gás', mang: 'Mangueira', cota: 'Cota', seta: 'Seta', texto: 'Texto', central: 'Central' };
const nomeTipo = (it) => (it.t === 'simb' ? SIMBOLOS[it.k]?.nome : NOMES_T[it.t]) || '';
const temTexto = (it) => !!it && it.t !== 'central' || false;
// caixa grande para escrever (aparece sobre o desenho; no celular abre o teclado)
function EditaTexto({ it, novo, fechar }) {
  const padrao = it.t === 'rua' ? 'RUA' : it.t === 'divisa' ? 'DIVISA PROPRIEDADE' : it.t === 'simb' ? (SIMBOLOS[it.k]?.nome || '') : '';
  const [nome, setNome] = useState(it.nome ?? padrao);
  const [calc, setCalc] = useState(it.calcNome ?? 'CALÇADA');
  const [tam, setTam] = useState(it.tam || 0.6);
  const [ft, setFt] = useState(it.ft || 1);
  const ok = () => fechar({ nome: nome.trim(), ...(it.t === 'rua' ? { calcNome: calc.trim() } : {}), ...(it.t === 'texto' ? { tam } : { ft }) });
  const rot = it.t === 'texto' ? 'Escreva o texto' : it.t === 'cota' ? 'Texto da cota (vazio = medida automática)' : it.t === 'seta' ? 'Texto na ponta da seta' : `Nome ${it.t === 'rua' ? 'da rua' : it.t === 'piso' ? 'do piso (ex.: GRAMADO)' : it.t === 'edif' ? 'da edificação' : 'do item'}`;
  return (
    <div className="cq-edtxt" onPointerDown={(e) => e.stopPropagation()}>
      <label>{rot}<input autoFocus value={nome} placeholder={it.t === 'texto' ? 'ex.: ENTRADA, ÁREA DE MANOBRA…' : ''} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') fechar(null); }} /></label>
      {it.t === 'rua' && <label>Texto da calçada<input value={calc} onChange={(e) => setCalc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} /></label>}
      {it.t !== 'texto' && <div className="cq-chips"><span className="muted small">Tamanho do texto:</span>{[[0.7, 'P'], [1, 'M'], [1.5, 'G'], [2.2, 'GG']].map(([f, r]) => <button key={f} className={ft === f ? 'on' : ''} onClick={() => setFt(f)}>{r}</button>)}</div>}
      {it.t === 'texto' && <div className="cq-chips"><span className="muted small">Tamanho:</span>{[[0.4, 'P'], [0.6, 'M'], [0.9, 'G'], [1.3, 'GG']].map(([t, r]) => <button key={t} className={tam === t ? 'on' : ''} onClick={() => setTam(t)}>{r}</button>)}</div>}
      <div className="row-btns"><button onClick={() => fechar(null)}>Cancelar</button><button className="primary" onClick={ok}>✓ OK</button></div>
      {novo && <p className="muted small" style={{ margin: 0 }}>Depois é só arrastar o texto para o lugar.</p>}
    </div>
  );
}

function PainelItem({ it, mudar, apagar, duplicar, conflito }) {
  const [cfg, setCfg] = useState(false);
  const nm = it.t === 'simb' ? SIMBOLOS[it.k]?.nome : { edif: 'Edificação', piso: 'Piso', rua: 'Rua', divisa: 'Divisa', muro: 'Muro / grade', tubo: 'Tubo de gás', mang: 'Mangueira', cota: 'Cota', seta: 'Seta', texto: 'Texto', central: 'Central' }[it.t];
  const L = it.pts ? (it.t === 'mang' ? comprSuave(it.pts) : compr(it.pts)) : null;
  return (
    <div className="cq-prop">
      <div className="cq-prop-top"><b>{nm}</b>{L != null && <span className="muted">{fmt(L, 1)} m</span>}{it.w && it.t !== 'simb' && <span className="muted">{fmt(it.w, 1)} × {fmt(it.h, 1)} m</span>}</div>
      {it.t !== 'cota' && <input value={it.nome ?? ''} placeholder={it.t === 'texto' ? 'Texto' : 'Nome / legenda'} onChange={(e) => mudar({ nome: e.target.value }, true)} />}
      {it.t === 'cota' && <input value={it.nome ?? ''} placeholder={`Valor automático: ${fmt(L)} m`} onChange={(e) => mudar({ nome: e.target.value }, true)} />}
      {it.t === 'piso' && <div className="cq-chips">{Object.entries(TEXTURAS).map(([k, t]) => <button key={k} className={(it.tex || 'concreto') === k ? 'on' : ''} onClick={() => mudar({ tex: k })}>{t}</button>)}</div>}
      {it.w && it.t !== 'simb' && <div className="cq-num"><label>Largura<input inputMode="decimal" value={String(it.w).replace('.', ',')} onChange={(e) => num(e.target.value) > 0 && mudar({ w: num(e.target.value) }, true)} /></label><label>Profund.<input inputMode="decimal" value={String(it.h).replace('.', ',')} onChange={(e) => num(e.target.value) > 0 && mudar({ h: num(e.target.value) }, true)} /></label></div>}
      {it.t === 'rua' && <input value={it.calcNome ?? 'CALÇADA'} placeholder="Texto da calçada" onChange={(e) => mudar({ calcNome: e.target.value }, true)} />}
      {it.t === 'rua' && <div className="cq-num"><label>Largura (m)<input inputMode="decimal" value={String(it.larg ?? 7).replace('.', ',')} onChange={(e) => mudar({ larg: num(e.target.value) || 7 }, true)} /></label><label>Calçada (m)<input inputMode="decimal" value={String(it.calc ?? 2).replace('.', ',')} onChange={(e) => mudar({ calc: num(e.target.value) }, true)} /></label></div>}
      {it.t === 'tubo' && <div className="cq-chips">{Object.entries(TUBOS).map(([k, x]) => <button key={k} className={(it.fam || 'multicamada') === k ? 'on' : ''} onClick={() => mudar({ fam: k, diam: x.d[Math.min(1, x.d.length - 1)] })}><i className="cq-cor" style={{ background: x.cor[1], borderColor: x.cor[0] }} />{x.nome}</button>)}</div>}
      {it.t === 'tubo' && <div className="cq-chips"><span className="muted small">Diâmetro:</span>{(TUBOS[it.fam || 'multicamada'] || TUBOS.multicamada).d.map((d) => <button key={d} className={String(it.diam ?? '') === String(d) ? 'on' : ''} onClick={() => mudar({ diam: d })}>{d}{TUBOS[it.fam || 'multicamada']?.u ? ' ' + TUBOS[it.fam || 'multicamada'].u : ''}</button>)}</div>}
      {it.t === 'tubo' && <label className="check"><input type="checkbox" checked={!!(it.enterrado ?? TUBOS[it.fam]?.ent)} onChange={(e) => mudar({ enterrado: e.target.checked })} /> Enterrado / embutido (tracejado)</label>}
      {it.t === 'tubo' && it.fam === 'liquida' && <label className="check"><input type="checkbox" checked={it.tomada !== false} onChange={(e) => mudar({ tomada: e.target.checked })} /> Tomada de abastecimento no começo do tubo</label>}
      {it.t === 'divisa' && <div className="cq-chips">{Object.entries(LINHAS).map(([k, x]) => <button key={k} className={(it.estilo || 'divisa') === k ? 'on' : ''} onClick={() => mudar({ estilo: k })}>{x.nome}</button>)}</div>}
      {it.t !== 'texto' && temTexto(it) && <div className="cq-chips"><span className="muted small">Tamanho do texto:</span>{[[0.7, 'P'], [1, 'M'], [1.5, 'G'], [2.2, 'GG']].map(([f, r]) => <button key={f} className={(it.ft || 1) === f ? 'on' : ''} onClick={() => mudar({ ft: f })}>{r}</button>)}</div>}
      {it.t === 'mang' && <label className="cq-num">Mangueira do bobtail (m)<input inputMode="decimal" value={String(it.max ?? 30).replace('.', ',')} onChange={(e) => mudar({ max: num(e.target.value) || 30 }, true)} /></label>}
      {it.t === 'mang' && it.max && L > it.max && <div className="mp-te">A mangueira passa de {fmt(it.max, 0)} m: aproxime o bobtail ou use tomada de abastecimento.</div>}
      {it.t === 'texto' && <div className="cq-chips">{[0.4, 0.6, 0.9, 1.3].map((t) => <button key={t} className={(it.tam || 0.6) === t ? 'on' : ''} onClick={() => mudar({ tam: t })}>{t < 0.5 ? 'P' : t < 0.7 ? 'M' : t < 1 ? 'G' : 'GG'}</button>)}</div>}
      {it.t === 'edif' && <div className="cq-chips">{['#6b7280', '#9ca3af', '#c4c9cf', '#0f766e', '#b45309'].map((c) => <button key={c} className={(it.cor || '#6b7280') === c ? 'on' : ''} style={{ background: c, color: '#fff', minWidth: 34 }} onClick={() => mudar({ cor: c })}>■</button>)}</div>}
      {it.t === 'central' && <button className="primary" onClick={() => setCfg(true)}>⚙ Configurar central (vertical/horizontal, vaporizador, filtro, bloqueador…)</button>}
      {cfg && <div className="modal-bg" style={{ position: 'fixed', zIndex: 90 }} onClick={() => setCfg(false)}><div className="modal" style={{ maxHeight: '86vh', overflowY: 'auto', maxWidth: 560 }} onClick={(e) => e.stopPropagation()}><div className="modal-title">Central de GLP <button className="link-btn" onClick={() => setCfg(false)}>✕</button></div><EscolhaCentral c={it.kit || { tanque: it.tanque || 'B190', qtd: it.qtd || 1 }} set={(pp) => { const kit = { ...(it.kit || { tanque: it.tanque || 'B190', qtd: it.qtd || 1 }), ...pp }; const d = cqDaCentral(kit); mudar({ kit, tanque: kit.tanque, qtd: kit.qtd, ...(d || {}), nome: nomeKit(kit), doModelo: false }); }} opcaoPecas={false} /><div className="modal-actions"><button className="primary" onClick={() => setCfg(false)}>✓ Pronto</button></div></div></div>}
      {it.t === 'central' && <p className="muted small" style={{ margin: 0 }}>{it.doModelo ? 'Segue o modelo escolhido na avaliação/projeto.' : 'Modelo escolhido aqui no croqui.'}</p>}
      {it.t === 'central' && <label className="check"><input type="checkbox" checked={it.zonas === true} onChange={(e) => mudar({ zonas: e.target.checked })} /> Mostrar zonas de 1,5 m e 3 m</label>}
      {conflito.length > 0 && <div className="mp-te">⚠ A {fmt(conflito[0].d, 1)} m da central: o mínimo é {fmt(conflito[0].req, 1)} m.</div>}
      <div className="row-btns">
        {(it.w || it.t === 'texto' || it.t === 'simb') && <><button onClick={() => mudar({ rot: ((it.rot || 0) - 15 + 360) % 360 })}>↺ 15°</button><button onClick={() => mudar({ rot: ((it.rot || 0) + 90) % 360 })}>⟳ 90°</button></>}
        {it.pts && it.t !== 'cota' && it.t !== 'seta' && <button onClick={() => { const p = it.pts, n = p.length; mudar({ pts: [...p.slice(0, n - 1), [r1((p[n - 2][0] + p[n - 1][0]) / 2), r1((p[n - 2][1] + p[n - 1][1]) / 2)], p[n - 1]] }); }}>＋ dobra</button>}
        {it.lab && <button onClick={() => mudar({ lab: undefined })}>↺ Nome no lugar</button>}
        <button onClick={duplicar}>⧉ Duplicar</button><button className="perigo" onClick={apagar}>🗑 Apagar</button>
      </div>
    </div>
  );
}

// ── aba "Croqui" (só o croqui, sem a avaliação por foto)
export function CroquiAba({ dados, setDados, model, flash, cenDoKit }) {
  const [folha, setFolha] = useState(false);
  const ref = useRef(null);
  const cq = dados.croqui || { itens: [] };
  const setCq = (c) => setDados({ croqui: typeof c === 'function' ? c(cq) : c });
  const cen = useMemo(() => { const c = Object.values(model?.centrais || {})[0] || dados.avaliacaoLocal?.kit; if (!c || !cenDoKit) return null; try { const k = cenDoKit(c); return { w: k.w, h: k.d, nome: k.nome, tanque: k.tanque, qtd: k.qtd, kit: k.kit }; } catch { return null; } }, [model, cenDoKit, dados.avaliacaoLocal]);
  const exp = (fn) => import('./exportar.js').then((x) => fn(x)).catch((e) => flash?.('Erro: ' + e.message));
  if (folha) return (
    <div className="folha-tab">
      <div className="folha-actions">
        <button onClick={() => setFolha(false)}>← Voltar ao desenho</button>
        <button className="primary" onClick={() => exp((x) => x.exportCroquiPDF(ref.current, dados))}>⬇ Baixar PDF</button>
        <button onClick={() => exp((x) => x.exportCroquiPDF(ref.current, dados, true))}>↗ Compartilhar</button>
        <button onClick={() => exp((x) => x.exportCroquiPNG(ref.current, dados))}>Imagem PNG</button>
      </div>
      <div className="sheet-wrap"><CroquiFolha ref={ref} croqui={cq} dados={dados} /></div>
    </div>
  );
  return <div className="croqui-tab"><CroquiEditor extraTopo={<div className="cq-cli"><small className="muted">Cliente e endereço (saem na folha)</small><input placeholder="Cliente" value={dados.cliente || ''} onChange={(e) => setDados({ cliente: e.target.value })} /><input placeholder="Endereço" value={dados.endereco || ''} onChange={(e) => setDados({ endereco: e.target.value })} /></div>}  croqui={cq} setCroqui={setCq} dados={dados} centralPadrao={cen} aoAbrirFolha={() => setFolha(true)} /></div>;
}

// miniatura para a lista de projetos
export function MiniCroqui({ itens }) {
  const [x0, y0, x1, y1] = caixaItens(itens), w = Math.max(x1 - x0, 4), h = Math.max(y1 - y0, 3);
  return <svg viewBox={`${x0 - 1} ${y0 - 1} ${w + 2} ${h + 2}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ display: 'block', background: '#f8fafc' }}><Defs /><FS.Provider value={1.4}><Itens itens={itens} /></FS.Provider></svg>;
}
