import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TIPOS_OBJ, AJUSTES, REDE_ELETRICA, somaComParede } from './afastamentos.js';
import { supa } from './supa.js';
import { LOGO_CONSIGAZ_BRANCO } from './logo.js';
import { kitSugerido, cenDoKit, glbCentral, criarCamera, alturaCamera, pisoDaCamera, centralNaCamera } from './arCentral.js';
import { EscolhaCentral } from './Editor.jsx';
import CroquiEditor, { CroquiFolha, croquiDaAvaliacao } from './Croqui.jsx';
import { salvarLocal, lerLocal, apagarLocal, usuarioId, enviarFoto, baixarFoto } from './avalSalvar.js';

// ───────── Avaliar local da central: foto → régua automática (IA) → toque onde vai a central → vistoria ─────────
const TAM = 1200; // largura de trabalho da foto
const fmt = (v, c = 2) => (Number.isFinite(v) ? v.toFixed(c).replace('.', ',') : '—');
const num = (t) => Number(String(t ?? '').replace(',', '.')) || 0;

// réguas conhecidas (altura padrão em metros)
export const REGUAS = {
  porta: { nome: 'Porta', altura: 2.1 },
  portao: { nome: 'Portão / porta de enrolar', altura: 2.1 },
  janela: { nome: 'Janela (altura da peça)', altura: 1.2 },
  muro: { nome: 'Muro', altura: 2.0 },
  bloco: { nome: 'Fiada de bloco (19 cm)', altura: 0.19 },
  extintor: { nome: 'Extintor (sinalização a 1,60 m)', altura: 1.6 },
  pessoa: { nome: 'Pessoa em pé', altura: 1.7 },
  outro: { nome: 'Outro objeto', altura: 1.0 },
};
const ORDEM_REGUA = ['porta', 'portao', 'muro', 'janela', 'extintor', 'bloco', 'pessoa', 'outro'];

function novaFoto(src, w, h) { return { src, w, h, refs: [], refSel: 0, horizonte: null, H: null, central: null, objetos: [], analise: 'pendente' }; }

// referencial da central (girada ang graus no piso do app)
const noCentral = (p, c) => { const a = ((c.ang || 0) * Math.PI) / 180, dx = p[0] - c.x, dy = p[1] - c.y; return [c.x + dx * Math.cos(a) + dy * Math.sin(a), c.y - dx * Math.sin(a) + dy * Math.cos(a)]; };
const doCentral = (q, c) => { const a = ((c.ang || 0) * Math.PI) / 180, dx = q[0] - c.x, dy = q[1] - c.y; return [c.x + dx * Math.cos(a) - dy * Math.sin(a), c.y + dx * Math.sin(a) + dy * Math.cos(a)]; };
const distC = (p, c, cen) => { const q = noCentral(p, c); return Math.hypot(Math.max(Math.abs(q[0] - c.x) - cen.w / 2, 0), Math.max(Math.abs(q[1] - c.y) - cen.d / 2, 0)); };

// geometria de uma foto já medida (régua confirmada)
function camDe(f) { return f && f.H ? criarCamera(f.w, f.h, { horizonte: f.horizonte, H: f.H, foco: f.foco }) : null; }
// lente da foto (EXIF: distância focal equivalente a 35 mm). Com ela a perspectiva fica certa (0,5× grande-angular, 1×, 2×…)
async function focoDoArquivo(file) {
  try {
    const b = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xffd8) return null;
    let o = 2;
    while (o < b.byteLength - 4) {
      const mk = b.getUint16(o), len = b.getUint16(o + 2);
      if (mk === 0xffe1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = b.getUint16(t) === 0x4949, u16 = (x) => b.getUint16(x, le), u32 = (x) => b.getUint32(x, le);
        const ler = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return null; };
        const ifd0 = t + u32(t + 4), ex = ler(ifd0, 0x8769); if (!ex) return null;
        const exifIfd = t + u32(ex + 8), e35 = ler(exifIfd, 0xa405); if (!e35) return null;
        const f35 = u16(e35 + 8);
        return f35 >= 10 && f35 <= 300 ? f35 / 36 : null;
      }
      if ((mk & 0xff00) !== 0xff00) break;
      o += 2 + len;
    }
  } catch { /* sem EXIF */ }
  return null;
}
// altura da câmera por uma medida no chão (trena ou base de muro): pontos A e B no chão + comprimento real
function alturaPeloChao(f, a, b, L, foco = f.foco) {
  const cam = criarCamera(f.w, f.h, { horizonte: f.horizonte, H: 1, foco });
  const pa = cam.chaoMundo(a), pb = cam.chaoMundo(b); if (!pa || !pb) return null;
  const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]); if (!(d > 1e-4)) return null;
  const H = L / d; return H > 0.2 && H < 30 ? H : null;
}
// com régua em pé E medida no chão, acha a lente que deixa as duas de acordo (quando a foto não traz a lente)
function focoPelasDuas(f, rv, rc) {
  let melhor = null;
  for (let k = 0.3; k <= 1.8; k += 0.01) {
    const Hv = alturaCamera(criarCamera(f.w, f.h, { horizonte: f.horizonte, foco: k }), rv.base, rv.topo, rv.altura), Hc = alturaPeloChao(f, rc.a, rc.b, rc.L, k);
    if (!Hv || !Hc) continue; const e = Math.abs(Hv - Hc) / Hc; if (!melhor || e < melhor.e) melhor = { k, e, H: Hc };
  }
  return melhor && melhor.e < 0.06 ? melhor : null;
}
function geom(f) { const cam = camDe(f); return cam ? pisoDaCamera(cam) : null; }

// todas as verificações (objetos das fotos + respostas)
function verificar(fotos, cen, check) {
  const linhas = [];
  fotos.forEach((f, fi) => {
    const g = geom(f); if (!g || !f.central) return;
    for (const o of f.objetos) {
      const T = TIPOS_OBJ[o.tipo]; if (!T) continue;
      const d = distC(g.chao(o.chao), f.central, cen), conf = g.confiavel(o.chao), faixa = Math.max(0.15, T.req * 0.07);
      linhas.push({ id: `${fi}:${o.id}`, foto: fi, oid: o.id, nome: o.rotulo || T.nome, tipo: o.tipo, d, req: T.req, ok: conf ? d >= T.req : null, conferir: conf && Math.abs(d - T.req) <= faixa, incerto: !conf, ia: o.ia });
    }
  });
  if (check.rede && check.rede !== 'nao') { const r = REDE_ELETRICA.find((x) => x[0] === check.rede); const d = num(check.redeDist); linhas.push({ id: 'rede', nome: `Rede elétrica aérea ${r[1]}`, tipo: 'rede', d, req: r[2], ok: d >= r[2], semParede: true }); }
  if (check.passeio) { const d = num(check.passeio), req = check.passeioParede ? 1.5 : 3; linhas.push({ id: 'passeio', nome: `Passeio público${check.passeioParede ? ' (com parede, A + B)' : ''}`, tipo: 'passeio', d, req, ok: d >= req }); }
  if (check.outraCentral) { const d = num(check.outraCentral); linhas.push({ id: 'outra', nome: 'Outra central de GLP', tipo: 'outra_central', d, req: 7.5, ok: d >= 7.5 }); }
  if (check.garagem === 'sim') linhas.push({ id: 'gar', nome: 'Entrada de subsolo/garagem (informada)', tipo: 'garagem', d: num(check.garagemDist), req: 3, ok: num(check.garagemDist) >= 3 });
  return linhas;
}

// pente fino: soluções em camadas
function penteFino(linhas, fotos, cen, check) {
  const falhas = linhas.filter((l) => l.ok === false);
  const sol = [];
  fotos.forEach((f, fi) => {
    const g = geom(f); if (!g || !f.central) return;
    const objs = f.objetos.filter((o) => TIPOS_OBJ[o.tipo] && g.confiavel(o.chao)).map((o) => ({ p: g.chao(o.chao), req: TIPOS_OBJ[o.tipo].req }));
    let melhor = null; const a0 = f.central.ang || 0;
    for (const ang of [a0, a0 + 90]) for (let x = f.central.x - 3; x <= f.central.x + 3 + 1e-6; x += 0.1) for (let y = f.central.y - 2.5; y <= f.central.y + 1 + 1e-6; y += 0.1) {
      const c = { x, y, ang };
      if (objs.every((o) => distC(o.p, c, cen) >= o.req)) { const desl = Math.hypot(x - f.central.x, y - f.central.y); if (!melhor || desl < melhor.desl) melhor = { ...c, desl }; }
    }
    if (falhas.some((l) => l.foto === fi) && melhor) {
      const dx = melhor.x - f.central.x, dy = melhor.y - f.central.y, dir = [Math.abs(dx) >= 0.1 ? `${fmt(Math.abs(dx))} m para a ${dx > 0 ? 'direita' : 'esquerda'}` : '', Math.abs(dy) >= 0.1 ? `${fmt(Math.abs(dy))} m para ${dy > 0 ? 'a frente' : 'o fundo'}` : ''].filter(Boolean).join(' e ');
      sol.push({ tipo: 'mover', foto: fi, alvo: melhor, texto: `Foto ${fi + 1}: deslocar a central ${dir || fmt(melhor.desl) + ' m'}${melhor.ang !== a0 ? ' e girar 90°' : ''} atende todos os itens desta foto.`, resolve: falhas.filter((l) => l.foto === fi).map((l) => l.id) });
    }
  });
  for (const l of falhas) {
    const T = TIPOS_OBJ[l.tipo] || {};
    const ops = [];
    if (l.semParede) ops.push({ k: 'outro_local', t: 'Rede elétrica: a parede não reduz esta distância (Nota A). Só com abrigo de paredes e cobertura TRRF sob rede ≤ 0,6 kV (NBR 13523 5.10.4).' });
    else for (const a of T.ajustes || []) {
      if (a === 'parede') { const s = somaComParede(l.d); if (s >= l.req) ops.push({ k: a, t: `${AJUSTES.parede}: A + B ≈ ${fmt(s)} m ≥ ${fmt(l.req, 1)} m.` }); }
      else ops.push({ k: a, t: AJUSTES[a] });
    }
    sol.push({ tipo: 'item', id: l.id, nome: l.nome, ops });
  }
  const movel = sol.filter((s) => s.tipo === 'mover').flatMap((s) => s.resolve);
  const semSaida = falhas.filter((l) => !movel.includes(l.id) && !(sol.find((s) => s.id === l.id)?.ops.some((o) => o.k !== 'outro_local' && o.k !== 'engenheiro')));
  let status = 'ok';
  if (falhas.length) status = semSaida.length ? 'nao' : 'ajuste';
  if (check.mangueiraInterna === 'sim') status = status === 'ok' ? 'ajuste' : status;
  if (status === 'ok' && linhas.some((l) => l.ok == null || l.conferir)) status = 'medir';
  return { status, sol, semSaida };
}

const ST = {
  ok: { t: '✅ Possível', c: '#15803d', bg: '#f0fdf4', b: '#86efac' },
  ajuste: { t: '⚠ Possível com ajuste', c: '#b45309', bg: '#fffbeb', b: '#f59e0b' },
  nao: { t: '⛔ Não possível — buscar outro local', c: '#b91c1c', bg: '#fef2f2', b: '#dc2626' },
  medir: { t: '📏 Possível — conferir medidas com trena', c: '#334155', bg: '#f8fafc', b: '#94a3b8' },
};
// ── cotas na foto (medidas em metros, no chão do app: x direita, y para a câmera)
const COR_COTA = { v: '#1d4ed8', l: '#ea580c' };
function cotasAuto(f, cen, linhas, fi) {
  const c = f.central; if (!c) return [];
  const hw = cen.w / 2, hd = cen.d / 2, D = (p) => doCentral(p, c), o = 0.3;
  const lst = [
    { key: 'larg', t: 'p', a: D([c.x - hw, c.y + hd + o]), b: D([c.x + hw, c.y + hd + o]), cor: 'v', nome: 'Largura da central' },
    { key: 'prof', t: 'p', a: D([c.x + hw + o, c.y + hd]), b: D([c.x + hw + o, c.y - hd]), cor: 'v', nome: 'Fundo da central' },
    { key: 'alt', t: 'h', a: D([c.x + hw, c.y + hd]), z: cen.h, cor: 'v', nome: 'Altura da central' },
  ];
  const g = geom(f);
  if (g) for (const l of linhas) {
    if (l.foto !== fi || !l.oid) continue;
    const ob = f.objetos.find((x) => x.id === l.oid); if (!ob || l.ok == null) continue;
    const w = g.chao(ob.chao); if (!Number.isFinite(w[0])) continue;
    lst.push({ key: 'ob:' + l.oid, t: 'p', a: D(pontoAbrigo(noCentral(w, c), c, hw, hd)), b: w, cor: 'l', nome: 'Até ' + l.nome.split(' (')[0] });
  }
  return lst;
}
function cotasDe(f, cen, linhas, fi) {
  const ocult = new Set(f.cotasOcultas || []), mao = f.cotas || [], chaves = new Set(mao.map((x) => x.key));
  return [...cotasAuto(f, cen, linhas, fi).filter((x) => !ocult.has(x.key) && !chaves.has(x.key)), ...mao.filter((x) => !ocult.has(x.key))];
}
const valorCota = (q) => (q.t === 'h' ? q.z : Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]));
function zDoTopo(gm, w, topo) {
  const alvo = gm.cam.desrolar(topo)[1]; let lo = 0, hi = 20;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, y = gm.cam.desrolar(gm.img3([w[0], w[1], m]))[1]; if (y > alvo) lo = m; else hi = m; }
  return Math.round(((lo + hi) / 2) * 100) / 100;
}
const pxCota = (gm, q) => { const A = gm.img(q.a), B = q.t === 'h' ? gm.img3([q.a[0], q.a[1], q.z]) : gm.img(q.b); return [A, B]; };

const statusL = (l) => (l.ok == null ? ['MEDIR', '#64748b'] : l.conferir ? ['CONFERIR', '#d97706'] : l.ok ? ['ATENDE', '#16a34a'] : ['NÃO ATENDE', '#dc2626']);

// ───────── croquis (planta e isométrico) em SVG ─────────
const COR_OK = '#16a34a', COR_NO = '#dc2626', COR_MED = '#64748b';
const corL = (l) => (!l || l.ok == null ? COR_MED : l.conferir ? '#d97706' : l.ok ? COR_OK : COR_NO);
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// ponto do abrigo mais próximo de p
const pontoAbrigo = (p, c, hw, hd) => [Math.min(Math.max(p[0], c.x - hw), c.x + hw), Math.min(Math.max(p[1], c.y - hd), c.y + hd)];
const retArred = (c, hw, hd, r, n = 8) => { const pts = []; const cs = [[c.x + hw, c.y + hd, 0], [c.x - hw, c.y + hd, 90], [c.x - hw, c.y - hd, 180], [c.x + hw, c.y - hd, 270]]; for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return pts; };

// tanques da central no piso: [{x, y, D, Lh (horizontal) | null}]
function tanquesPiso(cen, c) {
  const L = cen.L; if (!L) return [{ x: c.x, y: c.y, D: 0.765 }];
  const tt = L.tt || L.t, pos = L.abrigo ? L.cil : L.tanques, rot = (c.rot || 0) % 2;
  return pos.map(([x, y]) => { const lx = x - cen.w / 2, ly = y - cen.d / 2; const [dx, dy] = rot ? [-ly, lx] : [lx, ly]; return { x: c.x + dx, y: c.y + dy, D: tt.D, Lh: L.horiz ? tt.L : null, rot }; });
}
// equipamentos da casa (vaporizador, filtro, bloqueador) — mesma ordem do 3D
function equipLista(cen) { const k = cen.kit || {}, it = []; for (let i = 0; i < (k.vap || 0); i++) it.push(['vap', `vaporizador ${k.vapCap || ''} kg/h`]); if (k.filtro) it.push(['filtro', 'filtro P90']); if (k.bloqueador) it.push(['bloq', 'bloqueador']); return it; }
function equipPlanta(cen, c, X, Y, k, hw, yc) {
  const it = equipLista(cen); if (!it.length) return '';
  const passo = Math.min(0.85, (2 * hw - 0.6) / it.length), x0 = c.x - hw + 0.45, ye = yc + 0.55; let o = '';
  it.forEach(([t, nome], i) => { const x = x0 + passo * i + passo / 2; o += t === 'vap' ? `<rect x="${X(x - 0.25)}" y="${Y(ye - 0.25)}" width="${0.5 * k}" height="${0.5 * k}" fill="#e5e7eb" stroke="#334155" stroke-width="1.5"/><circle cx="${X(x)}" cy="${Y(ye)}" r="${0.2 * k}" fill="#fff" stroke="#334155"/>` : t === 'filtro' ? `<circle cx="${X(x)}" cy="${Y(ye)}" r="${0.16 * k}" fill="#475569" stroke="#1e293b"/>` : `<rect x="${X(x - 0.16)}" y="${Y(ye - 0.08)}" width="${0.32 * k}" height="${0.16 * k}" fill="#dc2626"/>`; o += `<text x="${X(x)}" y="${Y(ye + 0.42)}" font-size="10" text-anchor="middle" fill="#334155">${t === 'vap' ? 'vap.' : t === 'filtro' ? 'filtro' : 'bloq.'}</text>`; });
  return o;
}
function equipIso(cen, x0, x1, yc, P, XY) {
  const it = equipLista(cen); if (!it.length || yc == null) return '';
  const passo = Math.min(0.85, (x1 - x0 - 0.6) / it.length), ye = yc + 0.55; let o = '';
  it.forEach(([t], i) => { const x = x0 + 0.45 + passo * i + passo / 2, h = t === 'vap' ? 1.7 : t === 'filtro' ? 1.0 : 1.3, r = t === 'vap' ? 0.25 : 0.16; const [ax, ay] = XY([x - r, ye, 0]), [bx] = XY([x + r, ye, 0]), [, ty] = XY([x, ye, h]); const cor = t === 'vap' ? '#e5e7eb' : t === 'filtro' ? '#475569' : '#dc2626'; o += `<rect x="${Math.min(ax, bx)}" y="${ty}" width="${Math.abs(bx - ax)}" height="${ay - ty}" fill="${cor}" stroke="#334155" stroke-width="1"/>`; });
  const [p1x, p1y] = XY([x0 + 0.45, ye, 1.85]), [p2x, p2y] = XY([x0 + 0.45 + passo * it.length, ye, 1.85]); o += `<line x1="${p1x}" y1="${p1y}" x2="${p2x}" y2="${p2y}" stroke="#eab308" stroke-width="3"/>`;
  return o;
}
function objetosFoto(f, linhas, fi) {
  const g = geom(f);
  return f.objetos.map((o) => { const li = linhas.findIndex((x) => x.id === `${fi}:${o.id}`); return { o, l: linhas[li], n: li + 1, p: noCentral(g.chao(o.chao), f.central) }; }).filter((x) => x.l);
}

function croquiPlanta(f, cen, linhas, fi = 0) {
  const g = geom(f); if (!g || !f.central) return '';
  const c = { x: f.central.x, y: f.central.y, rot: 0 }, hw = cen.w / 2, hd = cen.d / 2;
  const VW = 800, VH = 600, M = 30, top = 44, bot = 70;
  const meiaX = Math.max(7.5, Math.max(hw, hd) + 4.5), k = (VW - 2 * M) / (2 * meiaX), meiaY = (VH - top - bot) / k / 2;
  const X = (x) => M + (x - (c.x - meiaX)) * k, Y = (y) => top + (y - (c.y - meiaY)) * k;
  const dentro = (p) => Math.abs(p[0] - c.x) < meiaX - 0.3 && Math.abs(p[1] - c.y) < meiaY - 0.3;
  const P = (p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/>`;
  s += `<defs><clipPath id="cp"><rect x="${M}" y="${top}" width="${VW - 2 * M}" height="${VH - top - bot}"/></clipPath><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#475569"/></marker></defs>`;
  s += `<g clip-path="url(#cp)">`;
  // grade de 1 m
  for (let x = Math.ceil(c.x - meiaX); x <= c.x + meiaX; x++) s += `<line x1="${X(x)}" y1="${top}" x2="${X(x)}" y2="${VH - bot}" stroke="${Math.round(x - c.x) % 5 === 0 ? '#e2e8f0' : '#f1f5f9'}" stroke-width="1"/>`;
  for (let y = Math.ceil(c.y - meiaY); y <= c.y + meiaY; y++) s += `<line x1="${M}" y1="${Y(y)}" x2="${VW - M}" y2="${Y(y)}" stroke="#f1f5f9" stroke-width="1"/>`;
  // área medida na foto
  // (sem área medida: a escala vem da régua da foto)
  // zonas
  const zonas = [[6, '#94a3b8', 'none', '6,0 m (inflamáveis / chama)'], [3, COR_NO, '#fee2e2', '3,0 m'], [1.5, '#f59e0b', '#fef3c7', '1,5 m']];
  for (const [r, cor, fill] of zonas) s += `<polygon points="${retArred(c, hw, hd, r).map(P).join(' ')}" fill="${fill}" fill-opacity=".55" stroke="${cor}" stroke-width="1.6" stroke-dasharray="7 5"/>`;
  for (const [r, cor, , t] of zonas) s += `<text x="${X(c.x + hw + r * 0.7071) + 4}" y="${Y(c.y - hd - r * 0.7071) - 3}" font-size="13" font-weight="700" fill="${cor === '#94a3b8' ? '#64748b' : cor}">${t}</text>`;
  // abrigo (paredes 15 cm) e tanque
  s += `<rect x="${X(c.x - hw)}" y="${Y(c.y - hd)}" width="${2 * hw * k}" height="${2 * hd * k}" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>`;
  if (cen.abrigo !== false) s += `<rect x="${X(c.x - hw + 0.15)}" y="${Y(c.y - hd + 0.15)}" width="${(2 * hw - 0.3) * k}" height="${(2 * hd - 0.3) * k}" fill="#f8fafc" stroke="#475569"/>`;
  else { s += `<rect x="${X(c.x - hw)}" y="${Y(c.y - hd)}" width="${2 * hw * k}" height="${2 * hd * k}" fill="#f8fafc" stroke="#1e293b" stroke-width="2" stroke-dasharray="8 4"/>`;
    if (cen.L?.casa && !(c.rot % 2)) { const yc = c.y - hd + cen.L.FD; s += `<rect x="${X(c.x - hw)}" y="${Y(yc)}" width="${2 * hw * k}" height="${cen.L.casa * k}" fill="#e7e2d9" stroke="#1e293b" stroke-width="2"/><text x="${X(c.x)}" y="${Y(yc + cen.L.casa / 2) + 4}" font-size="12" text-anchor="middle" fill="#44403c">casa de equipamentos</text>`; s += equipPlanta(cen, c, X, Y, k, hw, yc); } }
  for (const t of tanquesPiso(cen, c)) s += t.Lh ? `<rect x="${X(t.x - (t.rot ? t.D : t.Lh) / 2)}" y="${Y(t.y - (t.rot ? t.Lh : t.D) / 2)}" width="${(t.rot ? t.D : t.Lh) * k}" height="${(t.rot ? t.Lh : t.D) * k}" rx="${(t.D / 2) * k}" fill="#fff" stroke="#334155" stroke-width="2"/>` : `<circle cx="${X(t.x)}" cy="${Y(t.y)}" r="${(t.D / 2) * k}" fill="#fff" stroke="#334155" stroke-width="2"/>`;
  s += `<text x="${X(c.x)}" y="${Y(c.y) + 4}" font-size="12" font-weight="700" text-anchor="middle" fill="#0f2747">${esc(cen.tanque || '')}</text>`;
  // cotas do abrigo
  s += `<text x="${X(c.x)}" y="${Y(c.y + hd) + 14}" font-size="13" text-anchor="middle" fill="#1e293b">${fmt(2 * hw)} m</text>`;
  s += `<text x="${X(c.x - hw) - 6}" y="${Y(c.y) + 4}" font-size="13" text-anchor="end" fill="#1e293b">${fmt(2 * hd)} m</text>`;
  // objetos e cotas
  const ob = objetosFoto(f, linhas, fi), fora = [];
  for (const { l, n, p } of ob) {
    const cor = corL(l);
    if (!dentro(p) || l.incerto) { fora.push({ l, n, p }); continue; }
    const a = pontoAbrigo(p, c, hw, hd), mx = (a[0] + p[0]) / 2, my = (a[1] + p[1]) / 2, tx = `${fmt(l.d)} m`;
    s += `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(p[0])}" y2="${Y(p[1])}" stroke="${cor}" stroke-width="2" stroke-dasharray="${l.ok ? '0' : '5 3'}"/>`;
    s += `<rect x="${X(mx) - 29}" y="${Y(my) - 10}" width="58" height="19" rx="4" fill="#fff" stroke="${cor}"/><text x="${X(mx)}" y="${Y(my) + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="${cor}">${tx}</text>`;
    s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="13" fill="${cor}" stroke="#fff" stroke-width="2"/><text x="${X(p[0])}" y="${Y(p[1]) + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="#fff">${n}</text>`;
  }
  // fora do recorte: seta na borda
  for (const { l, n, p } of fora) {
    const dx = p[0] - c.x, dy = p[1] - c.y, t = Math.min((meiaX - 0.6) / Math.abs(dx || 1e-6), (meiaY - 0.6) / Math.abs(dy || 1e-6)), e = [c.x + dx * Math.min(t, 1), c.y + dy * Math.min(t, 1)];
    const cor = corL(l), a = pontoAbrigo(e, c, hw, hd);
    s += `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(e[0])}" y2="${Y(e[1])}" stroke="${cor}" stroke-width="1.5" stroke-dasharray="3 4" marker-end="url(#ar)"/>`;
    s += `<circle cx="${X(e[0])}" cy="${Y(e[1])}" r="13" fill="#fff" stroke="${cor}" stroke-width="2"/><text x="${X(e[0])}" y="${Y(e[1]) + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="${cor}">${n}</text>`;
    s += `<text x="${X(e[0])}" y="${Y(e[1]) + 26}" font-size="12" text-anchor="middle" fill="${cor}">${l.incerto ? 'medir' : '≈ ' + fmt(l.d) + ' m'}</text>`;
  }
  s += `</g><rect x="${M}" y="${top}" width="${VW - 2 * M}" height="${VH - top - bot}" fill="none" stroke="#94a3b8"/>`;
  // cabeçalho, orientação, escala e legenda
  s += `<text x="${M}" y="26" font-size="16" font-weight="700" fill="#0f2747">Planta — vista de cima</text><text x="${VW - M}" y="26" font-size="13" text-anchor="end" fill="#64748b">planta alinhada com a central · ↓ frente da central</text>`;
  const sb = VH - bot + 22; s += `<g font-size="12" fill="#334155">`; for (let i = 0; i < 5; i++) s += `<rect x="${M + i * k}" y="${sb}" width="${k}" height="7" fill="${i % 2 ? '#fff' : '#334155'}" stroke="#334155"/>`; for (let i = 0; i <= 5; i++) s += `<text x="${M + i * k}" y="${sb + 20}" text-anchor="middle">${i}</text>`; s += `<text x="${M + 5 * k + 8}" y="${sb + 7}">m</text></g>`;
  const lg = [[COR_OK, 'atende'], [COR_NO, 'não atende'], [COR_MED, 'medir com trena']];
  lg.forEach(([cor, t], i) => { const x = 360 + i * 140; s += `<circle cx="${x}" cy="${sb + 4}" r="7" fill="${cor}"/><text x="${x + 12}" y="${sb + 8}" font-size="12" fill="#334155">${t}</text>`; });
  s += `<text x="${M}" y="${VH - 6}" font-size="12" fill="#64748b">Número = item da tabela de afastamentos · cotas do abrigo ao item, em metros, estimadas pela foto calibrada</text></svg>`;
  return s;
}

function croquiIso(f, cen, linhas, fi = 0) {
  const g = geom(f); if (!g || !f.central) return '';
  const c = { x: f.central.x, y: f.central.y, rot: 0 }, hw = cen.w / 2, hd = cen.d / 2, h = cen.h;
  const R = Math.max(5, Math.max(hw, hd) + 3.5), CO = Math.cos(Math.PI / 6), SE = 0.5;
  const iso = ([x, y, z]) => [(x - c.x - (y - c.y)) * CO, (x - c.x + (y - c.y)) * SE - z];
  const VW = 800, VH = 600, k = (48 * 5) / R, ox = VW / 2, oy = 335 + Math.max(0, cen.h - 2.4) * k * 0.55;
  const P = (p) => { const q = iso(p); return `${(ox + q[0] * k).toFixed(1)},${(oy + q[1] * k).toFixed(1)}`; };
  const XY = (p) => P(p).split(',').map(Number);
  const pol = (pts, fill, stroke, w = 1.5, extra = '') => `<polygon points="${pts.map(P).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/>`;
  // piso (recorte 10 × 10 m) com grade
  s += pol([[c.x - R, c.y - R, 0], [c.x + R, c.y - R, 0], [c.x + R, c.y + R, 0], [c.x - R, c.y + R, 0]], '#f8fafc', '#cbd5e1');
  for (let i = -R; i <= R; i++) { s += `<polyline points="${P([c.x + i, c.y - R, 0])} ${P([c.x + i, c.y + R, 0])}" stroke="#eef2f6" fill="none"/><polyline points="${P([c.x - R, c.y + i, 0])} ${P([c.x + R, c.y + i, 0])}" stroke="#eef2f6" fill="none"/>`; }
  const clip = (pts) => pts.map(([x, y]) => [Math.min(Math.max(x, c.x - R), c.x + R), Math.min(Math.max(y, c.y - R), c.y + R), 0]);
  s += pol(clip(retArred(c, hw, hd, 3)), '#fee2e2', COR_NO, 1.5, 'fill-opacity=".6" stroke-dasharray="7 5"');
  s += pol(clip(retArred(c, hw, hd, 1.5)), '#fef3c7', '#f59e0b', 1.5, 'fill-opacity=".7" stroke-dasharray="7 5"');
  // objetos atrás do abrigo primeiro
  const ob = objetosFoto(f, linhas, fi).filter((x) => !x.l.incerto && Math.abs(x.p[0] - c.x) <= R && Math.abs(x.p[1] - c.y) <= R);
  const desenhaObj = ({ l, n, p }) => {
    const cor = corL(l), a = pontoAbrigo(p, c, hw, hd), [bx, by] = XY([p[0], p[1], 0]), [tx, ty] = XY([p[0], p[1], 1.2]), [mx, my] = XY([(a[0] + p[0]) / 2, (a[1] + p[1]) / 2, 0]);
    let o = `<polyline points="${P([a[0], a[1], 0])} ${P([p[0], p[1], 0])}" stroke="${cor}" stroke-width="2" fill="none" stroke-dasharray="${l.ok ? '0' : '5 3'}"/>`;
    o += `<rect x="${mx - 28}" y="${my - 10}" width="56" height="19" rx="4" fill="#fff" stroke="${cor}"/><text x="${mx}" y="${my + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="${cor}">${fmt(l.d)} m</text>`;
    o += `<line x1="${bx}" y1="${by}" x2="${tx}" y2="${ty}" stroke="${cor}" stroke-width="2"/><circle cx="${bx}" cy="${by}" r="3" fill="${cor}"/><circle cx="${tx}" cy="${ty}" r="13" fill="${cor}" stroke="#fff" stroke-width="2"/><text x="${tx}" y="${ty + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="#fff">${n}</text>`;
    return o;
  };
  const atras = ob.filter((x) => x.p[0] + x.p[1] < c.x + c.y), frente = ob.filter((x) => !atras.includes(x));
  s += atras.map(desenhaObj).join('');
  // abrigo: piso, paredes do fundo, tanque, frente em tela, lateral, cobertura
  const x0 = c.x - hw, x1 = c.x + hw, y0 = c.y - hd, y1 = c.y + hd, est = cen.abrigo === false, hp = est ? (cen.L.h || 1.8) : h;
  const yCasa = est && cen.L.casa && !(c.rot % 2) ? y0 + cen.L.FD : null;
  s += pol([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], '#cbd5e1', '#475569');
  if (!est) { s += pol([[x0, y0, 0], [x1, y0, 0], [x1, y0, h], [x0, y0, h]], '#e7e2d9', '#78716c'); s += pol([[x0, y0, 0], [x0, y1, 0], [x0, y1, h], [x0, y0, h]], '#ddd6cb', '#78716c'); }
  else { s += pol([[x0, y0, 0], [x1, y0, 0], [x1, y0, hp], [x0, y0, hp]], '#e2e8f0', '#64748b', 1.5, 'fill-opacity=".35"'); s += pol([[x0, y0, 0], [x0, y1, 0], [x0, y1, hp], [x0, y0, hp]], '#e2e8f0', '#64748b', 1.5, 'fill-opacity=".35"'); }
  // tanque (cilindro)
  const N = 40, anel = (r, z, cx = c.x, cy = c.y) => Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; });
  const cilS = (r, z0, z1, fill, cx = c.x, cy = c.y) => { const b = anel(r, z0, cx, cy).map(XY), t = anel(r, z1, cx, cy).map(XY); let iL = 0, iR = 0; b.forEach((p, i) => { if (p[0] < b[iL][0]) iL = i; if (p[0] > b[iR][0]) iR = i; }); const fr = []; for (let i = iR; ; i = (i + 1) % N) { fr.push(i); if (i === iL) break; } const tr = []; for (let i = iL; ; i = (i + 1) % N) { tr.push(i); if (i === iR) break; } const yb = (ix) => ix.reduce((a, i) => a + b[i][1], 0) / ix.length; const arco = yb(fr) > yb(tr) ? fr : tr.reverse(); const d = [...arco.map((i) => b[i]), ...arco.slice().reverse().map((i) => t[i])]; return `<polygon points="${d.map((p) => p.join(',')).join(' ')}" fill="${fill}" stroke="#475569" stroke-width="1.2"/><polygon points="${t.map((p) => p.join(',')).join(' ')}" fill="#eef1f4" stroke="#475569" stroke-width="1.2"/>`; };
  s += `<defs><linearGradient id="tq" x1="0" x2="1"><stop offset="0" stop-color="#8b95a3"/><stop offset=".42" stop-color="#fff"/><stop offset="1" stop-color="#6f7a88"/></linearGradient></defs>`;
  for (const t of tanquesPiso(cen, c).sort((a, b) => a.x + a.y - b.x - b.y)) { const H = cen.L?.abrigo ? (cen.L.t.L || 1.4) : t.Lh ? t.D + 0.35 : ((cen.L?.tt || cen.L?.t)?.L || 1.4) + 0.3; s += cilS(t.D / 2, 0, Math.min(H, h - 0.15), 'url(#tq)', t.x, t.y); }
    // frente (tela) e lateral direita (tela)
  const tela = (pts, id) => { let o = `<clipPath id="${id}"><polygon points="${pts.map(P).join(' ')}"/></clipPath>` + pol(pts, '#ffffff', '#334155', 2, 'fill-opacity=".08"'); o += `<g clip-path="url(#${id})" stroke="#64748b" stroke-opacity=".35">`; for (let i = -40; i < 40; i++) o += `<line x1="${ox + i * 9}" y1="0" x2="${ox + i * 9 + 600}" y2="600"/><line x1="${ox + i * 9}" y1="0" x2="${ox + i * 9 - 600}" y2="600"/>`; return o + '</g>'; };
  if (!est) { s += tela([[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]], 'tf') + tela([[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], 'tl'); s += pol([[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]], '#a8a29e', '#57534e', 1.5, 'fill-opacity=".55"'); }
  else {
    const yt = yCasa ?? y1; s += tela([[x1, y0, 0], [x1, yt, 0], [x1, yt, hp], [x1, y0, hp]], 'tl'); if (yCasa == null) s += tela([[x0, y1, 0], [x1, y1, 0], [x1, y1, hp], [x0, y1, hp]], 'tf');
    if (yCasa != null) { const hc = cen.L.hCasa || 2.5; s += pol([[x0, yCasa, hc], [x1, yCasa, hc], [x1, y1, hc], [x0, y1, hc]], '#a8a29e', '#57534e', 1.5, 'fill-opacity=".35"'); s += equipIso(cen, x0, x1, yCasa, P, XY); s += tela([[x0, y1, 0], [x1, y1, 0], [x1, y1, hc], [x0, y1, hc]], 'tc'); s += pol([[x1, yCasa, 0], [x1, y1, 0], [x1, y1, hc], [x1, yCasa, hc]], '#d6cfc3', '#78716c'); const [tx, ty] = XY([(x0 + x1) / 2, y1, 1.3]); s += `<text x="${tx}" y="${ty}" font-size="12" text-anchor="middle" fill="#44403c">casa de equipamentos</text>`; }
  }
  s += frente.map(desenhaObj).join('');
  // cotas do abrigo
  const [a1x, a1y] = XY([x0, y1 + 0.35, 0]), [a2x, a2y] = XY([x1, y1 + 0.35, 0]); s += `<line x1="${a1x}" y1="${a1y}" x2="${a2x}" y2="${a2y}" stroke="#1e293b"/><text x="${(a1x + a2x) / 2}" y="${(a1y + a2y) / 2 + 16}" font-size="13" text-anchor="middle" fill="#1e293b">${fmt(2 * hw)} m</text>`;
  const [b1x, b1y] = XY([x1 + 0.35, y0, 0]), [b2x, b2y] = XY([x1 + 0.35, y1, 0]); s += `<line x1="${b1x}" y1="${b1y}" x2="${b2x}" y2="${b2y}" stroke="#1e293b"/><text x="${(b1x + b2x) / 2 + 8}" y="${(b1y + b2y) / 2 + 14}" font-size="13" fill="#1e293b">${fmt(2 * hd)} m</text>`;
  const [h1x, h1y] = XY([x1, y1, 0]), [h2x, h2y] = XY([x1, y1, h]); s += `<line x1="${h1x + 40}" y1="${h1y}" x2="${h2x + 40}" y2="${h2y}" stroke="#1e293b"/><text x="${h2x + 46}" y="${(h1y + h2y) / 2}" font-size="13" fill="#1e293b">${fmt(h)} m</text>`;
  s += `<text x="20" y="28" font-size="16" font-weight="700" fill="#0f2747">Isométrico — ${esc(cen.nome)}${cen.abrigo === false ? '' : ' em abrigo'}</text><text x="20" y="46" font-size="13" fill="#64748b">recorte de ${fmt(2 * R, 0)} × ${fmt(2 * R, 0)} m ao redor da central · zonas de 1,5 m e 3,0 m no piso</text>`;
  s += `<text x="20" y="${VH - 8}" font-size="12" fill="#64748b">${cen.abrigo === false ? 'Tanque com tela de proteção' : 'Abrigo de alvenaria com frente em tela'} · itens fora do recorte aparecem na planta</text></svg>`;
  return s;
}
const svgParaPng = (svg, w = 1120, jpg = false) => new Promise((ok) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round((im.height / im.width) * w) || 800; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); ok(jpg ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png')); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });


// ───────── prévia 3D da central (girar com o dedo) ─────────
function Visor3D({ cen }) {
  const ref = useRef(null);
  const [url, setUrl] = useState(null), [pronto, setPronto] = useState(false);
  useEffect(() => { import('@google/model-viewer').then(() => setPronto(true)); }, []);
  useEffect(() => { let u = null, vivo = true; setUrl(null); glbCentral(cen).then((x) => { u = x; if (vivo) setUrl(x); }); return () => { vivo = false; if (u) setTimeout(() => URL.revokeObjectURL(u), 4000); }; }, [cen.id]); // eslint-disable-line
  return (
    <div className="ar-visor">
      {pronto && url ? React.createElement('model-viewer', { ref, src: url, alt: `Central ${cen.nome} Consigaz`, 'camera-controls': '', 'touch-action': 'pan-y', 'shadow-intensity': '1', exposure: '1.05', 'interaction-prompt': 'none', 'camera-orbit': `-28deg 66deg ${Math.max(8.5, cen.h * 2.4, Math.max(cen.w, cen.d) * 2.1).toFixed(1)}m`, 'camera-target': `0m ${(cen.h * 0.42).toFixed(2)}m ${(-cen.d / 2).toFixed(2)}m`, 'max-camera-orbit': 'auto 85deg 40m', style: { width: '100%', height: '100%', background: 'linear-gradient(#e2e8f0,#f8fafc)' } })
        : <div className="ar-carregando">Montando a central {cen.nome} em 3D…</div>}
      <div className="visor-tag">{cen.nome} · {fmt(cen.w)} × {fmt(cen.d)} m · tamanho real do projeto padrão</div>
    </div>
  );
}

const Recolhivel = ({ titulo, children, aberto = false }) => {
  const [ab, setAb] = useState(aberto);
  return <div className={'recolhe' + (ab ? ' ab' : '')}><button className="recolhe-cab" onClick={() => setAb(!ab)}><span>{titulo}</span><b>{ab ? 'ver menos ▲' : 'ver mais ▼'}</b></button><div className="recolhe-corpo">{children}</div></div>;
};

// ───────── componente ─────────
export default function AvaliarCentral({ dados, setDados, onClose, consumoKgh = 0, onIniciarIso }) {
  const [kit, setKit] = useState(() => kitSugerido(consumoKgh));
  const cen = useMemo(() => cenDoKit(kit), [JSON.stringify(kit)]); // eslint-disable-line
  const [fotos, setFotos] = useState([]);
  const [ativa, setAtiva] = useState(0);
  const [etapa, setEtapa] = useState('central'); // central | foto | medida | encaixe | vistoria | croqui
  const folhaCq = useRef(null);
  const [check, setCheck] = useState({ rede: 'nao', passeioParede: false, garagem: 'nao', mangueiraInterna: 'nao' });
  const [novoObj, setNovoObj] = useState(null);
  const [selObj, setSelObj] = useState(null);
  const [marcar, setMarcar] = useState(null); // régua à mão: { base?, topo? }
  const [outraAlt, setOutraAlt] = useState('');
  const [ia, setIa] = useState({});
  const [parecer, setParecer] = useState(null);
  const [aprov, setAprov] = useState(null);
  const [vista, setVista] = useState('planta');
  const [, setTick] = useState(0);
  const [z, setZ] = useState({ s: 1, tx: 0, ty: 0 });
  const [moverFoto, setMoverFoto] = useState(false);
  const [parede, setParede] = useState(null); // encostar na parede: { a?, b? } = dois pontos da base da parede
  const vp = useRef(null), ptrs = useRef(new Map()), lupa = useRef(null);
  const cv = useRef(null), imgs = useRef({}), urls = useRef({}), arr = useRef(null);
  // ── salvamento: rascunho automático no aparelho + fotos na nuvem + resumo dentro do projeto
  const [chave] = useState(() => dados.avalId || 'A' + Date.now());
  const [iniciado, setIniciado] = useState(false);
  const [salvoEm, setSalvoEm] = useState(null);
  const [restaurado, setRestaurado] = useState(null);
  const [nuvem, setNuvem] = useState(null); // null | 'ok' | 'local'
  const carregarImg = (key, url) => new Promise((ok) => { const im = new Image(); im.onload = () => { imgs.current[key] = im; urls.current[key] = url; ok(true); }; im.onerror = () => ok(false); im.src = url; });
  const restaurar = async (r, pegarUrl) => {
    const fs = [];
    for (const f of r.fotos || []) { const url = await pegarUrl(f); if (url && (await carregarImg(f.src, url))) fs.push({ ...f, img: undefined, analise: f.analise === 'carregando' ? 'erro' : f.analise, erroIA: f.analise === 'carregando' ? 'análise interrompida' : f.erroIA }); }
    if (r.kit) setKit(r.kit);
    setFotos(fs); setAtiva(Math.min(r.ativa || 0, Math.max(0, fs.length - 1))); if (r.check) setCheck(r.check); if (r.parecer) setParecer(r.parecer); if (r.aprov) setAprov(r.aprov);
    if (fs.length) setEtapa(r.etapa && r.etapa !== 'central' ? r.etapa : 'medida');
    setRestaurado(r.salvoEm || true);
  };
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!dados.avalId) setDados({ avalId: chave });
      const loc = await lerLocal(chave);
      if (vivo && loc && (loc.fotos?.length || loc.kit)) await restaurar(loc, async (f) => f.img || (f.path ? baixarFoto(f.path).catch(() => null) : null));
      else if (vivo && dados.avaliacaoLocal?.fotos?.length) await restaurar(dados.avaliacaoLocal, async (f) => (f.path ? baixarFoto(f.path).catch(() => null) : null));
      if (vivo) setIniciado(true);
    })();
    return () => { vivo = false; };
  }, []); // eslint-disable-line
  useEffect(() => {
    if (!iniciado) return;
    const t = setTimeout(async () => {
      const agora = new Date().toISOString();
      const base = { v: 1, kit, ativa, etapa, check, parecer, aprov, salvoEm: agora };
      await salvarLocal(chave, { ...base, fotos: fotos.map((f) => ({ ...f, img: urls.current[f.src] })) });
      setSalvoEm(agora);
      // nuvem: fotos (uma vez) + resumo leve dentro do projeto
      const uid = await usuarioId();
      if (!uid) { setNuvem('local'); setDados({ avaliacaoLocal: { ...base, fotos: fotos.map(({ img, ...f }) => f) } }); return; }
      let mudou = false; const comCaminho = [];
      for (const f of fotos) {
        if (f.path || !urls.current[f.src]) { comCaminho.push(f); continue; }
        try { const path = await enviarFoto(uid, chave, f.src, urls.current[f.src]); comCaminho.push({ ...f, path }); mudou = true; } catch { comCaminho.push(f); }
      }
      if (mudou) setFotos((fs) => fs.map((f) => { const c = comCaminho.find((x) => x.src === f.src); return c?.path && !f.path ? { ...f, path: c.path } : f; }));
      setNuvem(comCaminho.every((f) => f.path) ? 'ok' : 'local');
      setDados({ avaliacaoLocal: { ...base, fotos: comCaminho.map(({ img, ...f }) => f) } });
    }, 900);
    return () => clearTimeout(t);
  }, [iniciado, JSON.stringify(kit), fotos, ativa, etapa, check, parecer, aprov]); // eslint-disable-line
  const [menu, setMenu] = useState(false);
  const [modoCota, setModoCota] = useState(false);
  const [cotaSel, setCotaSel] = useState(null);
  const [novaCota, setNovaCota] = useState(null); // { t: 'p'|'h', a? }
  const apagarFoto = (i) => {
    if (!window.confirm(`Apagar a foto ${i + 1} desta avaliação?`)) return;
    setFotos((fs) => fs.filter((_, k) => k !== i)); setAtiva((a) => Math.max(0, a > i ? a - 1 : a === i ? a - 1 : a)); setSelObj(null); setNovoObj(null); setMarcar(null);
    if (fotos.length <= 1) setEtapa('foto');
  };
  const refazerMedida = () => { setF((f) => ({ ...f, H: null, refUsada: null, refNome: null, central: null })); setMarcar(null); setEtapa('medida'); setMenu(false); };
  const miniatura = () => { const f = fotos.find((x) => x.central) || fotos[0]; if (!f) return ''; try { const big = document.createElement('canvas'); big.width = f.w; big.height = f.h; desenhar(big, f, false, true, fotos.indexOf(f)); const c = document.createElement('canvas'); c.width = 360; c.height = Math.round((f.h * 360) / f.w); c.getContext('2d').drawImage(big, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.6); } catch { return ''; } };
  const arquivar = async () => {
    if (!fotos.length) return;
    const snap = `${chave}-${Date.now()}`;
    await salvarLocal(snap, { v: 1, kit, ativa, etapa, check, parecer, salvoEm: new Date().toISOString(), fotos: fotos.map((f) => ({ ...f, img: urls.current[f.src] })) });
    const entrada = { data: new Date().toISOString(), central: cen.nome, status: pf.status, itens: linhas.map((l) => ({ n: l.nome, d: Number(l.d.toFixed(2)), r: l.req, ok: l.ok })), parecer: parecer?.resumo || '', thumb: miniatura(), snap, meta: { v: 1, kit, ativa, etapa, check, parecer, fotos: fotos.map(({ img, ...f }) => f) } };
    setDados({ avaliacoes: [...(dados.avaliacoes || []), entrada] });
  };
  const zerar = async () => { await apagarLocal(chave); imgs.current = {}; urls.current = {}; setFotos([]); setAtiva(0); setCheck({ rede: 'nao', passeioParede: false, garagem: 'nao', mangueiraInterna: 'nao' }); setParecer(null); setRestaurado(null); setSelObj(null); setNovoObj(null); setMarcar(null); setEtapa('central'); setDados({ avaliacaoLocal: null }); };
  const salvarEComecar = async () => { setMenu(false); if (!window.confirm('Guardar esta avaliação no histórico do projeto e começar outra?')) return; await arquivar(); await zerar(); };
  const abrirArquivada = async (a) => {
    if (fotos.length && !window.confirm('Abrir esta avaliação do histórico? A atual será guardada no histórico antes.')) return;
    if (fotos.length) await arquivar();
    const loc = a.snap ? await lerLocal(a.snap) : null;
    imgs.current = {}; urls.current = {};
    if (loc) await restaurar(loc, async (f) => f.img || (f.path ? baixarFoto(f.path).catch(() => null) : null));
    else if (a.meta) await restaurar(a.meta, async (f) => (f.path ? baixarFoto(f.path).catch(() => null) : null));
    else window.alert('Esta avaliação antiga só tem o resumo (sem as fotos).');
  };
  const novaAvaliacao = async () => {
    setMenu(false);
    if (!window.confirm('Apagar esta avaliação e começar do zero? (Use “Guardar e começar outra” se quiser manter no histórico.)')) return;
    await zerar();
  };
  const F = fotos[ativa];
  const G = F ? geom(F) : null;
  const setF = (fn, i = ativa) => setFotos((fs) => fs.map((f, k) => (k === i ? fn(f) : f)));

  // ── IA: analisar a foto (régua, horizonte, objetos e perguntas numa chamada só)
  const analisar = async (i, f) => {
    setF((x) => ({ ...x, analise: 'carregando' }), i);
    try {
      const W2 = Math.min(1024, f.w), H2 = Math.round((f.h * W2) / f.w), c = document.createElement('canvas'); c.width = W2; c.height = H2; c.getContext('2d').drawImage(imgs.current[f.src], 0, 0, W2, H2);
      const imagem = c.toDataURL('image/jpeg', 0.72).split(',')[1];
      const corpo = { acao: 'local_medir', imagem, central: `${cen.nome} (${fmt(cen.w)} × ${fmt(cen.d)} m)`, tipos: Object.fromEntries(Object.entries(TIPOS_OBJ).map(([k, v]) => [k, v.nome])), reguas: Object.fromEntries(Object.entries(REGUAS).map(([k, v]) => [k, `${v.nome} (${fmt(v.altura)} m)`])) };
      let data = null, error = null;
      for (let t = 0; t < 3; t++) { ({ data, error } = await supa.functions.invoke('iso-ia', { body: corpo })); if (!error || !/fetch|send|network|Failed/i.test(error.message || '')) break; await new Promise((ok) => setTimeout(ok, 1500 * (t + 1))); }
      if (error) throw new Error(/fetch|send|network|Failed/i.test(error.message || '') ? 'sem conexão com a IA agora, a internet do celular oscilou' : error.message);
      if (data?.erro) throw new Error(data.erro);
      const P = (p) => (Array.isArray(p) && p.length >= 2 ? [p[0] * f.w, p[1] * f.h] : null);
      const refs = (data.referencias || []).filter((r) => REGUAS[r.tipo] && P(r.base) && P(r.topo)).map((r) => ({ tipo: r.tipo, rotulo: r.rotulo || REGUAS[r.tipo].nome, base: P(r.base), topo: P(r.topo), altura: Number(r.altura_m) > 0 ? Number(r.altura_m) : REGUAS[r.tipo].altura, caixa: r.caixa ? [r.caixa[0] * f.w, r.caixa[1] * f.h, r.caixa[2] * f.w, r.caixa[3] * f.h] : null }))
        .sort((a, b) => ORDEM_REGUA.indexOf(a.tipo) - ORDEM_REGUA.indexOf(b.tipo));
      const hz = data.horizonte && Number.isFinite(data.horizonte.y_esq) ? [data.horizonte.y_esq * f.h, (Number.isFinite(data.horizonte.y_dir) ? data.horizonte.y_dir : data.horizonte.y_esq) * f.h] : null;
      const objetos = (data.objetos || []).filter((o) => TIPOS_OBJ[o.tipo] && o.chao).map((o, k) => ({ id: 'ia' + Date.now() + k, tipo: o.tipo, rotulo: o.rotulo, ia: true, chao: [o.chao[0] * f.w, o.chao[1] * f.h], caixa: o.caixa ? [o.caixa[0] * f.w, o.caixa[1] * f.h, o.caixa[2] * f.w, o.caixa[3] * f.h] : null }));
      setF((x) => ({ ...x, analise: 'ok', refs, refSel: 0, horizonte: x.horizonte || hz || [x.h * 0.45, x.h * 0.45], objetos: [...x.objetos.filter((o) => !o.ia), ...objetos], iaObs: data.observacoes, iaPerg: data.perguntas || [] }), i);
    } catch (e) { setF((x) => ({ ...x, analise: 'erro', erroIA: e.message, horizonte: x.horizonte || [x.h * 0.45, x.h * 0.45] }), i); }
  };

  const addFotos = (files) => [...(files || [])].forEach(async (file) => {
    const foco = await focoDoArquivo(file);
    const r = new FileReader();
    r.onload = () => { const im = new Image(); im.onload = () => {
      const h = Math.round((im.height / im.width) * TAM), key = 'f' + Math.random().toString(36).slice(2); imgs.current[key] = im;
      try { const cc = document.createElement('canvas'); cc.width = TAM; cc.height = h; cc.getContext('2d').drawImage(im, 0, 0, TAM, h); urls.current[key] = cc.toDataURL('image/jpeg', 0.85); } catch { /* sem cópia */ }
      const nova = { ...novaFoto(key, TAM, h), foco, focoExif: !!foco };
      setFotos((fs) => { const n = [...fs, nova]; const i = n.length - 1; setAtiva(i); setTimeout(() => analisar(i, nova), 0); return n; });
      setEtapa('medida');
    }; im.src = r.result; };
    r.readAsDataURL(file);
  });

  // ── régua escolhida e altura da câmera
  const ref = F?.refs?.[F.refSel];
  const confirmarRegua = (r, altura) => {
    if (r.chao) return confirmarChao(r.base, r.topo, altura);
    const cam = criarCamera(F.w, F.h, { horizonte: F.horizonte, foco: F.foco });
    const H = alturaCamera(cam, r.base, r.topo, altura);
    if (!H) { setF((f) => ({ ...f, erroRegua: 'Não consegui usar essa régua: a base dela precisa estar no chão e abaixo da linha do horizonte. Ajuste a linha azul ou marque outro objeto.' })); return; }
    setF((f) => ({ ...f, H, refNome: `${r.rotulo || REGUAS[r.tipo]?.nome} ${fmt(altura)} m`, refUsada: { ...r, altura }, erroRegua: null }));
    setMarcar(null); setOutraAlt('');
  };
  // medida no chão (trena esticada ou base de muro medido): A e B no chão + comprimento
  const confirmarChao = (a, b, L) => {
    const rc = { a, b, L };
    let foco = F.foco, H = alturaPeloChao(F, a, b, L);
    if (F.refUsada && !F.focoExif) { const m = focoPelasDuas(F, F.refUsada, rc); if (m) { foco = m.k; H = m.H; } }
    if (!H) { setF((f) => ({ ...f, erroRegua: 'Não consegui usar essa medida: os dois pontos precisam estar no chão, abaixo da linha do horizonte.' })); return; }
    setF((f) => ({ ...f, H, foco, refChao: rc, refNome: `${f.refUsada ? f.refNome + ' + ' : ''}medida no chão ${fmt(L)} m`, erroRegua: null }));
    setMarcar(null); setOutraAlt('');
  };
  // recalcula a altura quando o horizonte é ajustado
  useEffect(() => {
    if (!F?.H) return;
    let H = null;
    if (F.refChao) H = alturaPeloChao(F, F.refChao.a, F.refChao.b, F.refChao.L);
    else if (F.refUsada) H = alturaCamera(criarCamera(F.w, F.h, { horizonte: F.horizonte, foco: F.foco }), F.refUsada.base, F.refUsada.topo, F.refUsada.altura);
    if (H && Math.abs(H - F.H) > 1e-3) setF((f) => ({ ...f, H }));
  }, [F?.horizonte?.[0], F?.horizonte?.[1], F?.refChao?.a?.[0], F?.refChao?.b?.[0]]); // eslint-disable-line

  const linhas = useMemo(() => verificar(fotos, cen, check), [fotos, check, cen.id]); // eslint-disable-line
  const pf = useMemo(() => penteFino(linhas, fotos, cen, check), [linhas, fotos, check, cen.id]); // eslint-disable-line
  const numDe = (fi, oid) => linhas.findIndex((l) => l.id === `${fi}:${oid}`) + 1;

  // ── desenho da foto
  const desenhar = (c, f, limpa = false, pdf = false, fi = ativa) => {
    if (!c || !f || !imgs.current[f.src]) return;
    const g = c.getContext('2d'), gm = geom(f), s = f.w / 1200;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(imgs.current[f.src], 0, 0, f.w, f.h);
    if (limpa) return;
    const poly = (pts, fill, stroke, w = 3, dash) => { if (pts.length < 2) return; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.setLineDash(dash || []); g.strokeStyle = stroke; g.lineWidth = w; g.stroke(); g.setLineDash([]); } };
    const pilula = (txt, x, y, fundo = '#0f2747') => { g.font = `700 ${Math.round(14 * s)}px Arial`; const w = g.measureText(txt).width + 16 * s, h = 22 * s; const x0 = Math.min(Math.max(x - w / 2, 2), f.w - w - 2); g.fillStyle = fundo; g.beginPath(); g.roundRect ? g.roundRect(x0, y - h / 2, w, h, h / 2) : g.rect(x0, y - h / 2, w, h); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt, x0 + 8 * s, y + 1); g.textBaseline = 'alphabetic'; };
    const alca = (p, cor) => { g.beginPath(); g.arc(p[0], p[1], 11 * s, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4 * s; g.strokeStyle = cor; g.stroke(); };
    // etapa de medida: horizonte e régua
    if (!pdf && etapa === 'medida' && f.horizonte) {
      const [ye, yd] = f.horizonte;
      g.setLineDash([16 * s, 10 * s]); g.strokeStyle = '#38bdf8'; g.lineWidth = 3 * s; g.beginPath(); g.moveTo(0, ye); g.lineTo(f.w, yd); g.stroke(); g.setLineDash([]);
      alca([24 * s, ye], '#0284c7'); alca([f.w - 24 * s, yd], '#0284c7');
      pilula('linha do horizonte (altura dos olhos)', f.w / 2, (ye + yd) / 2 - 18 * s, '#0369a1');
      const r = marcar ? (marcar.base && marcar.topo ? { base: marcar.base, topo: marcar.topo } : null) : (f.refUsada || ref);
      if (r) {
        if (r.caixa && !marcar) { g.strokeStyle = '#22c55e'; g.lineWidth = 3 * s; g.strokeRect(r.caixa[0], r.caixa[1], r.caixa[2] - r.caixa[0], r.caixa[3] - r.caixa[1]); }
        g.strokeStyle = '#16a34a'; g.lineWidth = 5 * s; g.beginPath(); g.moveTo(...r.base); g.lineTo(...r.topo); g.stroke();
        alca(r.base, '#16a34a'); alca(r.topo, '#16a34a');
        const alt = f.refUsada && !marcar ? f.refUsada.altura : r.altura || (REGUAS[r.tipo]?.altura);
        pilula(`${r.rotulo || 'régua'}${alt ? ' · ' + fmt(alt) + ' m' : ''}`, r.topo[0], r.topo[1] - 20 * s, '#15803d');
      }
      if (marcar && marcar.base && !marcar.topo) alca(marcar.base, '#16a34a');
      const rc = !marcar && f.refChao;
      if (rc) { g.strokeStyle = '#7c3aed'; g.lineWidth = 5 * s; g.setLineDash([12 * s, 6 * s]); g.beginPath(); g.moveTo(...rc.a); g.lineTo(...rc.b); g.stroke(); g.setLineDash([]); alca(rc.a, '#7c3aed'); alca(rc.b, '#7c3aed'); pilula(`medida no chão · ${fmt(rc.L)} m`, (rc.a[0] + rc.b[0]) / 2, (rc.a[1] + rc.b[1]) / 2 - 22 * s, '#6d28d9'); }
    }
    // grade de 1 m no chão em volta da central (mostra a escala enquanto arrasta)
    if (!pdf && gm && f.central && etapa === 'encaixe') {
      const c0 = f.central, R0 = 4;
      g.save(); g.lineWidth = 2.2 * s; g.strokeStyle = 'rgba(34,211,238,.9)'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 2 * s;
      const linha = (A, B) => { const n = 24; g.beginPath(); let on = false; for (let i = 0; i <= n; i++) { const q = [A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n], P = gm.img(q); if (!gm.confiavel(P)) { on = false; continue; } if (on) g.lineTo(...P); else { g.moveTo(...P); on = true; } } g.stroke(); };
      const x0 = Math.round(c0.x), y0 = Math.round(c0.y);
      for (let k = -R0; k <= R0; k++) { linha([x0 + k, y0 - R0], [x0 + k, y0 + R0]); linha([x0 - R0, y0 + k], [x0 + R0, y0 + k]); }
      g.restore();
      const P1 = gm.img([x0 + 1, y0 + R0]), P0 = gm.img([x0, y0 + R0]);
      if (gm.confiavel(P0) && gm.confiavel(P1)) pilula('cada quadrado = 1 m', (P0[0] + P1[0]) / 2, Math.max(P0[1], P1[1]) + 20 * s, 'rgba(15,39,71,.85)');
    }
    if (!pdf && parede) { for (const q of [parede.a, parede.b].filter(Boolean)) alca(q, '#b45309'); if (parede.a && parede.b) { g.strokeStyle = '#b45309'; g.lineWidth = 4 * s; g.beginPath(); g.moveTo(...parede.a); g.lineTo(...parede.b); g.stroke(); } }
    // central em escala
    if (gm && f.central) {
      const c0 = f.central, ret = (r) => { const pts = [], cs = [[c0.x + cen.w / 2, c0.y + cen.d / 2, 0], [c0.x - cen.w / 2, c0.y + cen.d / 2, 90], [c0.x - cen.w / 2, c0.y - cen.d / 2, 180], [c0.x + cen.w / 2, c0.y - cen.d / 2, 270]]; for (const [x, y, a0] of cs) for (let a = a0; a <= a0 + 90; a += 6) pts.push(doCentral([x + r * Math.cos((a * Math.PI) / 180), y + r * Math.sin((a * Math.PI) / 180)], c0)); return pts; };
      const r3 = centralNaCamera(cen, gm.cam, c0, () => setTick((t) => t + 1));
      if (r3) { g.save(); g.translate(gm.cam.cx, gm.cam.cy); g.rotate(gm.cam.roll); g.translate(-gm.cam.cx, -gm.cam.cy); g.drawImage(r3, 0, 0, f.w, f.h); g.restore(); }
      else { poly(gm.recortar(ret(3)).map(gm.img), 'rgba(239,68,68,.14)', '#ef4444', 3 * s, [16, 10]); poly(gm.recortar(ret(1.5)).map(gm.img), 'rgba(245,158,11,.14)', '#f59e0b', 3 * s, [14, 8]); poly(gm.recortar(ret(0)).map(gm.img), 'rgba(15,39,71,.55)', '#0f2747', 3 * s); }
      if (!pdf && etapa === 'encaixe') { const p0 = gm.img(doCentral([c0.x, c0.y + cen.d / 2 + 0.5], c0)); pilula(`${cen.nome} · ${fmt(cen.w)} × ${fmt(cen.d)} m`, p0[0], p0[1] + 16 * s); }
    }
    // cotas: setas vermelhas (medidas da central) e laranja (afastamentos), com o valor
    const caixasC = [];
    if (gm && f.central && (pdf || etapa === 'vistoria') && f.verCotas !== false) for (const q of cotasDe(f, cen, linhas, fi)) {
      const [A, B] = pxCota(gm, q); if (!A || !B || ![...A, ...B].every(Number.isFinite)) continue;
      const cor = COR_COTA[q.cor] || COR_COTA.v, dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy); if (L < 8) continue;
      const ux = dx / L, uy = dy / L, ah = 16 * s, aw = 8 * s, sel = !pdf && cotaSel === q.key;
      // estilo "medidas": seta branca com sombra + etiqueta azul (laranja nos afastamentos)
      g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 5 * s; g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = (sel ? 5 : 3.5) * s; g.lineCap = 'round';
      g.beginPath(); g.moveTo(A[0] + ux * ah * 0.6, A[1] + uy * ah * 0.6); g.lineTo(B[0] - ux * ah * 0.6, B[1] - uy * ah * 0.6); g.stroke();
      for (const [P, k] of [[A, 1], [B, -1]]) { g.beginPath(); g.moveTo(P[0], P[1]); g.lineTo(P[0] + ux * ah * k - uy * aw, P[1] + uy * ah * k + ux * aw); g.lineTo(P[0] + ux * ah * k + uy * aw, P[1] + uy * ah * k - ux * aw); g.closePath(); g.fill(); }
      g.restore();
      const v = valorCota(q), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], txt = `${fmt(v)} m`;
      g.font = `800 ${Math.round(20 * s)}px Arial`; const tw = g.measureText(txt).width + 22 * s, th = 32 * s;
      // etiquetas não ficam umas em cima das outras: escorrega ao longo da seta / para o lado
      let x0 = 0, yc = m[1];
      for (const k of [0, 0.3, -0.3, 1, -1, 2, -2, 3, -3]) {
        const along = Math.abs(k) < 0.5 ? k * L : 0, side = Math.abs(k) >= 1 ? k * th * 1.15 : 0;
        const cx2 = m[0] + ux * along - uy * side, cy2 = m[1] + uy * along + ux * side;
        const bx = Math.min(Math.max(cx2 - tw / 2, 2), f.w - tw - 2), box = [bx, cy2 - th / 2, bx + tw, cy2 + th / 2];
        x0 = bx; yc = cy2;
        if (!caixasC.some((q2) => box[0] < q2[2] && box[2] > q2[0] && box[1] < q2[3] && box[3] > q2[1])) break;
      }
      caixasC.push([x0, yc - th / 2, x0 + tw, yc + th / 2]);
      m[1] = yc;
      g.beginPath(); g.roundRect ? g.roundRect(x0, m[1] - th / 2, tw, th, th / 2) : g.rect(x0, m[1] - th / 2, tw, th); g.fillStyle = cor; g.fill(); g.lineWidth = 2.5 * s; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x0 + tw / 2, m[1] + 1); g.textBaseline = 'alphabetic';
      if (!pdf && modoCota) { alca(A, cor); alca(B, cor); }
    }
    // objetos: número em bolinha + ponto no chão (sem textos na foto)
    if (pdf || etapa === 'vistoria') for (const o of f.objetos) {
      const li = linhas.findIndex((x) => x.id === `${fi}:${o.id}`), l = linhas[li]; if (!l) continue;
      const cor = statusL(l)[1], sel = !pdf && selObj === o.id, rr = (pdf ? 15 : 13) * s;
      const m = o.caixa ? [(o.caixa[0] + o.caixa[2]) / 2, Math.max(o.caixa[1], rr + 2)] : [o.chao[0], o.chao[1] - 34 * s];
      if (o.caixa && (sel || pdf)) { g.strokeStyle = cor; g.lineWidth = 2.5 * s; g.strokeRect(o.caixa[0], o.caixa[1], o.caixa[2] - o.caixa[0], o.caixa[3] - o.caixa[1]); }
      g.setLineDash([5 * s, 4 * s]); g.strokeStyle = cor; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(m[0], m[1]); g.lineTo(...o.chao); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(o.chao[0], o.chao[1], 5 * s, 0, 7); g.fillStyle = cor; g.fill(); g.lineWidth = 2 * s; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); g.arc(m[0], m[1], rr + (sel ? 4 * s : 0), 0, 7); g.fillStyle = cor; g.fill(); g.lineWidth = 3 * s; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = `800 ${Math.round(rr * 1.15)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(li + 1), m[0], m[1] + 1); g.textBaseline = 'alphabetic';
    }
  };
  const lupaCv = useRef(null);
  const desenharLupa = (c, f) => {
    const L = lupaCv.current, p = lupa.current; if (!L) return;
    L.style.display = p ? 'block' : 'none'; if (!c || !f || !p || !vp.current) return;
    const tam = 190, dpr = 2; if (L.width !== tam * dpr) { L.width = tam * dpr; L.height = tam * dpr; }
    const k = (z.s * vp.current.clientWidth) / f.w, src = tam / (2.6 * k);
    const rv = vp.current.getBoundingClientRect(), sx = (p[0] * k) / z.s * z.s + z.tx; // posição do dedo no visor
    L.style.left = sx < rv.width / 2 ? 'auto' : '10px'; L.style.right = sx < rv.width / 2 ? '58px' : 'auto';
    const g = L.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, L.width, L.height);
    g.save(); g.beginPath(); g.arc(L.width / 2, L.height / 2, L.width / 2 - 4, 0, 7); g.clip();
    g.drawImage(c, p[0] - src / 2, p[1] - src / 2, src, src, 0, 0, L.width, L.height); g.restore();
    g.beginPath(); g.arc(L.width / 2, L.height / 2, L.width / 2 - 4, 0, 7); g.lineWidth = 8; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 3; g.strokeStyle = '#0f2747'; g.stroke();
    g.strokeStyle = '#e30613'; g.lineWidth = 3; g.beginPath(); g.moveTo(L.width / 2 - 26, L.height / 2); g.lineTo(L.width / 2 + 26, L.height / 2); g.moveTo(L.width / 2, L.height / 2 - 26); g.lineTo(L.width / 2, L.height / 2 + 26); g.stroke();
  };
  useEffect(() => { desenhar(cv.current, F); desenharLupa(cv.current, F); });
  // zoom da foto (botões, rodinha do mouse, pinça com dois dedos, mover)
  const limitarZ = (n) => { const el = vp.current; if (!el) return n; const W = el.clientWidth, H = el.clientHeight, s = Math.min(5, Math.max(1, n.s)); return { s, tx: Math.min(0, Math.max(W - W * s, n.tx)), ty: Math.min(0, Math.max(H - H * s, n.ty)) }; };
  const zoomEm = (ns, cx, cy) => setZ((o) => { const el = vp.current; if (cx == null) { cx = el.clientWidth / 2; cy = el.clientHeight / 2; } const s1 = Math.min(5, Math.max(1, ns)); return limitarZ({ s: s1, tx: cx - ((cx - o.tx) * s1) / o.s, ty: cy - ((cy - o.ty) * s1) / o.s }); });
  const zoomRegua = () => { const r = F?.refUsada || ref; const el = vp.current; if (!r || !el) return; const k = el.clientWidth / F.w, y0 = Math.min(r.base[1], r.topo[1]), y1 = Math.max(r.base[1], r.topo[1]), s1 = Math.min(4, Math.max(1.5, (el.clientHeight * 0.8) / ((y1 - y0) * k + 1))); const mx = r.base[0] * k, my = ((y0 + y1) / 2) * k; setZ(limitarZ({ s: s1, tx: el.clientWidth / 2 - mx * s1, ty: el.clientHeight / 2 - my * s1 })); };
  useEffect(() => { setZ({ s: 1, tx: 0, ty: 0 }); setMoverFoto(false); }, [ativa, etapa]);
  useEffect(() => { const el = vp.current; if (!el) return; const f = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(); setZ((o) => { const s1 = Math.min(5, Math.max(1, o.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))), cx = e.clientX - r.left, cy = e.clientY - r.top; return limitarZ({ s: s1, tx: cx - ((cx - o.tx) * s1) / o.s, ty: cy - ((cy - o.ty) * s1) / o.s }); }); }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f); }); // eslint-disable-line

  // ── toques na foto
  const xy = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * F.w, ((e.clientY - r.top) / r.height) * F.h]; };
  const perto = (a, b, d = 26) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < d * (F.w / 1200) * 1.6;
  const down = (e) => {
    if (!F) return; const p = xy(e); const cap = () => e.target.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, [e.clientX, e.clientY]); cap();
    const rv = vp.current?.getBoundingClientRect();
    if (ptrs.current.size === 2 && etapa === 'encaixe' && F.central && arr.current?.k === 'central') { const [a, b] = [...ptrs.current.values()]; arr.current = { k: 'giro', a0: Math.atan2(b[1] - a[1], b[0] - a[0]), ang0: F.central.ang || 0 }; return; }
    if (ptrs.current.size === 2 && rv) { const [a, b] = [...ptrs.current.values()]; arr.current = { k: 'pinca', d0: Math.hypot(a[0] - b[0], a[1] - b[1]), m0: [(a[0] + b[0]) / 2 - rv.left, (a[1] + b[1]) / 2 - rv.top], z0: z }; lupa.current = null; return; }
    if (moverFoto && z.s > 1) { arr.current = { k: 'pan', x0: e.clientX, y0: e.clientY, z0: z }; return; }
    if (etapa === 'medida') {
      if (F.horizonte) { const [ye, yd] = F.horizonte; if (perto(p, [24, ye], 40) || perto(p, [F.w - 24, yd], 40)) { arr.current = { k: perto(p, [24, ye], 40) ? 'hz0' : 'hz1' }; cap(); return; } const yl = ye + ((yd - ye) * p[0]) / F.w; if (Math.abs(p[1] - yl) < 18) { arr.current = { k: 'hz', y0: p[1], h0: [...F.horizonte] }; cap(); return; } }
      if (marcar) { if (!marcar.base) setMarcar({ ...marcar, base: p }); else if (!marcar.topo) setMarcar({ ...marcar, topo: p }); else { const k2 = perto(p, marcar.base) ? 'base' : perto(p, marcar.topo) ? 'topo' : null; if (k2) arr.current = { k: 'mk', campo: k2 }; } return; }
      if (F.refChao) { if (perto(p, F.refChao.a)) { arr.current = { k: 'ca' }; cap(); return; } if (perto(p, F.refChao.b)) { arr.current = { k: 'cb' }; cap(); return; } }
      const r = F.refUsada || ref; if (r) { if (perto(p, r.base)) { arr.current = { k: 'rb' }; cap(); return; } if (perto(p, r.topo)) { arr.current = { k: 'rt' }; cap(); return; } }
      return;
    }
    if (etapa === 'encaixe' && G && parede) {
      if (!Number.isFinite(G.chao(p)[0])) return;
      if (!parede.a) { setParede({ a: p }); return; }
      encostar(parede.a, p); setParede(null); return;
    }
    if (etapa === 'encaixe' && G) { const q = G.chao(p); if (!Number.isFinite(q[0])) return; arr.current = { k: 'central', off: F.central && distC(q, F.central, { w: cen.w, d: cen.d }) < 0.01 ? [F.central.x - q[0], F.central.y - q[1]] : [0, 0] }; cap(); moverCentral(p); return; }
    if (etapa === 'vistoria' && modoCota && G && F.central) {
      if (novaCota) {
        const w = G.chao(p);
        if (!novaCota.a) { if (!Number.isFinite(w[0])) return; setNovaCota({ ...novaCota, a: w }); return; }
        const key = 'm' + Date.now(), base = { key, t: novaCota.t, a: novaCota.a, cor: 'v', nome: novaCota.t === 'h' ? 'Altura' : 'Medida' };
        const q = novaCota.t === 'h' ? { ...base, z: zDoTopo(G, novaCota.a, p) } : Number.isFinite(w[0]) ? { ...base, b: w } : null;
        if (q) { setF((f) => ({ ...f, cotas: [...(f.cotas || []), q] })); setCotaSel(key); }
        setNovaCota(null); return;
      }
      const lst = cotasDe(F, cen, linhas, ativa);
      for (const q of lst) { const [A, B] = pxCota(G, q); const end = perto(p, A, 30) ? 'a' : perto(p, B, 30) ? 'b' : null; if (end) { setCotaSel(q.key); arr.current = { k: 'cota', key: q.key, end, q }; cap(); return; } }
      for (const q of lst) { const [A, B] = pxCota(G, q); if (perto(p, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], 34)) { setCotaSel(q.key); return; } }
      setCotaSel(null); return;
    }
    if (etapa === 'vistoria') {
      const o = F.objetos.find((x) => perto(p, x.chao) || (x.caixa && perto(p, [(x.caixa[0] + x.caixa[2]) / 2, x.caixa[1]])));
      if (o) { setSelObj(o.id); arr.current = { k: 'obj', id: o.id }; cap(); return; }
      setSelObj(null); setNovoObj({ chao: p });
    }
  };
  // o toque marca a FRENTE da central (a borda de baixo que se vê na foto); ela nunca fica a menos de 1 m da câmera
  const moverCentral = (p) => {
    const q = G.chao(p); if (!Number.isFinite(q[0])) return;
    const off = arr.current?.off;
    setF((f) => {
      const ang = f.central?.ang || 0, a = (ang * Math.PI) / 180;
      let x, y;
      if (off && (off[0] || off[1])) { x = q[0] + off[0]; y = q[1] + off[1]; }
      else { x = q[0] + Math.sin(a) * (cen.d / 2); y = q[1] - Math.cos(a) * (cen.d / 2); }
      const raio = Math.hypot(cen.w, cen.d) / 2 + 1.0; if (Math.hypot(x, y) < raio || y > -raio) y = Math.min(y, -raio);
      // não deixa a central fugir para perto do horizonte (lá a medida da foto não é confiável e ela "estica")
      if (Math.hypot(x, y) > 22 || !G.confiavel(G.img([x, y + cen.d / 2]))) return f;
      return { ...f, central: { ang, ...(f.central || {}), x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20 } };
    });
  };
  const move = (e) => {
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, [e.clientX, e.clientY]);
    const a = arr.current; if (!a) return; const p = xy(e);
    if (a.k === 'pinca') { const rv = vp.current.getBoundingClientRect(), v = [...ptrs.current.values()]; if (v.length < 2) return; const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]), m = [(v[0][0] + v[1][0]) / 2 - rv.left, (v[0][1] + v[1][1]) / 2 - rv.top], s1 = Math.min(5, Math.max(1, (a.z0.s * d) / a.d0)); setZ(limitarZ({ s: s1, tx: a.m0[0] - ((a.m0[0] - a.z0.tx) * s1) / a.z0.s + (m[0] - a.m0[0]), ty: a.m0[1] - ((a.m0[1] - a.z0.ty) * s1) / a.z0.s + (m[1] - a.m0[1]) })); return; }
    if (a.k === 'giro') { const v = [...ptrs.current.values()]; if (v.length < 2) return; let ang = a.ang0 + ((Math.atan2(v[1][1] - v[0][1], v[1][0] - v[0][0]) - a.a0) * 180) / Math.PI; ang = ((ang % 360) + 360) % 360; for (const r0 of [0, 90, 180, 270, 360]) if (Math.abs(ang - r0) < 4) ang = r0 % 360; setF((f) => ({ ...f, central: { ...f.central, ang: Math.round(ang) } })); return; }
    if (a.k === 'ca' || a.k === 'cb') { lupa.current = p; const campo = a.k === 'ca' ? 'a' : 'b'; setF((f) => { const rc = { ...f.refChao, [campo]: p }; const H = alturaPeloChao(f, rc.a, rc.b, rc.L); return H ? { ...f, refChao: rc, H } : f; }); return; }
    if (a.k === 'pan') { setZ(limitarZ({ s: a.z0.s, tx: a.z0.tx + e.clientX - a.x0, ty: a.z0.ty + e.clientY - a.y0 })); return; }
    if (['hz0', 'hz1', 'hz', 'rb', 'rt', 'obj'].includes(a.k)) lupa.current = a.k === 'hz' ? [p[0], F.horizonte[0] + ((F.horizonte[1] - F.horizonte[0]) * p[0]) / F.w + p[1] - a.y0] : p;
    if (a.k === 'hz0') setF((f) => ({ ...f, horizonte: [p[1], f.horizonte[1]] }));
    if (a.k === 'hz1') setF((f) => ({ ...f, horizonte: [f.horizonte[0], p[1]] }));
    if (a.k === 'hz') setF((f) => ({ ...f, horizonte: [a.h0[0] + p[1] - a.y0, a.h0[1] + p[1] - a.y0] }));
    if (a.k === 'rb' || a.k === 'rt') setF((f) => { const campo = a.k === 'rb' ? 'base' : 'topo'; if (f.refUsada) return { ...f, refUsada: { ...f.refUsada, [campo]: p, caixa: null } }; return { ...f, refs: f.refs.map((r, i) => (i === f.refSel ? { ...r, [campo]: p, caixa: null } : r)) }; });
    if (a.k === 'mk') { lupa.current = p; setMarcar((m) => ({ ...m, [a.campo]: p })); return; }
    if (a.k === 'cota') {
      lupa.current = p;
      const q0 = a.q, w = G.chao(p);
      let q;
      if (a.end === 'a') { if (!Number.isFinite(w[0])) return; q = { ...q0, a: w }; }
      else if (q0.t === 'h') q = { ...q0, z: zDoTopo(G, q0.a, p) };
      else { if (!Number.isFinite(w[0])) return; q = { ...q0, b: w }; }
      a.q = q;
      setF((f) => ({ ...f, cotas: [...(f.cotas || []).filter((x) => x.key !== q.key), q] }));
      return;
    }
    if (a.k === 'central') moverCentral(p);
    if (a.k === 'obj') setF((f) => ({ ...f, objetos: f.objetos.map((o) => (o.id === a.id ? { ...o, chao: p, caixa: null } : o)) }));
  };
  const up = (e) => { ptrs.current.delete(e?.pointerId); if (lupa.current) { lupa.current = null; setTick((t) => t + 1); } const a = arr.current; arr.current = null; if (a?.k === 'pinca' || a?.k === 'pan') return; if (a && (a.k === 'rb' || a.k === 'rt') && F.refUsada) confirmarRegua(F.refUsada, F.refUsada.altura); };
  const girar = (d) => setF((f) => ({ ...f, central: { ...f.central, ang: (((f.central.ang || 0) + d) % 360 + 360) % 360 } }));
  // encostar na parede: dois pontos na base da parede → a central gira alinhada e encosta o fundo nela
  const encostar = (pa, pb) => {
    const A = G.chao(pa), B = G.chao(pb); if (![...A, ...B].every(Number.isFinite)) return;
    const ux = B[0] - A[0], uy = B[1] - A[1], L = Math.hypot(ux, uy); if (L < 0.2) return;
    const u = [ux / L, uy / L];
    setF((f) => {
      const c = f.central || { x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2 - 1, ang: 0 };
      // normal da parede virada para o lado onde a central está (ou para a câmera)
      let n = [-u[1], u[0]]; const ref0 = [c.x - A[0], c.y - A[1]];
      if (n[0] * ref0[0] + n[1] * ref0[1] < 0 || (Math.abs(n[0] * ref0[0] + n[1] * ref0[1]) < 1e-3 && n[1] < 0)) n = [-n[0], -n[1]];
      const t = (c.x - A[0]) * u[0] + (c.y - A[1]) * u[1];
      const px = A[0] + u[0] * t, py = A[1] + u[1] * t;
      const ang = Math.round((((Math.atan2(-n[0], n[1]) * 180) / Math.PI) % 360 + 360) % 360);
      return { ...f, central: { ang, x: Math.round((px + n[0] * cen.d / 2) * 100) / 100, y: Math.round((py + n[1] * cen.d / 2) * 100) / 100 } };
    });
  };

  // ── parecer do engenheiro virtual
  const pedirParecer = async () => {
    setIa({ carregando: 'parecer' });
    try {
      const { data, error } = await supa.functions.invoke('iso-ia', { body: { acao: 'local_parecer', central: { nome: cen.nome, largura: cen.w, profundidade: cen.d, altura: cen.h, vaporizacao_kgh: cen.cap }, consumoKgh, verificacoes: linhas.map((l) => ({ item: l.nome, distancia_m: Number(l.d.toFixed(2)), minimo_m: l.req, atende: l.ok, conferir_com_trena: !!l.conferir || l.ok == null })), checklist: check, solucoes_regras: pf.sol, observacoes_fotos: fotos.map((f) => f.iaObs).filter(Boolean) } });
      if (error) throw new Error(error.message);
      if (data?.erro) throw new Error(data.erro);
      setParecer(data); setIa({});
    } catch (e) { setIa({ erro: e.message }); }
  };
  const aplicarMover = (s) => setFotos((fs) => fs.map((f, i) => (i === s.foto ? { ...f, central: { x: s.alvo.x, y: s.alvo.y, ang: s.alvo.ang } } : f)));

  const relatorio = async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const limpa = (t) => (Array.isArray(t) ? t.map(limpa) : typeof t === 'string' ? t.replace(/≈/g, 'aprox. ').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/[—–]/g, '-').replace(/[✓✗✅⚠⛔🤖📍📏]️?\s?/gu, '') : t);
    const _txt = doc.text.bind(doc); doc.text = (t, ...r) => _txt(limpa(t), ...r);
    const _split = doc.splitTextToSize.bind(doc); doc.splitTextToSize = (t, ...r) => _split(limpa(t), ...r);
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const st = ST[pf.status], corSt = hex(st.c === '#334155' ? '#475569' : st.c);
    const AZ = [15, 39, 71], CINZA = [100, 116, 139], hoje = new Date().toLocaleDateString('pt-BR');
    const fonte = (tam, neg = false, cor = [20, 30, 45]) => { doc.setFontSize(tam); doc.setFont('helvetica', neg ? 'bold' : 'normal'); doc.setTextColor(...cor); };
    const logoB = await new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = LOGO_CONSIGAZ_BRANCO; });
    const cab = (titulo) => {
      doc.setFillColor(...AZ); doc.rect(0, 0, 297, 20, 'F'); doc.setFillColor(227, 6, 19); doc.rect(0, 20, 297, 1.2, 'F');
      if (logoB) { const h = 8, w = (h * logoB.naturalWidth) / logoB.naturalHeight; doc.addImage(logoB, 'PNG', 10, 6, w, h); }
      fonte(14, true, [255, 255, 255]); doc.text(titulo, 287, 10, { align: 'right' });
      fonte(8.5, false, [203, 213, 225]); doc.text(`Avaliação do local da central de GLP · ${dados.cliente || 'Cliente'}${dados.codigo ? ' · ' + dados.codigo : ''} · ${hoje}`, 287, 15.5, { align: 'right' });
    };
    const secao = (t, x, y) => { fonte(11, true, AZ); doc.text(t.toUpperCase(), x, y); doc.setDrawColor(227, 6, 19); doc.setLineWidth(0.6); doc.line(x, y + 1.5, x + 14, y + 1.5); return y + 7; };
    const linhasOk = linhas.filter((l) => l.ok === true).length, linhasNo = linhas.filter((l) => l.ok === false).length, linhasMed = linhas.filter((l) => l.ok == null).length;

    // ── página 1: resumo + foto
    cab('Avaliação do local da central');
    const f0i = Math.max(0, fotos.findIndex((f) => geom(f) && f.central)), F0 = fotos[f0i];
    { const c = document.createElement('canvas'); c.width = F0.w; c.height = F0.h; desenhar(c, F0, false, true, f0i);
      const mw = 182, mh = 150, r = Math.min(mw / c.width, mh / c.height), w = c.width * r, h = c.height * r;
      doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.roundedRect(10, 27, w + 2, h + 2, 2, 2); doc.addImage(c.toDataURL('image/jpeg', 0.88), 'JPEG', 11, 28, w, h);
      fonte(8, false, CINZA); doc.text(doc.splitTextToSize(`Foto ${f0i + 1}: central ${cen.nome} em escala real no local (régua: ${F0.refNome || 'referência da foto'}), zonas de 1,5 m (amarelo) e 3,0 m (vermelho). Números = itens da tabela da página 2 · verde atende · vermelho não atende · cinza medir com trena.`, w), 11, 28 + h + 6); }
    let y = 27; const X0 = 200, LW = 87;
    doc.setFillColor(...corSt); doc.roundedRect(X0, y, LW, 30, 2.5, 2.5, 'F');
    fonte(8, true, [255, 255, 255]); doc.text('RESULTADO DA AVALIAÇÃO', X0 + 5, y + 7);
    fonte(14, true, [255, 255, 255]); doc.text(doc.splitTextToSize(limpa(st.t), LW - 10), X0 + 5, y + 15);
    y += 37;
    const kpi = (x, n, t, cor) => { doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.roundedRect(x, y, 27.6, 19, 2, 2, 'FD'); fonte(16, true, cor); doc.text(String(n), x + 13.8, y + 10, { align: 'center' }); fonte(7.5, false, CINZA); doc.text(t, x + 13.8, y + 15.5, { align: 'center' }); };
    kpi(X0, linhasOk, 'atendem', [21, 128, 61]); kpi(X0 + 29.7, linhasNo, 'não atendem', [185, 28, 28]); kpi(X0 + 59.4, linhasMed, 'medir', [71, 85, 105]);
    y += 27; y = secao('Dados', X0, y);
    const kv = [['Cliente', dados.cliente || '-'], ['Código', dados.codigo || '-'], ['Consultor', dados.consultor || '-'], ['Data', hoje], ['Central', cen.nome], [cen.abrigo ? 'Abrigo' : 'Área (tela + casa)', `${fmt(cen.w)} × ${fmt(cen.d)} × ${fmt(cen.h)} m`], ['Consumo / vaporização', `${fmt(consumoKgh)} kg/h / ${fmt(cen.cap, 1)} kg/h`], ['Normas', 'NBR 13523 · NPT 28 · AF33/AF34'], ['Revisão IA', parecer ? 'feita' : 'não feita'], ['Aprovação', aprov ? `consultor ${aprov.por || ''} em ${new Date(aprov.data).toLocaleDateString('pt-BR')}` : 'pendente']];
    for (const [k2, v] of kv) { fonte(8.5, false, CINZA); doc.text(k2, X0, y); fonte(8.5, true); doc.text(doc.splitTextToSize(v, 50)[0], X0 + LW, y, { align: 'right' }); doc.setDrawColor(241, 245, 249); doc.line(X0, y + 1.8, X0 + LW, y + 1.8); y += 6; }
    y += 3; y = secao('O que fazer', X0, y);
    const acoes = [];
    if (pf.status === 'nao') acoes.push('Buscar outro local (plano B) e repetir a avaliação.');
    pf.sol.filter((x) => x.tipo === 'mover').forEach((x) => acoes.push(x.texto));
    pf.sol.filter((x) => x.tipo === 'item' && x.ops.length).forEach((x) => acoes.push(`${linhas.findIndex((l) => l.id === x.id) + 1}. ${x.nome.split(' (')[0]}: ${x.ops[0].t}`));
    if (linhasMed) acoes.push(`Medir com trena ${linhasMed === 1 ? 'o item marcado' : `os ${linhasMed} itens marcados`} em cinza (longe da área medida na foto).`);
    if (!acoes.length) acoes.push('Local atende os afastamentos verificados. Confirmar medidas no limite com trena.');
    fonte(8.5);
    for (const a of acoes.slice(0, 5)) { const ls = doc.splitTextToSize(a, LW - 5); if (y + ls.length * 4 > 196) break; doc.setFillColor(227, 6, 19); doc.circle(X0 + 1.2, y - 1.1, 0.8, 'F'); doc.text(ls, X0 + 4, y); y += ls.length * 4 + 1.8; }

    // ── página 2: tabela e soluções
    doc.addPage(); cab('Afastamentos verificados'); y = secao('Afastamentos (abrigo até o item, no plano horizontal)', 10, 31);
    const cols = [[10, 12, 'Nº'], [22, 110, 'Item'], [132, 60, 'Referência'], [192, 30, 'Distância'], [222, 25, 'Mínimo'], [247, 40, 'Situação']];
    const cabT = () => { doc.setFillColor(...AZ); doc.rect(10, y - 5, 277, 8, 'F'); fonte(8.5, true, [255, 255, 255]); cols.forEach(([x, , t]) => doc.text(t, x + 2, y)); y += 6; };
    cabT();
    linhas.forEach((l, i) => {
      if (y > 188) { doc.addPage(); cab('Afastamentos verificados'); y = 31; cabT(); }
      if (i % 2) { doc.setFillColor(248, 250, 252); doc.rect(10, y - 4.5, 277, 7, 'F'); }
      const cor = l.ok == null ? [100, 116, 139] : l.conferir ? [217, 119, 6] : l.ok ? [22, 163, 74] : [220, 38, 38];
      doc.setFillColor(...cor); doc.circle(16, y - 1.2, 2.6, 'F'); fonte(7.5, true, [255, 255, 255]); doc.text(String(i + 1), 16, y, { align: 'center' });
      fonte(8.5); doc.text(doc.splitTextToSize(`${l.foto != null ? `Foto ${l.foto + 1} · ` : ''}${l.nome}`, 106)[0], 24, y);
      fonte(8, false, CINZA); doc.text(l.tipo === 'rede' ? 'NBR 13523 (rede elétrica)' : l.tipo === 'passeio' ? 'NBR 13523 / NPT 28 (passeio)' : 'AF33 · NBR 13523 · NPT 28', 134, y);
      fonte(8.5, true); doc.text(l.ok == null ? '-' : `${fmt(l.d)} m`, 194, y); fonte(8.5); doc.text(`${fmt(l.req, 1)} m`, 224, y);
      doc.setFillColor(...cor); doc.roundedRect(248, y - 4, 36, 5.6, 2.8, 2.8, 'F'); fonte(7.5, true, [255, 255, 255]); doc.text(l.ok == null ? 'MEDIR COM TRENA' : l.conferir ? 'CONFERIR' : l.ok ? 'ATENDE' : 'NÃO ATENDE', 266, y, { align: 'center' });
      y += 7;
    });
    const bloco = (titulo, itens, cor) => {
      const linhasTxt = itens.map((t) => doc.splitTextToSize(t, 262)); const alt = 8 + linhasTxt.reduce((a, ls) => a + ls.length * 4 + 1.5, 0);
      if (y + alt > 196) { doc.addPage(); cab('Soluções e parecer'); y = 31; }
      doc.setFillColor(...cor); doc.rect(10, y - 4, 1.4, alt - 2, 'F'); fonte(9, true); doc.text(titulo, 14, y); y += 5.5; fonte(8.5);
      linhasTxt.forEach((ls) => { doc.text('•', 15, y); doc.text(ls, 19, y); y += ls.length * 4 + 1.5; }); y += 3;
    };
    if (pf.sol.length) { y += 4; if (y > 175) { doc.addPage(); cab('Soluções e parecer'); y = 31; } y = secao('Soluções encontradas (pente fino)', 10, y);
      for (const so of pf.sol) so.tipo === 'mover' ? bloco('Mover / girar a central', [so.texto], [37, 99, 235]) : bloco(`${linhas.findIndex((l) => l.id === so.id) + 1}. ${so.nome}`, so.ops.length ? so.ops.map((o) => o.t) : ['Sem ajuste possível neste ponto: buscar outro local.'], [220, 38, 38]); }
    const rs = Object.entries(check.respIA || {}).filter(([, r]) => (r || '').trim());
    if (rs.length) { if (y > 175) { doc.addPage(); cab('Soluções e parecer'); y = 31; } y = secao('Informações do consultor', 10, y + 2); bloco('Respostas às perguntas da IA', rs.map(([q, r]) => `${q} -> ${r}`), [100, 116, 139]); }
    if (parecer?.resumo) { if (y > 175) { doc.addPage(); cab('Soluções e parecer'); y = 31; } y = secao('Parecer do engenheiro virtual (IA)', 10, y + 2); bloco('Resumo', [parecer.resumo], AZ); if (parecer.solucoes?.length) bloco('Soluções sugeridas', parecer.solucoes, [37, 99, 235]); if (parecer.alertas?.length) bloco('Alertas', parecer.alertas, [217, 119, 6]); }

    // ── página 3: croquis
    const fi0 = fotos.findIndex((f) => geom(f) && f.central), f0 = fotos[fi0];
    if (f0) { doc.addPage(); cab('Croquis cotados');
      doc.addImage(await svgParaPng(croquiPlanta(f0, cen, linhas, fi0), 1600, true), 'JPEG', 10, 28, 136, 102);
      doc.addImage(await svgParaPng(croquiIso(f0, cen, linhas, fi0), 1600, true), 'JPEG', 151, 28, 136, 102);
      doc.setDrawColor(226, 232, 240); doc.rect(10, 28, 136, 102); doc.rect(151, 28, 136, 102);
      y = secao('Legenda dos itens', 10, 140); fonte(8.5);
      const meio = Math.ceil(linhas.length / 2);
      linhas.forEach((l, i) => { const x = i < meio ? 10 : 151, yy = y + (i % meio) * 5.2; if (yy > 196) return; const cor = l.ok == null ? [100, 116, 139] : l.ok ? [22, 163, 74] : [220, 38, 38]; doc.setFillColor(...cor); doc.circle(x + 2, yy - 1.2, 2.2, 'F'); fonte(7, true, [255, 255, 255]); doc.text(String(i + 1), x + 2, yy, { align: 'center' }); fonte(8.5); doc.text(doc.splitTextToSize(`${l.nome.split(' (')[0]} - ${l.ok == null ? 'medir com trena' : `${fmt(l.d)} m (mín. ${fmt(l.req, 1)} m)`}`, 128)[0], x + 6, yy); });
    }
    // ── croqui (planta do terreno), se foi feito
    if (dados.croqui?.itens?.length && folhaCq.current) { try { const { exportSheetImagem } = await import('./exportar.js'); doc.addPage(); doc.addImage(await exportSheetImagem(folhaCq.current), 'JPEG', 0, 0, 297, 210); } catch (e) { console.error(e); } }
    // rodapé
    const np = doc.getNumberOfPages();
    for (let i = 1; i <= np; i++) { doc.setPage(i); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.line(10, 201, 287, 201); fonte(7, false, CINZA); doc.text('Distâncias estimadas pela foto calibrada: confirme com trena os itens no limite. Avaliação preliminar sujeita à validação do engenheiro responsável da Consigaz.', 10, 205); doc.text(`Página ${i} de ${np}`, 287, 205, { align: 'right' }); }
    doc.save(`Avaliacao local central - ${(dados.cliente || 'cliente').replace(/[\\/:*?"<>|]/g, '')}.pdf`);
    // histórico no projeto (item 8)
    let thumb = '';
    if (fotos[0]) { const c = document.createElement('canvas'); const r = 360 / fotos[0].w; c.width = 360; c.height = Math.round(fotos[0].h * r); const big = document.createElement('canvas'); big.width = fotos[0].w; big.height = fotos[0].h; desenhar(big, fotos[0]); c.getContext('2d').drawImage(big, 0, 0, c.width, c.height); thumb = c.toDataURL('image/jpeg', 0.6); }
    setDados({ avaliacoes: [...(dados.avaliacoes || []), { data: new Date().toISOString(), central: cen.nome, status: pf.status, itens: linhas.map((l) => ({ n: l.nome, d: Number(l.d.toFixed(2)), r: l.req, ok: l.ok })), parecer: parecer?.resumo || '', thumb }] });
  };


  const ETAPAS = [['central', 'Central'], ['foto', 'Foto'], ['medida', 'Medida'], ['encaixe', 'Encaixe'], ['vistoria', 'Vistoria'], ['croqui', 'Croqui']];
  const pronta = fotos.some((f) => f.H && f.central);
  const pode = { central: true, foto: true, medida: fotos.length > 0, encaixe: !!F?.H, vistoria: pronta, croqui: true };
  const fi0 = fotos.findIndex((f) => f.H && f.central), f0 = fotos[fi0];
  const iE = ETAPAS.findIndex((e) => e[0] === etapa), prox = ETAPAS[iE + 1], ant = ETAPAS[iE - 1];
  const semeado = () => { const fa = fotos.find((f) => geom(f) && f.central); if (!fa) return []; const g = geom(fa); const objs = (fa.objetos || []).filter((o) => g.confiavel(o.chao)).map((o) => ({ ...o, p: g.chao(o.chao) })); const it = croquiDaAvaliacao(fa.central, cen, objs); it.push({ id: 'cam' + Date.now(), t: 'texto', x: Math.round(-fa.central.x * 10) / 10, y: Math.round(-fa.central.y * 10) / 10, nome: '📷 ponto da foto', tam: 0.4, daFoto: true }); return it; };
  const cq = dados.croqui || { itens: [] };
  const setCq = (c) => setDados({ croqui: typeof c === 'function' ? c(cq) : c });
  const refazerCroquiFoto = () => setCq({ ...cq, itens: [...(cq.itens || []).filter((i) => !i.daFoto), ...semeado()] });
  useEffect(() => { if (etapa === 'croqui' && !(cq.itens || []).some((i) => i.daFoto) && fotos.some((f) => f.central)) refazerCroquiFoto(); }, [etapa]); // eslint-disable-line
  const faltaTxt = { medida: 'Falta a foto', encaixe: 'Confirme a régua', vistoria: 'Toque onde vai a central' };
  const linhasFoto = linhas.filter((l) => l.foto === ativa), linhasExtra = linhas.filter((l) => l.foto == null);
  const H = F?.H;

  return (
    <div className="aval" onClick={() => menu && setMenu(false)}>
      <div className="aval-top"><b>🛢 Avaliar local da central</b><span className="muted small sub">Engenheiro virtual · NBR 13523 / NPT 28 · {cen.nome}</span>{salvoEm && <span className="salvo" title={nuvem === 'ok' ? 'Salvo neste aparelho e as fotos na nuvem' : 'Salvo neste aparelho'}>{nuvem === 'ok' ? '☁️' : '💾'} salvo {new Date(salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}<button className="menu-btn" onClick={(e) => { e.stopPropagation(); setMenu(!menu); }} title="Opções">⋯</button><button onClick={onClose} title="Fechar (o trabalho fica salvo)">✕</button>
        {menu && <div className="aval-menu" onClick={(e) => e.stopPropagation()}>
          <b>Opções da avaliação</b>
          <button disabled={!fotos.length} onClick={salvarEComecar}>📁 Guardar no histórico e começar outra</button>
          <button disabled={!F} onClick={refazerMedida}>📏 Refazer a medida desta foto</button>
          <button disabled={!F} onClick={() => { setMenu(false); apagarFoto(ativa); }}>🗑 Apagar esta foto</button>
          <button className="perigo" onClick={novaAvaliacao}>↺ Apagar tudo e começar do zero</button>
          <button onClick={() => { setMenu(false); onClose(); }}>✕ Fechar (fica salvo)</button>
        </div>}
      </div>
      <div className="aval-etapas seis">{ETAPAS.map(([k, t], i) => <button key={k} disabled={!pode[k]} className={etapa === k ? 'on' : iE > i ? 'feito' : ''} onClick={() => setEtapa(k)}><b>{i + 1}</b><span>{t}</span></button>)}</div>
      <div className="aval-nav">
        <button disabled={!ant} onClick={() => ant && setEtapa(ant[0])}>← Voltar</button>
        <span>Passo {iE + 1} de {ETAPAS.length}</span>
        {prox ? <button className="primary" disabled={!pode[prox[0]]} onClick={() => setEtapa(prox[0])}>{pode[prox[0]] ? `${prox[1]} →` : faltaTxt[prox[0]]}</button> : <button className="primary" onClick={relatorio}>📄 Relatório</button>}
      </div>
      {etapa === 'croqui' ? <div className="aval-croqui">
        <div className="cq-topo"><b>🗺️ Croqui do terreno (visto de cima)</b><span className="muted small">{pronta ? 'A central e os itens da foto já estão no lugar medido. Desenhe rua, calçada, divisa, pisos, edificações e o bobtail.' : 'Desenhe o terreno. Se fizer a foto, a central entra sozinha no lugar medido.'}</span>{pronta && <button className="link-btn" onClick={refazerCroquiFoto}>↺ Trazer de novo da foto</button>}</div>
        <CroquiEditor croqui={cq} setCroqui={setCq} dados={dados} centralPadrao={{ w: cen.w, h: cen.d, nome: cen.nome, tanque: cen.tanque, qtd: cen.qtd, kit: cen.kit }} aoAbrirFolha={relatorio} rotuloFolha="📄 Relatório com o croqui (PDF)" />
      </div> : <div className="aval-corpo">
        <div className="aval-foto">
          {etapa === 'central' ? <Visor3D cen={cen} /> : <>
            {fotos.length > 0 && <div className="foto-abas">{fotos.map((f, i) => <span key={f.src} className={'aba-foto' + (i === ativa ? ' on' : '')}><button className={i === ativa ? 'on' : ''} onClick={() => setAtiva(i)}>Foto {i + 1}<small>{f.central ? 'pronta' : f.H ? 'medida' : f.analise === 'carregando' ? 'analisando…' : 'falta régua'}</small></button><button className="aba-x" title="Apagar esta foto" onClick={() => apagarFoto(i)}>✕</button></span>)}<label className="foto-add">＋ Foto<input type="file" accept="image/*" onChange={(e) => { addFotos(e.target.files); e.target.value = ''; }} /></label></div>}
            {!F ? (
              <label className="foto-escolher"><span className="fe-ico">📷</span><b>Tirar ou enviar foto do local</b><small>uma foto comum, de pé, mostrando o chão e uma porta, janela ou muro</small><span className="fe-btn">Escolher foto</span><input type="file" accept="image/*" onChange={(e) => addFotos(e.target.files)} /></label>
            ) : (
              <div className="foto-palco" style={{ position: 'relative' }}>
                <div className="zoom-vp" ref={vp}>
                  <div className="zoom-in" style={{ transform: `translate(${z.tx}px, ${z.ty}px) scale(${z.s})` }}>
                    <canvas ref={cv} width={F.w} height={F.h} className="foto-cv aval-cv" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: 'none', cursor: moverFoto && z.s > 1 ? 'grab' : etapa === 'encaixe' ? 'move' : 'crosshair' }} />
                  </div>
                  <div className="zoom-ctl" onPointerDown={(e) => e.stopPropagation()}>
                    <button title="Ampliar" onClick={() => zoomEm(z.s * 1.5)}>＋</button>
                    <button title="Reduzir" disabled={z.s <= 1} onClick={() => zoomEm(z.s / 1.5)}>－</button>
                    {z.s > 1 && <button title="Foto inteira" onClick={() => { setZ({ s: 1, tx: 0, ty: 0 }); setMoverFoto(false); }}>⤢</button>}
                    {z.s > 1 && <button title="Arrastar a foto" className={moverFoto ? 'on' : ''} onClick={() => setMoverFoto(!moverFoto)}>✋</button>}
                    {etapa === 'medida' && (F.refUsada || ref) && <button title="Ampliar na régua" className="txt" onClick={zoomRegua}>🔍 Régua</button>}
                  </div>
                  <canvas ref={lupaCv} className="lupa" />
                  {z.s > 1 && <div className="zoom-info">{Math.round(z.s * 100)}%{moverFoto ? ' · arraste para mover a foto' : ' · ✋ para mover'}</div>}
                </div>
                {F.analise === 'carregando' && etapa === 'medida' && <div className="analisando"><div className="spin" />🤖 Analisando a foto: procurando porta, janela, muro e o horizonte…</div>}
                {etapa === 'encaixe' && !F.central && <div className="dica-foto">👆 Toque no chão onde a central vai ficar</div>}
              </div>
            )}
          </>}
        </div>
        <div className="aval-lado">
          {etapa === 'central' && (
            <div className="card"><h3>1 · Monte a central</h3>
              {(restaurado || fotos.length > 0) && <div className="restaurado">📂 {restaurado && restaurado !== true ? `Avaliação de ${new Date(restaurado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} aberta de onde você parou.` : 'Avaliação em andamento.'}<button className="link-btn" onClick={novaAvaliacao}>Começar uma nova</button></div>}
              <p className="sug">Escolha o kit. O app calcula o tamanho pelo projeto padrão Consigaz e usa essa medida na foto.</p>
              <div className="cen-kit"><EscolhaCentral c={kit} set={(p) => setKit((k) => ({ ...k, ...p }))} opcaoPecas={false} /></div>
              <div className="cen-resumo">
                <div><span>Central</span><b>{cen.nome}</b></div>
                <div><span>{cen.abrigo ? 'Abrigo (externo)' : 'Área total (base)'}</span><b>{fmt(cen.w)} × {fmt(cen.d)} m · altura {fmt(cen.h)} m</b></div>
                <div><span>Vaporização × consumo</span><b className={consumoKgh > cen.cap ? 'no' : 'ok2'}>{fmt(cen.cap, 1)} × {fmt(consumoKgh)} kg/h {consumoKgh > cen.cap ? '✗' : '✓'}</b></div>
              </div>
              {consumoKgh > cen.cap && <div className="mp-te">A central vaporiza menos que o consumo do projeto. Aumente os recipientes ou inclua vaporizador.</div>}
              {!cen.abrigo && <div className="mp-te">Tanque estacionário: os afastamentos da NBR 13523 variam com a capacidade. A análise usa o padrão AF33; confirme com o engenheiro.</div>}
              <button className="primary wide" onClick={() => setEtapa(fotos.length ? 'medida' : 'foto')}>Próximo: foto do local →</button>
              {(dados.avaliacoes || []).some((a) => a.snap || a.meta) && <div className="mt"><Recolhivel titulo={`📁 Avaliações guardadas (${dados.avaliacoes.length})`}>{dados.avaliacoes.map((a, i) => <div key={i} className="hist">{a.thumb && <img src={a.thumb} alt="" />}<div><b>{a.central}</b><small>{new Date(a.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {ST[a.status]?.t}</small></div>{(a.snap || a.meta) && <button onClick={() => abrirArquivada(a)}>Abrir</button>}</div>)}</Recolhivel></div>}
            </div>
          )}
          {etapa === 'foto' && (
            <div className="card"><h3>2 · Foto do local</h3>
              <label className="primary wide foto-btn">📷 Tirar ou enviar foto<input type="file" accept="image/*" onChange={(e) => { addFotos(e.target.files); e.target.value = ''; }} /></label>
              <h4 className="mt">Para a medida sair certa</h4>
              <div className="dicas"><div>✅ Mostre o <b>chão</b> onde a central vai ficar</div><div>✅ Inclua uma <b>porta, janela ou muro</b> (é a régua da IA)</div><div>✅ Foto de pé, celular reto, a uns 5 a 10 passos</div></div>
              <div className="ex2"><div className="bom">✓ chão + porta aparecendo</div><div className="ruim">✗ só parede, sem chão</div></div>
            </div>
          )}
          {etapa === 'medida' && F && (
            <div className="card"><h3>3 · Medida automática</h3>
              {F.analise === 'carregando' && <p className="sug">🤖 Analisando a foto (uns 20 segundos)…</p>}
              {H ? (<>
                <div className="ok-box">✓ Régua: <b>{F.refNome}</b> · câmera a ≈ {fmt(H, 2)} m do chão</div>
                {(H < 0.8 || H > 2.6) && <div className="mp-te">A altura da câmera ficou estranha ({fmt(H, 2)} m). Normalmente é entre 1,2 e 1,8 m: confira a régua (verde) e a linha do horizonte (azul).</div>}
                <p className="sug">Pronto: a escala está calculada. Se quiser, arraste as bolinhas verdes (base e topo da régua) ou a linha azul para ajustar.</p>
                {!F.refChao && <button className="wide" onClick={() => { setMarcar({ chao: true }); setOutraAlt(''); }}>📏 Conferir com uma medida no chão (trena ou base do muro) — deixa a escala mais firme</button>}
                {F.focoExif ? <p className="muted small">📷 Lente da foto lida do arquivo: perspectiva ajustada.</p> : F.refChao && F.refUsada ? <p className="muted small">📷 Lente ajustada pelas duas medidas (em pé e no chão).</p> : null}
                <div className="row-btns"><button onClick={() => setF((f) => ({ ...f, H: null, refUsada: null, refNome: null, refChao: null }))}>Trocar régua</button><button className="primary" onClick={() => setEtapa('encaixe')}>Encaixar a central →</button></div>
              </>) : marcar?.chao ? (<>
                <p className="sug">Toque nas <b>duas pontas de uma medida no chão</b>: a trena esticada, ou o pé do muro/parede que você mediu.</p>
                <label>Comprimento real (m)<input inputMode="decimal" value={outraAlt} onChange={(e) => setOutraAlt(e.target.value)} placeholder="ex.: 3,00" /></label>
                <div className="row-btns"><button onClick={() => setMarcar(null)}>Cancelar</button><button className="primary" disabled={!(marcar.base && marcar.topo && num(outraAlt) > 0)} onClick={() => confirmarChao(marcar.base, marcar.topo, num(outraAlt))}>Usar esta medida</button></div>
                <p className="muted small">{!marcar.base ? '1º toque: uma ponta' : !marcar.topo ? '2º toque: a outra ponta' : '✓ pontas marcadas (arraste para ajustar)'}</p>
              </>) : marcar ? (<>
                <p className="sug">Toque na <b>base</b> (no chão) e depois no <b>topo</b> de algo que você saiba a altura.</p>
                <button className="link-btn" onClick={() => { setMarcar({ chao: true }); setOutraAlt(''); }}>📏 Prefiro uma medida no chão (trena ou base do muro)</button>
                <div className="tipos-regua">{ORDEM_REGUA.map((k) => <button key={k} className={marcar.tipo === k ? 'on' : ''} onClick={() => { setMarcar({ ...marcar, tipo: k }); setOutraAlt(String(REGUAS[k].altura).replace('.', ',')); }}>{REGUAS[k].nome.split(' (')[0]}</button>)}</div>
                <label>Altura real (m)<input inputMode="decimal" value={outraAlt} onChange={(e) => setOutraAlt(e.target.value)} placeholder="ex.: 2,10" /></label>
                <div className="row-btns"><button onClick={() => setMarcar(null)}>Cancelar</button><button className="primary" disabled={!(marcar.base && marcar.topo && num(outraAlt) > 0)} onClick={() => confirmarRegua({ tipo: marcar.tipo || 'outro', rotulo: REGUAS[marcar.tipo || 'outro'].nome.split(' (')[0], base: marcar.base, topo: marcar.topo }, num(outraAlt))}>Usar esta medida</button></div>
                <p className="muted small">{!marcar.base ? '1º toque: base' : !marcar.topo ? '2º toque: topo' : '✓ base e topo marcados'}</p>
              </>) : ref ? (<>
                <div className="ia-box">🤖 Achei {['porta', 'janela', 'pessoa'].includes(ref.tipo) ? 'uma' : 'um'} <b>{ref.rotulo}</b> e vou usar como régua.</div>
                <h4>{REGUAS[ref.tipo]?.nome.split(' (')[0]} padrão de {fmt(ref.altura)} m de altura?</h4>
                <button className="primary wide" onClick={() => confirmarRegua(ref, ref.altura)}>✓ Sim, {fmt(ref.altura)} m</button>
                <div className="linha-alt"><input inputMode="decimal" placeholder="Não, mede… (m)" value={outraAlt} onChange={(e) => setOutraAlt(e.target.value)} /><button disabled={!(num(outraAlt) > 0)} onClick={() => confirmarRegua(ref, num(outraAlt))}>Usar</button></div>
                {F.refs.length > 1 && <><p className="muted small mt">Ou usar outro objeto que a IA achou:</p><div className="tipos-regua">{F.refs.map((r, i) => <button key={i} className={i === F.refSel ? 'on' : ''} onClick={() => setF((f) => ({ ...f, refSel: i }))}>{r.rotulo}</button>)}</div></>}
                <button className="link-btn" onClick={() => { setMarcar({ tipo: 'porta' }); setOutraAlt('2,10'); }}>✋ Marcar outro objeto à mão</button>
                <button className="link-btn" onClick={() => { setMarcar({ chao: true }); setOutraAlt(''); }}>📏 Usar uma medida no chão (trena ou base do muro)</button>
              </>) : F.analise !== 'carregando' && (<>
                <div className="mp-te">{F.analise === 'erro' ? `Não consegui analisar a foto agora (${F.erroIA}). ` : 'Não achei porta, janela nem muro nesta foto. '}Marque à mão: toque na base e no topo de algo que você saiba a altura (ou meça com trena).</div>
                <div className="row-btns"><button onClick={() => analisar(ativa, F)}>Tentar a IA de novo</button><button className="primary" onClick={() => { setMarcar({ tipo: 'porta' }); setOutraAlt('2,10'); }}>✋ Marcar à mão</button></div>
              </>)}
              {F.erroRegua && <div className="mp-te">{F.erroRegua}</div>}
              <p className="muted small mt">A linha azul é o horizonte (altura dos olhos de quem tirou a foto). Se ela estiver fora do lugar, arraste.</p>
            </div>
          )}
          {etapa === 'encaixe' && F && (
            <div className="card"><h3>4 · Encaixe a central</h3>
              {!F.central ? <p className="sug"><b>Toque no chão</b> onde a central vai ficar. Ela aparece no tamanho real, já com as zonas de <b style={{ color: '#d97706' }}>1,5 m</b> e <b style={{ color: '#dc2626' }}>3,0 m</b> no piso.</p>
                : <p className="sug">☝️ <b>Um dedo</b>: arraste a central pelo chão (a grade mostra 1 m). ✌️ <b>Dois dedos</b>: gire.</p>}
              {F.central && <div className="row-btns tres"><button onClick={() => girar(-5)}>↺ 5°</button><button onClick={() => girar(5)}>↻ 5°</button><button onClick={() => girar(90)}>⟳ 90°</button></div>}
              {F.central && (parede ? <div className="dica-parede">🧱 Toque em <b>dois pontos onde a parede encosta no chão</b>{parede.a ? ' — agora o segundo ponto' : ''}. <button className="link-btn" onClick={() => setParede(null)}>Cancelar</button></div>
                : <button className="wide" onClick={() => setParede({})}>🧱 Encostar na parede</button>)}
              <div className="cen-resumo">
                <div><span>Central</span><b>{cen.nome} · {fmt(cen.w)} × {fmt(cen.d)} m</b></div>
                <div><span>Régua</span><b>{F.refNome}</b></div>
                <div><span>Precisão estimada</span><b>{F.refChao && (F.refUsada || F.focoExif) ? '±5%' : F.refChao || F.focoExif ? '±8%' : '±10 a 15%'}</b></div>
              </div>
              <button className="primary wide" disabled={!F.central} onClick={() => setEtapa('vistoria')}>Fazer a vistoria →</button>
            </div>
          )}
          {etapa === 'vistoria' && (<>
            <div className="card" style={{ border: `2px solid ${ST[pf.status].b}`, background: ST[pf.status].bg }}><div style={{ fontSize: 19, fontWeight: 800, color: ST[pf.status].c }}>{ST[pf.status].t}</div>
              <div className="sug">{linhas.filter((l) => l.ok === false).length} não atende · {linhas.filter((l) => l.conferir || l.ok == null).length} conferir com trena · {linhas.filter((l) => l.ok && !l.conferir).length} atende</div></div>
            <div className="card"><h3>📏 Cotas na foto</h3>
              <div className="row-btns tres">
                <button className={modoCota ? 'on' : ''} onClick={() => { setModoCota(!modoCota); setNovaCota(null); }}>{modoCota ? '✓ Editando' : '✏️ Editar cotas'}</button>
                <button disabled={!modoCota} className={novaCota?.t === 'p' ? 'on' : ''} onClick={() => setNovaCota({ t: 'p' })}>＋ Medida</button>
                <button disabled={!modoCota} className={novaCota?.t === 'h' ? 'on' : ''} onClick={() => setNovaCota({ t: 'h' })}>＋ Altura</button>
              </div>
              <p className="muted small">{novaCota ? (novaCota.t === 'h' ? (novaCota.a ? 'Agora toque no topo (o ponto mais alto).' : 'Toque na base, no chão.') : novaCota.a ? 'Agora toque no outro ponto, no chão.' : 'Toque no primeiro ponto, no chão.') : modoCota ? 'Arraste as bolinhas das pontas: o valor muda na hora.' : 'Vermelho = medidas da central · laranja = afastamentos. As regras ficam na lista abaixo.'}</p>
              {F && F.central && <div className="itens">{cotasDe(F, cen, linhas, ativa).map((q) => (
                <div key={q.key} className={'item' + (cotaSel === q.key ? ' sel' : '')} onClick={() => { setCotaSel(q.key); setModoCota(true); }}>
                  <span className="num" style={{ background: COR_COTA[q.cor] }}>{q.t === 'h' ? '↕' : '↔'}</span>
                  <span className="nome">{q.nome}{(F.cotas || []).some((x) => x.key === q.key) && <small>ajustada à mão</small>}</span>
                  <span className="dist">{fmt(valorCota(q))} m</span>
                  {cotaSel === q.key && <button className="x" title="Tirar esta cota" onClick={(e) => { e.stopPropagation(); setF((f) => ({ ...f, cotas: (f.cotas || []).filter((x) => x.key !== q.key), cotasOcultas: q.key.startsWith('m') ? f.cotasOcultas : [...(f.cotasOcultas || []), q.key] })); setCotaSel(null); }}>🗑</button>}
                </div>))}</div>}
              {F && ((F.cotas || []).length > 0 || (F.cotasOcultas || []).length > 0) && <button className="link-btn" onClick={() => setF((f) => ({ ...f, cotas: [], cotasOcultas: [] }))}>↺ Voltar às cotas automáticas</button>}
            </div>
            {F?.iaObs && <Recolhivel titulo="🤖 O que a IA viu na foto"><p className="sug">{F.iaObs}</p></Recolhivel>}
            <div className="card"><h3>Itens ao redor {fotos.length > 1 ? `(foto ${ativa + 1})` : ''}</h3>
              {novoObj && (
                <div className="novo-obj"><b>O que é este objeto?</b>
                  <div className="tipos">{Object.entries(TIPOS_OBJ).filter(([k]) => !['passeio', 'outra_central'].includes(k)).map(([k, t]) => <button key={k} onClick={() => { const id = 'm' + Date.now(); setF((f) => ({ ...f, objetos: [...f.objetos, { id, tipo: k, chao: novoObj.chao }] })); setNovoObj(null); setSelObj(id); }}>{t.nome.split(' (')[0]} <small>{fmt(t.req, 1)} m</small></button>)}</div>
                  <button className="link-btn" onClick={() => setNovoObj(null)}>Cancelar</button></div>
              )}
              <div className="itens">{linhasFoto.map((l) => { const [st, cor] = statusL(l), o = F.objetos.find((x) => x.id === l.oid); return (
                <div key={l.id} className={'item' + (selObj === l.oid ? ' sel' : '')} onClick={() => setSelObj(l.oid)}>
                  <span className="num" style={{ background: cor }}>{numDe(ativa, l.oid)}</span>
                  <span className="nome">{selObj === l.oid && o ? <select value={o.tipo} onClick={(e) => e.stopPropagation()} onChange={(e) => setF((f) => ({ ...f, objetos: f.objetos.map((x) => (x.id === o.id ? { ...x, tipo: e.target.value, rotulo: '' } : x)) }))}>{Object.entries(TIPOS_OBJ).map(([k, t]) => <option key={k} value={k}>{t.nome}</option>)}</select> : l.nome.split(' (')[0]}<small>mín. {fmt(l.req, 1)} m</small></span>
                  <span className="dist">{l.ok == null ? '—' : `${fmt(l.d)} m`}</span>
                  <span className="pill" style={{ background: cor }}>{st}</span>
                  {selObj === l.oid && <button className="x" onClick={(e) => { e.stopPropagation(); setF((f) => ({ ...f, objetos: f.objetos.filter((x) => x.id !== l.oid) })); setSelObj(null); }}>🗑</button>}
                </div>); })}
                {linhasExtra.map((l) => { const [st, cor] = statusL(l); return <div key={l.id} className="item"><span className="num" style={{ background: cor }}>{linhas.indexOf(l) + 1}</span><span className="nome">{l.nome}<small>mín. {fmt(l.req, 1)} m</small></span><span className="dist">{fmt(l.d)} m</span><span className="pill" style={{ background: cor }}>{st}</span></div>; })}
                {!linhas.length && <p className="sug">{F?.analise === 'carregando' ? '🤖 A IA ainda está analisando…' : 'Nenhum item marcado.'}</p>}
              </div>
              <p className="muted small mt">Toque na foto para marcar algo que a IA não viu. Toque num item para trocar o tipo, arrastar ou excluir. “Conferir” = perto do limite (ex.: 2,8 a 3,2 m para mínimo de 3 m).</p>
            </div>
            <Recolhivel titulo={`❓ Perguntas e confirmações${fotos.some((f) => (f.iaPerg || []).length) ? ` (${[...new Set(fotos.flatMap((f) => f.iaPerg || []))].length} da IA)` : ''}`}>
              {[...new Set(fotos.flatMap((f) => f.iaPerg || []))].map((q, i) => (
                <div key={i} className="aval-perg"><div className="perg">🤖 {q}</div>
                  <textarea rows={2} placeholder="Sua resposta" value={(check.respIA || {})[q] || ''} onChange={(e) => setCheck({ ...check, respIA: { ...(check.respIA || {}), [q]: e.target.value } })} /></div>
              ))}
              <label>Rede elétrica aérea próxima?<select value={check.rede} onChange={(e) => setCheck({ ...check, rede: e.target.value })}><option value="nao">Não há</option>{REDE_ELETRICA.map(([k, t, d]) => <option key={k} value={k}>{t} (mín. {fmt(d, 1)} m)</option>)}</select></label>
              {check.rede !== 'nao' && <label>Distância horizontal até a rede (m)<input inputMode="decimal" value={check.redeDist || ''} onChange={(e) => setCheck({ ...check, redeDist: e.target.value })} /></label>}
              <label>Distância até o passeio público (m) — em branco se longe<input inputMode="decimal" value={check.passeio || ''} onChange={(e) => setCheck({ ...check, passeio: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={check.passeioParede} onChange={(e) => setCheck({ ...check, passeioParede: e.target.checked })} /> Há muro/parede entre a central e o passeio</label>
              <label>Outra central de GLP a menos de 7,5 m? Distância (m)<input inputMode="decimal" value={check.outraCentral || ''} onChange={(e) => setCheck({ ...check, outraCentral: e.target.value })} /></label>
              <label>Entrada de subsolo/garagem fora da foto?<select value={check.garagem} onChange={(e) => setCheck({ ...check, garagem: e.target.value })}><option value="nao">Não</option><option value="sim">Sim</option></select></label>
              {check.garagem === 'sim' && <label>Distância (m)<input inputMode="decimal" value={check.garagemDist || ''} onChange={(e) => setCheck({ ...check, garagemDist: e.target.value })} /></label>}
              <label>Piso firme e nivelado?<select value={check.piso || 'sim'} onChange={(e) => setCheck({ ...check, piso: e.target.value })}><option value="sim">Sim</option><option value="nao">Não (prever base de concreto)</option></select></label>
              <label>O caminhão para perto e a mangueira passa só por área externa?<select value={check.mangueiraInterna} onChange={(e) => setCheck({ ...check, mangueiraInterna: e.target.value })}><option value="nao">Sim, só área externa</option><option value="sim">Não — passaria por dentro de edificação</option></select></label>
            </Recolhivel>
            <div className="card"><h3>🔎 Soluções (pente fino)</h3>
              {!pf.sol.length && <p className="sug">Nenhum ajuste necessário.</p>}
              {pf.sol.filter((s) => s.tipo === 'mover').map((s, i) => <div key={i} className="sol"><b>📍 {s.texto}</b><button className="primary" onClick={() => { aplicarMover(s); setAtiva(s.foto); }}>Aplicar</button></div>)}
              {pf.sol.filter((s) => s.tipo === 'item').map((s) => <div key={s.id} className="sol"><b>{linhas.findIndex((l) => l.id === s.id) + 1}. {s.nome.split(' (')[0]}</b>{s.ops.length ? <ul>{s.ops.map((o, i) => <li key={i}>{o.t}</li>)}</ul> : <span className="no"> sem ajuste possível neste ponto</span>}</div>)}
              {pf.status === 'nao' && <div className="mp-te">Plano B: <b>buscar outro local</b> e repetir a avaliação.</div>}
            </div>
            <div className="card"><h3>🤖 Engenheiro virtual</h3>
              <button className="wide" disabled={ia.carregando} onClick={pedirParecer}>{ia.carregando === 'parecer' ? 'Analisando…' : 'Pedir parecer completo da IA'}</button>
              {ia.erro && <div className="mp-te">{ia.erro}</div>}
              {parecer && <Recolhivel titulo={parecer.resumo?.slice(0, 90) + (parecer.resumo?.length > 90 ? '…' : '')}><p className="sug"><b>{parecer.resumo}</b></p>{(parecer.solucoes || []).map((x, i) => <p key={i} className="sug">• {x}</p>)}{(parecer.alertas || []).map((x, i) => <p key={'a' + i} className="no">⚠ {x}</p>)}</Recolhivel>}
            </div>
            {f0 && <div className="card"><h3>📐 Croqui cotado</h3><div className="mp-seg"><button className={vista === 'planta' ? 'on' : ''} onClick={() => setVista('planta')}>Planta</button><button className={vista === 'iso' ? 'on' : ''} onClick={() => setVista('iso')}>Isométrico</button></div>
              <div className="croqui" dangerouslySetInnerHTML={{ __html: vista === 'planta' ? croquiPlanta(f0, cen, linhas, fi0) : croquiIso(f0, cen, linhas, fi0) }} /></div>}
            <div className="card aprov-cen"><h3>✅ Aprovação</h3>
              <div className="ap-passos"><span className={parecer ? 'ok' : 'at'}>{parecer ? '✓' : '1'} IA revisou</span><span className={aprov ? 'ok' : parecer ? 'at' : ''}>{aprov ? '✓' : '2'} Consultor aprova</span><span className={aprov ? 'ok' : ''}>{aprov ? '✓' : '3'} Finalizado</span></div>
              {!parecer && <p className="muted small">Primeiro peça o parecer da IA (Engenheiro virtual, acima).</p>}
              {aprov ? <p className="sug">Aprovado por <b>{aprov.por || 'consultor'}</b> em {new Date(aprov.data).toLocaleString('pt-BR')}. <button className="link-btn" onClick={() => setAprov(null)}>desfazer</button></p>
                : <button className="primary wide" onClick={() => { if (!parecer && !confirm('A IA ainda não revisou. Aprovar mesmo assim?')) return; if (pf.status === 'nao' && !confirm('A avaliação tem itens que NÃO ATENDEM. Aprovar mesmo assim (responsabilidade do consultor)?')) return; setAprov({ por: dados.consultor || '', data: new Date().toISOString(), status: pf.status }); }}>✓ Aprovar e finalizar</button>}
              {onIniciarIso && <button className="wide" onClick={() => onIniciarIso(kit)}>✏️ Iniciar isométrico desta análise</button>}
              <p className="muted small">O isométrico recebe só o desenho (a central escolhida). O relatório final junta foto, cotas, análise e isométrico.</p>
            </div>
            <button className="primary wide" onClick={relatorio}>📄 Baixar relatório em PDF (e salvar no projeto)</button>
            {(dados.avaliacoes || []).length > 0 && <Recolhivel titulo={`Histórico deste projeto (${dados.avaliacoes.length})`}>{dados.avaliacoes.map((a, i) => <div key={i} className="hist">{a.thumb && <img src={a.thumb} alt="" />}<div><b>{a.central}</b><small>{new Date(a.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {ST[a.status]?.t}</small></div>{(a.snap || a.meta) && <button onClick={() => abrirArquivada(a)}>Abrir</button>}</div>)}</Recolhivel>}
          </>)}
        </div>
      </div>}
      {(cq.itens || []).length > 0 && <div style={{ position: 'absolute', left: -99999, top: 0, width: 1400 }} aria-hidden="true"><CroquiFolha ref={folhaCq} croqui={cq} dados={dados} /></div>}
    </div>
  );
}
