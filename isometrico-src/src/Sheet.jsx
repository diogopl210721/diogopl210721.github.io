import { hashModelo } from './geometry.js';
import React, { forwardRef, useRef, useLayoutEffect, useState } from 'react';
import { DIRS as DIRS3, suportesSeg, infoMedidores, zonasPressao, regulaPonto, descOf, conectoresFaltando, teRoscaCentral, layout, layout3, segLen, segDir, fmtM, C30, proj as proj3, pontosCentrais, origemCentral, registrarExtCentral } from './geometry.js';
import { ehTransicao, rotuloTubo, NOME_CURTO } from './rules.js';
import { corRegulador, entradaAparelho, DefsPecas, Adaptador, Tubo, Anel, Cotovelo, Te, Luva, Plugue, Valvula, Flexivel, pj, APARELHOS, EQUIPAMENTOS, Recipiente, TANQUES, Filtro, Vaporizador, Pigtail, Manometro, Cantoneira, Extintor, FiltroVaso, ByPass, PitStop, Bloqueador, COR_TUBO, NOME_COR } from './Pecas3D.jsx';
import { LOGO, LOGO_W, LOGO_H } from './logo.js';
import { montarCentral } from './centralPecas.js';
import { registrarMontarCentral, tituloGrupo } from './geometry.js';
import { FAMILIAS, diamLabel, COR_PRESSAO } from './rules.js';

// Folha A.INS.004 V3 — viewBox 1400 x 990 (A4 paisagem)
export const SHEET_W = 1400, SHEET_H = 990;
const GX0 = 24, GY0 = 22, GX1 = 984, GY1 = 968; // área de desenho
const TX0 = 984, TX1 = 1386;
const YELLOW = '#f2e600', YELLOW_EDGE = '#b9a900', GREEN = '#3b5a12', RED = '#e30613';

export function IsoGrid({ x0, y0, x1, y1, s = 15, stroke = '#c9c9c9', offX = 0, offY = 0 }) {
  const lines = [];
  const dx = s * C30;
  const kx0 = Math.floor((x0 - offX) / dx), kx1 = Math.ceil((x1 - offX) / dx);
  for (let k = kx0; k <= kx1; k++) {
    const x = offX + k * dx;
    lines.push(`M${x.toFixed(1)} ${y0}V${y1}`);
  }
  const t = 1 / Math.sqrt(3);
  const W = x1 - x0;
  // y = (x-offX)*t + offY + c ; c múltiplos de s
  const cMin = y0 - (x1 - offX) * t - offY, cMax = y1 - (x0 - offX) * t - offY;
  for (let c = Math.floor(cMin / s) * s; c <= cMax; c += s) {
    const ya = (x0 - offX) * t + offY + c, yb = (x1 - offX) * t + offY + c;
    lines.push(`M${x0} ${ya.toFixed(1)}L${x1} ${yb.toFixed(1)}`);
  }
  const cMin2 = y0 + (x0 - offX) * t - offY, cMax2 = y1 + (x1 - offX) * t - offY;
  for (let c = Math.floor(cMin2 / s) * s; c <= cMax2; c += s) {
    const ya = -(x0 - offX) * t + offY + c, yb = -(x1 - offX) * t + offY + c;
    lines.push(`M${x0} ${ya.toFixed(1)}L${x1} ${yb.toFixed(1)}`);
  }
  void W;
  return <path d={lines.join('')} stroke={stroke} strokeWidth="0.6" fill="none" />;
}

function wrap(text, max = 22) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      if ((line + ' ' + w).trim().length > max && line) { out.push(line); line = w; }
      else line = (line + ' ' + w).trim();
    }
    out.push(line);
  }
  return out;
}

// Desenha a rede (usada na folha e no editor). T = função vis->tela.
// espessura do tubo no desenho proporcional ao diâmetro (1" / 32 mm = 1,0)
export function fatorDiam(d) {
  if (d == null) return 1;
  const t = String(d).replace('"', '').trim();
  let pol;
  if (/^[\d.]+$/.test(t) && Number(t) > 6) pol = Number(t) / 30; // mm
  else { const m = t.match(/^(?:(\d+)\s+)?(\d+)(?:\/(\d+))?$/); pol = m ? (m[3] ? (Number(m[1] || 0) + Number(m[2]) / Number(m[3])) : Number(m[2])) : 1; }
  return Math.max(0.6, Math.min(1.9, 0.45 + 0.55 * pol));
}
export function Rede({ model: model0, pontos, pos, T, sel, fontScale = 1, mostrarNotas = true, stroke = 5, familia = 'multicamada', relevo = true, espacamento = 1, suportes = false, projDiam, pressao, mostrarPressao = true, mostrarBitola = true }) {
  // ponta com lista de peças montada à mão (n.cadeia): desenha as peças na ordem da lista
  const model = (() => {
    const g0 = {}; for (const x of Object.values(model0.segs)) { g0[x.a] = (g0[x.a] || 0) + 1; g0[x.b] = (g0[x.b] || 0) + 1; }
    let mud = false; const nodes = {};
    for (const [id, n] of Object.entries(model0.nodes)) { if (n.cadeia && g0[id] === 1) { mud = true; nodes[id] = { p: n.p, nota: n.nota, notaPos: n.notaPos, tipo: 'livre', _cadeia: n.cadeia, _ap: n.aparelho, apNome: n.apNome, bocas: n.bocas, dupla: n.dupla }; } else nodes[id] = n; }
    return mud ? { ...model0, nodes } : model0;
  })();
  const ZP = zonasPressao(model0, { pressao });
  const etiquetasPonto = [];
  // etiquetas que o consultor pode arrastar (deslocamento em pixels guardado em model.labOff)
  const LO = model0.labOff || {};
  const arr = (key, el) => { const o = LO[key]; return <g key={'ar' + key} data-arrastar={key} transform={o ? `translate(${o[0]} ${o[1]})` : undefined} style={{ cursor: 'move' }}>{el}</g>; };
  if (pontos && pontos.length > 1) for (const r of pontos) {
    const ss = Object.values(model0.segs).filter((x) => (x.rede || 'r1') === r.id); if (!ss.length) continue;
    const g0 = {}; for (const x of ss) { g0[x.a] = (g0[x.a] || 0) + 1; g0[x.b] = (g0[x.b] || 0) + 1; }
    const cen = Object.values(model0.centrais || {}).find((c) => g0[c.node]);
    const nid = cen ? cen.node : ss[0].a; if (!pos[nid]) continue;
    const [x, y] = T(pos[nid]), txt = r.nome.toUpperCase(), fsz = 12 * fontScale, w = txt.length * fsz * 0.62 + 26 * fontScale;
    const dir = x - 18 * fontScale - w < 60 ? 1 : -1, lx = x + dir * 18 * fontScale, x0 = dir > 0 ? lx : lx - w;
    etiquetasPonto.push(arr('pt' + r.id, <g key={'pt' + r.id}><line x1={x} y1={y} x2={lx} y2={y - 30 * fontScale} stroke={r.cor} strokeWidth={1.6 * fontScale} /><rect x={x0} y={y - 42 * fontScale} width={w} height={22 * fontScale} rx={11 * fontScale} fill={r.cor} /><circle cx={x0 + 11 * fontScale} cy={y - 31 * fontScale} r={4 * fontScale} fill="#fff" /><text x={x0 + 20 * fontScale} y={y - 27 * fontScale} fontSize={fsz} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#fff">{txt}</text></g>));
  }
  const medidorInfo = infoMedidores(model0, { pressao });
  const segs = Object.values(model.segs);
  const deg = {};
  for (const s of segs) { deg[s.a] = (deg[s.a] || 0) + 1; deg[s.b] = (deg[s.b] || 0) + 1; }
  const P = (id) => T(pos[id]);
  const fs = 11 * fontScale;
  const els = [];
  const ocupado = []; // caixas de texto já colocadas (cotas desviam delas)

  const r = stroke * 0.46; // raio do tubo na tela (referência ~ 1")
  const r0 = r;
  const dS = (x) => x.d ?? projDiam;
  const rSeg = (x) => r * fatorDiam(dS(x));
  const matDe = (f) => (f === 'liquida' ? 'laranja' : f === 'cobre' ? 'cobre' : f === 'pead' ? 'preto' : f === 'multicamada' ? 'latao' : 'ferro');
  const famS = (x) => x.f || familia;
  const inc = {};
  for (const s of segs) { (inc[s.a] = inc[s.a] || []).push(s); (inc[s.b] = inc[s.b] || []).push(s); }
  const saida = (id, s) => { const d = segDir(model, s); return s.a === id ? d : d.map((v) => -v); };
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  // o que cada nó recebe
  const pecaNo = {};
  for (const id of Object.keys(model.nodes)) {
    const n = model.nodes[id];
    const lst = inc[id] || [];
    if (!lst.length) continue;
    const novos = lst.filter((x) => !x.existente);
    if (n.tipo === 'equipamento') { pecaNo[id] = { k: 'equip', corte: lst.length === 2 ? 0 : r * 2.5 }; continue; }
    if (!novos.length) continue;
    if (lst.length === 1) {
      const d = saida(id, lst[0]).map((v) => -v);
      if (n.tipo === 'ponto') pecaNo[id] = { k: 'ponto', d, corte: r * 0.2 };
      else if (n.tipo === 'valvula') pecaNo[id] = { k: 'valvFim', d };
      else if (n.tipo === 'tampao') pecaNo[id] = { k: 'tampao', d };
      continue;
    }
    if (n.tipo === 'valvula' && lst.length === 2) { pecaNo[id] = { k: 'valv', d: segDir(model, lst[0]) }; continue; }
    if (n.tipo === 'ponto' && lst.length === 2) {
      // ponto no meio da rede: tê na linha e a saída (válvula/flexível) no ramal livre
      const ds2 = lst.map((x) => saida(id, x));
      const reto = dot(ds2[0], ds2[1]) < -0.99;
      let br;
      if (n.saidaDir) br = n.saidaDir;
      else if (reto) { const a = ds2[0]; br = Math.abs(a[2]) > 0.9 ? [1, 0, 0] : [-a[1], a[0], 0]; }
      else br = ds2[0].map((v) => -v);
      pecaNo[id] = { k: 'ponto', d: br, te: reto ? { dm: ds2[0], db: br } : { dm: ds2[0], db: ds2[1] }, corte: r * 2.4, reto };
      continue;
    }
    const ds = lst.map((x) => saida(id, x));
    const fams = lst.map(famS);
    const mista = fams.some((f) => ehTransicao(f, fams[0]));
    const mat = mista ? 'latao' : matDe(fams.find((f, i) => !lst[i].existente) || fams[0]);
    if (lst.length === 2) {
      if (dot(ds[0], ds[1]) < -0.99) {
        if (mista || String(lst[0].d) !== String(lst[1].d) || lst[0].existente !== lst[1].existente) pecaNo[id] = { k: 'luva', d: ds[0], mat, trans: mista };
      } else {
        pecaNo[id] = { k: 'cotovelo', d1: ds[0], d2: ds[1], corte: r * 2.6, mat };
        const rc = Object.values(n.trocas || {}).map(descOf).find((t) => /COTOVELO.*ROSCA/i.test(t));
        if (rc) { pecaNo[id].rosca = { d: ds[1], femea: /F[ÊE]MEA/i.test(rc) }; pecaNo[id].corteDir = { d: ds[1], c: r * 2.6 + r * 2.8 }; }
      }
      continue;
    }
    // tê: procura o par oposto como eixo principal
    let im = 0, jm = 1, ib = 2;
    outer: for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) if (dot(ds[i], ds[j]) < -0.99) { im = i; jm = j; ib = [0, 1, 2, 3].find((q) => q !== i && q !== j && q < ds.length); break outer; }
    pecaNo[id] = { k: 'te', dm: ds[im], db: ds[ib], corte: r * 3.2, mat: matDe(fams[im]), trans: mista ? ds.filter((_, i) => ehTransicao(fams[i], fams[im])) : [] };
    // tê trocado por um com rosca central: desenha o adaptador no ramal e recua o tubo
    { const rc = Object.values(n.trocas || {}).map(descOf).find((t) => /ROSCA CENTRAL/i.test(t));
      if (rc) { pecaNo[id].rosca = { d: ds[ib], femea: /F[ÊE]MEA/i.test(rc) }; pecaNo[id].corteDir = { d: ds[ib], c: r * 2.6 + r * 2.8 }; } }
  }

  // centrais de GLP (atrás da rede)
  {
    const p3c = layout3(model);
    const kk = Math.hypot(T([1, 0])[0] - T([0, 0])[0], T([1, 0])[1] - T([0, 0])[1]);
    for (const c of Object.values(model.centrais || {})) {
      const origem = origemCentral(c, p3c);
      if (!origem) continue;
      els.push(<Central key={'ct' + c.id} c={c} origem={origem} T={(q) => T(q)} k={kk} fs={fs} sel={sel && sel.tipo === 'central' && sel.id === c.id} labOff={LO} />);
    }
  }
  // tubos
  for (const s of segs) {
    let [x1, y1] = P(s.a), [x2, y2] = P(s.b);
    const isSel = sel && sel.tipo === 'seg' && sel.id === s.id;
    if (isSel) els.push(<line key={'h' + s.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#38bdf8" strokeWidth={stroke + 10} strokeLinecap="round" opacity="0.5" />);
    if (relevo) {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
      const sd = segDir(model, s), mesma = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0.99;
      const cortar = (id, dirSaida) => { const pc = pecaNo[id]; if (!pc) return 0; return pc.corteDir && mesma(pc.corteDir.d, dirSaida) ? pc.corteDir.c : pc.corte || 0; };
      const ca = Math.min(cortar(s.a, sd), L * 0.45), cb = Math.min(cortar(s.b, sd.map((v) => -v)), L * 0.45);
      const pa = !s.existente && pecaNo[s.a] ? 'butt' : s.existente ? 'butt' : 'round', pb = !s.existente && pecaNo[s.b] ? 'butt' : s.existente ? 'butt' : 'round';
      els.push(<Tubo key={s.id} k={s.id} a={[x1 + ux * ca, y1 + uy * ca]} b={[x2 - ux * cb, y2 - uy * cb]} r={rSeg(s)} mat={s.existente ? 'verde' : COR_TUBO[famS(s)] || 'amarelo'} pontas={pa === 'butt' && pb === 'butt' ? 'butt' : 'round'} oculto={s.oculto} />);
      // aço roscado (NPT): a rosca do tubo aparece na entrada de cada conexão
      if (/^aco_npt/.test(famS(s)) && !s.existente && !s.oculto) {
        const rs = rSeg(s);
        for (const [c0, sinal, x0, y0, tem] of [[ca, 1, x1, y1, pecaNo[s.a]], [cb, -1, x2, y2, pecaNo[s.b]]]) {
          if (!tem) continue;
          for (let i = 0; i < 3; i++) { const dd = c0 + rs * (0.35 + i * 0.45); els.push(<Anel key={'ro' + s.id + sinal + i} p={[x0 + sinal * ux * dd, y0 + sinal * uy * dd]} d={sd} r={rs * 1.02} mat="ferro" larg={rs * 0.12} />); }
        }
      }
    } else {
      const [cE, cM] = s.existente ? ['#24380a', GREEN] : [YELLOW_EDGE, YELLOW];
      els.push(<line key={'e' + s.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={cE} strokeWidth={stroke + 1.8} strokeLinecap={s.existente ? 'butt' : 'round'} />);
      els.push(<line key={s.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={cM} strokeWidth={stroke} strokeLinecap={s.existente ? 'butt' : 'round'} />);
    }
  }
  // etiqueta da pressão de cada rede (no primeiro trecho de cada zona)
  if (mostrarPressao) {
    const feitos = new Set();
    const A2 = {};
    for (const sg of segs) { (A2[sg.a] = A2[sg.a] || []).push(sg); (A2[sg.b] = A2[sg.b] || []).push(sg); }
    for (const sg of segs) {
      const z = ZP.zona[sg.id];
      if (!z || sg.existente || sg.f === 'liquida') continue; // rede líquida: sem etiqueta de pressão
      // primeiro trecho da zona: vizinho de nó com outra zona (ou raiz)
      const viz = [...(A2[sg.a] || []), ...(A2[sg.b] || [])].filter((x) => x.id !== sg.id);
      const inicioZona = !viz.length || viz.some((x) => ZP.zona[x.id] !== z) || Object.values(model.centrais || {}).some((c) => c.node === sg.a || c.node === sg.b);
      if (!inicioZona || feitos.has(z + sg.a) || feitos.has(z + sg.b)) continue;
      feitos.add(z + sg.a); feitos.add(z + sg.b);
      const [x1, y1] = P(sg.a), [x2, y2] = P(sg.b);
      const cx = x1 + (x2 - x1) * 0.35, cy = y1 + (y2 - y1) * 0.35 + 16 * fontScale;
      const w = (z.length * 6.2 + 14) * fontScale, h = 15 * fontScale;
      els.push(arr('pz' + sg.id, <g key={'pz' + sg.id}><rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={h / 2} fill={COR_PRESSAO[z] || '#333'} /><text x={cx} y={cy + 3.8 * fontScale} textAnchor="middle" fontSize={10.5 * fontScale} fontWeight="700" fill="#fff" fontFamily="Arial">{z}</text></g>));
    }
  }
  // símbolo de corte nas pontas livres da rede existente
  for (const s of segs) {
    if (!s.existente) continue;
    for (const [end, other] of [[s.a, s.b], [s.b, s.a]]) {
      if (deg[end] !== 1) continue;
      const [ex, ey] = P(end), [ox, oy] = P(other);
      const L = Math.hypot(ex - ox, ey - oy) || 1;
      const ux = (ex - ox) / L, uy = (ey - oy) / L, nx = -uy, ny = ux;
      const k = 7 * fontScale;
      const d = `M${ex - nx * k} ${ey - ny * k} C ${ex - nx * k + ux * k * 1.6} ${ey - ny * k + uy * k * 1.6}, ${ex + ux * k * 1.6} ${ey + uy * k * 1.6}, ${ex} ${ey} S ${ex + nx * k - ux * k * 1.6} ${ey + ny * k - uy * k * 1.6}, ${ex + nx * k} ${ey + ny * k}`;
      els.push(<path key={'brk' + s.id + end} d={d} stroke={GREEN} strokeWidth={stroke * 0.8} fill="none" strokeLinecap="round" />);
    }
  }
  // peças ilustradas (da mais distante para a mais próxima)
  const pontosVermelhos = {};
  if (relevo) {
    const p3 = layout3(model);
    if (suportes) {
      for (const s of segs) {
        const ts = suportesSeg(model, s, espacamento); if (!ts.length) continue;
        const [ax, ay] = P(s.a), [bx, by] = P(s.b);
        const d = segDir(model, s);
        const vertical = Math.abs(d[2]) > 0.5;
        const haste = vertical ? [0, -1, 0] : [0, 0, -1];
        const hp = pj(haste);
        ts.forEach((t, j) => {
          const c = [ax + (bx - ax) * t, ay + (by - ay) * t];
          const marcado = sel?.tipo === 'sup' && sel.id === s.id && sel.j === j;
          els.push(<g key={'sp' + s.id + j} data-sup={`${s.id}|${j}`} style={{ cursor: 'pointer' }}>{marcado && <circle cx={c[0]} cy={c[1]} r={r * 3.2} fill="#e3061322" stroke="#e30613" strokeWidth={r * 0.5} />}<circle cx={c[0]} cy={c[1]} r={r * 2.4} fill="transparent" /><Tubo a={c} b={[c[0] + hp[0] * r * 4.2, c[1] + hp[1] * r * 4.2]} r={r * 0.32} mat="inox" pontas="butt" /><Anel p={c} d={d} r={r * 1.3} mat="inox" larg={r * 0.7} /></g>);
        });
      }
    }
    // peças avulsas do catálogo desenhadas no ponto (n.pecas com desenho)
    for (const [id, n] of Object.entries(model.nodes)) {
      const extras = n._cadeia ? n._cadeia.map((pc) => ({ ...pc, desenho: pc.forma || pc.desenho || 'conexao' })) : (n.pecas || []).filter((pc) => pc.desenho && pc.cod); if (!extras.length || !pos[id]) continue;
      const ls = segs.filter((x) => x.a === id || x.b === id), c0 = P(id);
      const tag = (x, y, txt) => <g key={'tg' + id + txt}><rect x={x} y={y - 8 * fontScale} width={txt.length * 6.2 * fontScale + 8} height={14 * fontScale} rx={3} fill="#fff" stroke="#0f2747" strokeWidth="0.8" /><text x={x + 4} y={y + 2.5 * fontScale} fontSize={10 * fontScale} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#0f2747">{txt}</text></g>;
      if (ls.length === 1 && n.tipo === 'livre') {
        const v0 = segDir(model, ls[0]), d = ls[0].b === id ? v0 : v0.map((q) => -q), q = pj(d);
        let k = 0; const at = (kk) => [c0[0] + q[0] * kk, c0[1] + q[1] * kk];
        let dirAtual = d;
        const G = r * 0.35; // peças rosqueadas uma na outra
        extras.forEach((pc, i) => {
          const f = pc.desenho, qa = pj(dirAtual), atA = (kk) => [c0[0] + qa[0] * kk, c0[1] + qa[1] * kk];
          if (f === 'cotovelo') { const DV = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] }; const nd = DV[pc.dir] && Math.abs(DV[pc.dir][0] * dirAtual[0] + DV[pc.dir][1] * dirAtual[1] + DV[pc.dir][2] * dirAtual[2]) < 0.5 ? DV[pc.dir] : Math.abs(dirAtual[2]) > 0.5 ? [1, 0, 0] : [0, 0, -1]; const pc0 = atA(k + r * 1.2); els.push(<Cotovelo key={'xc' + id + i} p={pc0} d1={dirAtual.map((v) => -v)} d2={nd} r={r} mat="ferro" />); dirAtual = nd; const q2 = pj(nd); c0[0] = pc0[0]; c0[1] = pc0[1]; k = r * 1.4; void q2; return; }
          if (i > 0 && f !== 'flexivel' && f !== 'cotovelo') { els.push(<Tubo key={'xn' + id + i} a={atA(k - r * 0.4)} b={atA(k + G + r * 0.4)} r={r * 0.55} mat="ferro" />); k += G; }
          const L = f === 'regulador' ? r * 9 : f === 'flexivel' ? r * 10 : f === 'tampao' ? r * 2 : f === 'valvula' || f === 'p13' ? r * 6.8 : r * 3.4, cc = atA(k + L / 2);
          if (f === 'valvula') els.push(<Valvula key={'xv' + id + i} p={cc} d={dirAtual} r={r} />);
          else if (f === 'p13') els.push(<Valvula key={'xv' + id + i} p={cc} d={dirAtual} r={r} tipo="p13" />);
          else if (f === 'tampao') els.push(<Plugue key={'xp' + id + i} p={atA(k + r)} d={dirAtual} r={r} />);
          else if (f === 'flexivel') els.push(<Flexivel key={'xf' + id + i} a={atA(k)} b={atA(k + L)} r={r * 0.75} />);
          else if (f === 'regulador') { const E = EQUIPAMENTOS.regulador; els.push(<E.C key={'xr' + id + i} p={cc} s={r * 2.1} d={dirAtual} cor={corRegulador(descOf(pc.cod) || pc.desc)} />); }
          else els.push(<Adaptador key={'xa' + id + i} p={atA(k)} d={dirAtual} r={r} L={r * 3.2} />);
          k += L;
        });
        const fim = [c0[0] + pj(dirAtual)[0] * k, c0[1] + pj(dirAtual)[1] * k];
        const Ap = n._ap && APARELHOS[n._ap];
        if (Ap) { const s0 = r0 * 2.7, e0 = entradaAparelho({ ...n, aparelho: n._ap }, [0, 0], s0); els.push(<g key={'xap' + id} data-ap={id}><Ap.C p={[fim[0] - e0[0], fim[1] - e0[1]]} s={s0} bocas={n.bocas} dupla={n.dupla} nome={n.apNome} /></g>); }
        else if (!n._cadeia) els.push(tag(fim[0] + 8, fim[1] - 10, extras.map((pc) => pc.cod).join(' + ')));
      } else els.push(tag(c0[0] + 10, c0[1] + 16, '+ ' + extras.map((pc) => pc.cod).join(' + ')));
    }
    // conexão trocada à mão no meio da rede: etiqueta com o código escolhido
    for (const [id, n] of Object.entries(model.nodes)) {
      const tr = Object.values(n.trocas || {}).filter((c) => c && c !== '-'); if (!tr.length || !pos[id] || (n.pecas || []).some((x) => x.desenho)) continue;
      const cons = conectoresFaltando(model, id, true).filter((f) => f.ok && f.con).map((f) => f.con); const c0 = P(id), txt = [...tr, ...cons].join(' + ');
      els.push(<g key={'tt' + id}><rect x={c0[0] + 10} y={c0[1] + 8 * fontScale} width={txt.length * 6.2 * fontScale + 8} height={14 * fontScale} rx={3} fill="#fff" stroke="#0f2747" strokeWidth="0.8" /><text x={c0[0] + 14} y={c0[1] + 18.5 * fontScale} fontSize={10 * fontScale} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#0f2747">{txt}</text></g>);
    }
    // trecho que atravessa parede: placa de alvenaria hachurada + furo + etiqueta
    for (const sg of segs) {
      for (const [k, t] of (sg.paredes || []).entries()) {
        const [ax, ay] = P(sg.a), [bx, by] = P(sg.b), c = [ax + (bx - ax) * t, ay + (by - ay) * t];
        const d = segDir(model, sg), vert = Math.abs(d[2]) > 0.5;
        const u = vert ? [1, 0, 0] : [0, 0, 1];
        let v = vert ? [0, 1, 0] : [d[1], -d[0], 0]; const nv = Math.hypot(...v) || 1; v = v.map((q) => q / nv);
        // furo na parede: anel (círculo no plano da parede) com o tubo passando por dentro
        const pu = pj(u), pv = pj(v), pd = pj(d), R0 = r * 3.2;
        const circ = (R, sd = 0) => Array.from({ length: 33 }, (_, i) => { const a2 = (i / 32) * Math.PI * 2; return [c[0] + (pu[0] * Math.cos(a2) + pv[0] * Math.sin(a2)) * R + pd[0] * sd, c[1] + (pu[1] * Math.cos(a2) + pv[1] * Math.sin(a2)) * R + pd[1] * sd]; }).map((q) => q.join(',')).join(' ');
        const pt = (su, sv, sd) => [c[0] + pu[0] * R0 * su + pv[0] * R0 * sv + pd[0] * r * sd, c[1] + pu[1] * R0 * su + pv[1] * R0 * sv + pd[1] * r * sd];
        const idH = `hach${sg.id}${k}`;
        els.push(<g key={'par' + sg.id + k}>
          <defs><pattern id={idH} width={r * 1.1} height={r * 1.1} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2={r * 1.1} stroke="#9a3412" strokeWidth={r * 0.22} /></pattern></defs>
          <polygon points={circ(R0)} fill="#e7c9b0" stroke="#7c2d12" strokeWidth={r * 0.35} />
          <polygon points={circ(R0)} fill={`url(#${idH})`} opacity="0.6" />
          <polygon points={circ(r * 1.45)} fill="#3f2a1d" opacity="0.6" />
          {(() => { const sg2 = pd[1] >= 0 ? 1 : -1; return <line x1={c[0]} y1={c[1]} x2={c[0] + pd[0] * r * 3.6 * sg2} y2={c[1] + pd[1] * r * 3.6 * sg2} stroke="#e8c33a" strokeWidth={r * 2} strokeLinecap="butt" />; })()}
          {sg.paredeLuva && <polygon points={circ(r * 1.6)} fill="none" stroke="#475569" strokeWidth={r * 0.5} />}
        </g>);
        // legenda da parede: arrastável; afastada do furo, ganha seta apontando para ele
        {
          const off = sg.parLab?.[k] || [38, -46], txt = (sg.paredeTexto || 'furo em alvenaria') + (sg.paredeLuva ? ' c/ tubo luva' : '');
          const base = [pt(1, -1, 1)[0] + r, pt(1, -1, 1)[1] - r], lp = off ? [base[0] + off[0] * fontScale, base[1] + off[1] * fontScale] : base;
          const alvo = pt(0, 0, 1), w = txt.length * 11 * fontScale * 0.56;
          const g2 = [];
          if (off && Math.hypot(off[0], off[1]) > 25) {
            const sx = lp[0] + (alvo[0] > lp[0] + w / 2 ? w : 0), sy = lp[1] - 4 * fontScale;
            const dx = alvo[0] - sx, dy = alvo[1] - sy, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, a = 8 * fontScale, ex = alvo[0] - ux * r * 1.6, ey = alvo[1] - uy * r * 1.6;
            g2.push(<line key="l" x1={sx} y1={sy} x2={ex - ux * a * 0.6} y2={ey - uy * a * 0.6} stroke="#7c2d12" strokeWidth={1.8 * fontScale} />, <path key="h" d={`M${ex} ${ey}L${ex - ux * a - uy * a * 0.5} ${ey - uy * a + ux * a * 0.5}L${ex - ux * a + uy * a * 0.5} ${ey - uy * a - ux * a * 0.5}Z`} fill="#7c2d12" />);
          }
          ocupado.push([lp[0] - 3, lp[1] - 12 * fontScale, lp[0] + w + 3, lp[1] + 4 * fontScale]);
          els.push(<g key={'parl' + sg.id + k} data-plab={`${sg.id}|${k}`} style={{ cursor: 'move' }}>{g2}<rect x={lp[0] - 3} y={lp[1] - 12 * fontScale} width={w + 6} height={16 * fontScale} fill="#fff" fillOpacity={off ? 0.9 : 0} /><text x={lp[0]} y={lp[1]} fontSize={11 * fontScale} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#7c2d12">{txt}</text></g>);
        }
      }
    }
    const ordem = Object.keys(pecaNo).filter((id) => p3[id]).sort((a, b) => (p3[a][0] + p3[a][1] + p3[a][2]) - (p3[b][0] + p3[b][1] + p3[b][2]));
    for (const id of ordem) {
      const pc = pecaNo[id], n = model.nodes[id];
      const p = P(id);
      const r = Math.max(...(inc[id] || [{}]).map((x) => rSeg(x)));
      const at = (d, k) => { const q = pj(d); return [p[0] + q[0] * k, p[1] + q[1] * k]; };
      const s = r0 * 2.7; // escala dos aparelhos
      const fN = famS((inc[id] || [])[0] || {});
      const rPt = Math.max(r, r0 * 1.3); // peças do ponto um pouco maiores que o tubo, para ler cada uma
      const matConex = pc.mat || matDe(fN);
      if (pc.rosca) els.push(<Adaptador key={'ad' + id} p={at(pc.rosca.d, pc.k === 'te' ? r * 2.6 : r * 2.4)} d={pc.rosca.d} r={r} femea={!pc.rosca.femea} />);
      if (pc.k === 'cotovelo') els.push(<Cotovelo key={'f' + id} p={p} d1={pc.d1} d2={pc.d2} r={r} mat={matConex} raio={fN === 'aco_solda' ? 3.6 : 2.4} bolsa={fN !== 'aco_solda' && fN !== 'pead'} />);
      else if (pc.k === 'te') els.push(<g key={'f' + id}><Te p={p} dm={pc.dm} db={pc.db} r={r} mat={matConex} />{(pc.trans || []).map((d, i) => <Luva key={i} p={at(d, r * 4.6)} d={d} r={r} mat="latao" />)}</g>);
      else if (pc.k === 'luva') els.push(<Luva key={'f' + id} p={p} d={pc.d} r={r} mat={matConex} uniao={pc.trans} />);
      else if (pc.k === 'valv') els.push(<Valvula key={'f' + id} p={p} d={pc.d} r={r} tipo={n.valvula || 'alavanca'} />);
      else if (pc.k === 'valvFim') els.push(<Valvula key={'f' + id} p={at(pc.d, r * 3.4)} d={pc.d} r={r} tipo={n.valvula || 'alavanca'} />);
      else if (pc.k === 'tampao') els.push(<Plugue key={'f' + id} p={p} d={pc.d} r={r} mat={matConex === 'latao' ? 'ferro' : matConex} />);
      else if (pc.k === 'ponto') {
        const r = rPt;
        // fim de trecho: válvula, flexível e equipamento são itens independentes
        // conexão do tubo para a rosca (conector), conforme a montagem do ponto
        const segP = (inc[id] || [])[0] || {}, famP = famS(segP), DP = FAMILIAS[famP]?.diametros?.[segP.d] || {};
        let conCod = n.conCod === '-' ? '' : n.conCod || '';
        if (!n.conCod) {
          const teRC = pc.te && pc.reto && famP === 'multicamada' ? teRoscaCentral(segP.d, DP.rosca) : '';
          conCod = teRC ? '' : (FAMILIAS[famP]?.ponto?.(DP) || []).find((it) => it.role === 'conexao')?.cod || '';
        }
        const La = conCod ? r * 2.8 : 0, baseTe = pc.te ? r * 2.6 : 0;
        const p0 = p, at = (d, k) => { const q = pj(d), k2 = k + baseTe + La; return [p0[0] + q[0] * k2, p0[1] + q[1] * k2]; };
        if (pc.te) els.push(<Te key={'t' + id} p={p} dm={pc.te.dm} db={pc.te.db} r={r} mat={matConex} />);
        if (pc.te && !conCod) { const q = pj(pc.d); els.push(<Adaptador key={'rc' + id} p={[p[0] + q[0] * baseTe * 0.75, p[1] + q[1] * baseTe * 0.75]} d={pc.d} r={r * 0.8} L={r * 1.8} />); }
        const cotD = n.cotDir && DIRS3[n.cotDir] && Math.abs(DIRS3[n.cotDir][0] * pc.d[0] + DIRS3[n.cotDir][1] * pc.d[1] + DIRS3[n.cotDir][2] * pc.d[2]) < 0.5 ? DIRS3[n.cotDir] : null;
        const Ecot = cotD ? at(pc.d, r * 2.2) : null;
        if (cotD) els.push(<Cotovelo key={'ct' + id} p={Ecot} d1={pc.d.map((v) => -v)} d2={cotD} r={r} mat={matConex === 'latao' ? 'ferro' : matConex} />);
        const dV = cotD || pc.d, atV = cotD ? (d, k) => { const q = pj(d), k2 = k + r * 1.4; return [Ecot[0] + q[0] * k2, Ecot[1] + q[1] * k2]; } : at;
        if (conCod) { const q = pj(dV); els.push(<Adaptador key={'cn' + id} p={[p[0] + q[0] * baseTe, p[1] + q[1] * baseTe]} d={dV} r={r} femea={/F[ÊE]MEA/i.test(descOf(conCod))} />); }
        const comValv = !n.semValv, comFlex = n.flex ?? !!n.aparelho;
        const regP = regulaPonto(n, ZP.porNo[id]);
        // montagem real: as peças rosqueadas uma na outra (só um filete de rosca aparente entre elas); os números identificam cada peça
        const G = r * 0.35;
        const vc = atV(dV, G + r * 3.4), fimV = comValv ? G + r * 6.8 : 0;
        const regC = fimV + G + r * 3.4, saidaV = atV(dV, (regP ? regC + r * 3.6 : fimV) + (comFlex ? r * 0.8 : 0));
        if (regP || comFlex) els.push(<Tubo key={'nip' + id} a={atV(dV, fimV - r * 0.4)} b={saidaV} r={r * 0.55} mat="ferro" />);
        if (regP) {
          const E = EQUIPAMENTOS.regulador, q = atV(dV, regC);
          els.push(<E.C key={'rp' + id} p={q} s={r * 2.1} d={dV} cor={corRegulador(descOf(typeof regP === 'string' ? regP : regP?.cod || ''))} />);
          if (mostrarPressao) { const w = 62 * fontScale, h = 14 * fontScale, cx = q[0] + 10 * fontScale, cy = q[1] - 26 * fontScale; els.push(arr('pr' + id, <g key={'pr' + id}><rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={h / 2} fill={COR_PRESSAO['280 mmca']} /><text x={cx} y={cy + 3.6 * fontScale} textAnchor="middle" fontSize={10 * fontScale} fontWeight="700" fill="#fff" fontFamily="Arial">280 mmca</text></g>)); }
        }
        const A = APARELHOS[n.aparelho];
        const off = n.apOff && pos[id] ? (() => { const a = T(pos[id]), b = T(pos[id].map((v, i) => v + (n.apOff[i] || 0))); return [b[0] - a[0], b[1] - a[1]]; })() : [0, 0];
        const g = [], rot = [];
        if (conCod) { const q = pj(dV); rot.push([[p[0] + q[0] * (baseTe + r * 1.4), p[1] + q[1] * (baseTe + r * 1.4)], 'Conector ' + conCod]); }
        if (comValv) { g.push(<Valvula key="v" p={vc} d={dV} r={r} tipo={n.valvTipo === 'p13' ? 'p13' : n.valvula || 'alavanca'} />); rot.push([vc, 'Válvula esfera']); }
        if (regP) rot.push([atV(dV, regC), 'Regulador ' + (typeof regP === 'string' ? regP : regP?.cod || '')]);
        if (comFlex) {
          const qd = pj(dV);
          const fim = [saidaV[0] + qd[0] * s * 2.2 + s * 0.5 * Math.sign(qd[0] || 1) + off[0], saidaV[1] + qd[1] * s * 1.6 + s * 2.2 + off[1]]; // segue a direção do tubo: o flexível não volta por cima da válvula
          // o flexível termina sempre na entrada de gás do equipamento (acompanha quando ele é arrastado)
          const pAp = [fim[0] + s * 0.6, fim[1] + s * 0.6], ent = A ? entradaAparelho(n, pAp, s) : fim;
          g.push(<Anel key="a" p={saidaV} d={dV} r={r * 1.3} mat="latao" larg={r * 1.1} />, <Flexivel key="f" a={saidaV} b={ent} r={r * 0.75} />);
          rot.push([[(saidaV[0] + ent[0]) / 2, (saidaV[1] + ent[1]) / 2], 'Flexível']);
          if (A) g.push(<g key="ap" data-ap={id} style={{ cursor: 'move' }}><A.C p={pAp} s={s} bocas={n.bocas} dupla={n.dupla} nome={n.apNome} /></g>);
          else { g.push(<circle key="pf" cx={fim[0]} cy={fim[1]} r={r * 0.9} fill="#c9a227" stroke="#6b5310" />); pontosVermelhos[id] = [fim[0], fim[1] + r * 2.2]; }
        } else if (A) {
          { const q = atV(dV, fimV + G + r * 2); g.push(<g key="ap" data-ap={id} style={{ cursor: 'move' }}><A.C p={[q[0] + off[0], q[1] + off[1]]} s={s} bocas={n.bocas} dupla={n.dupla} nome={n.apNome} /></g>); }
        } else {
          if (n.plugCod !== '-') { g.push(<Plugue key="pl" p={atV(dV, fimV + r * 0.5)} d={dV} r={r} />); rot.push([atV(dV, fimV + r * 0.5), 'Plugue']); }
          pontosVermelhos[id] = atV(dV, fimV + r * 2.6);
        }
        els.push(<g key={'f' + id}>{g}</g>);
        // ponto selecionado: cada peça ganha número e nome (leitura didática da montagem)
        if (sel && sel.tipo === 'node' && sel.id === id && rot.length) {
          const fsz = 10 * fontScale, xs = Math.max(...rot.map(([q]) => q[0])) + 34 * fontScale, y0 = Math.min(...rot.map(([q]) => q[1])) - 10 * fontScale;
          rot.forEach(([q, nome], i) => {
            const ly = y0 + i * fsz * 2, w = (nome.length + 3) * fsz * 0.58 + 10;
            els.push(<g key={'rot' + id + i} pointerEvents="none">
              <line x1={q[0]} y1={q[1]} x2={xs} y2={ly} stroke="#0f2747" strokeWidth={0.9} strokeDasharray="3 2" />
              <circle cx={q[0]} cy={q[1]} r={fsz * 0.75} fill="#0f2747" /><text x={q[0]} y={q[1] + fsz * 0.35} textAnchor="middle" fontSize={fsz * 0.95} fontWeight="700" fill="#fff" fontFamily="Arial, Helvetica, sans-serif">{i + 1}</text>
              <rect x={xs} y={ly - fsz * 0.85} width={w} height={fsz * 1.6} rx={fsz * 0.4} fill="#fff" stroke="#0f2747" strokeWidth="0.8" />
              <text x={xs + 6} y={ly + fsz * 0.35} fontSize={fsz} fontWeight="700" fill="#0f2747" fontFamily="Arial, Helvetica, sans-serif">{i + 1} · {nome}</text>
            </g>);
          });
        }
      } else if (pc.k === 'equip') {
        const E = EQUIPAMENTOS[n.equip || 'regulador'] || EQUIPAMENTOS.regulador;
        const lst = inc[id];
        const d = lst?.length ? segDir(model, lst[0]) : [1, 0, 0];
        if (n.equip === 'tomada') {
          // escala real: o conjunto tem ~0,9 m e acompanha o zoom/escala do desenho
          const kM = Math.hypot(...[0, 1].map((i) => T([1, 0])[i] - T([0, 0])[i]));
          els.push(<E.C key={'f' + id} p={p} s={Math.max(r0 * 1.2, kM * 0.22)} d={d} naPonta />);
          els.push(arr('tm' + id, <g key={'tmt' + id}><rect x={p[0] - fs * 6.6} y={p[1] + 30} width={fs * 13.2} height={fs * 1.7} rx={fs * 0.4} fill="#fff7ed" stroke="#c2410c" strokeWidth="0.8" /><text x={p[0]} y={p[1] + 30 + fs * 1.18} textAnchor="middle" fontSize={fs * 0.92} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#9a3412">TOMADA DE ABASTECIMENTO 1"</text></g>));
        } else if (n.equip === 'medidor') els.push(<E.C key={'f' + id} p={p} s={s} d={d} comReg={!!medidorInfo?.[id]?.reg} flex={n.medLig === 'flex'} />);
        else els.push(<E.C key={'f' + id} p={p} s={s} d={d} cor={(n.equip || 'regulador') === 'regulador' ? corRegulador(descOf(n.cod || '')) : undefined} />);
      }
    }
  }
  // cotas técnicas (linha de cota com setas)
  {
    const ids = Object.keys(pos);
    const cx = ids.reduce((a, id) => a + P(id)[0], 0) / (ids.length || 1), cy = ids.reduce((a, id) => a + P(id)[1], 0) / (ids.length || 1);
    const unit = (v) => { const q = pj(v); const L = Math.hypot(...q); return [q[0] / L, q[1] / L]; };
    const caixasCota = ocupado;
    // bitola e material escritos ao lado do tubo, quando cabem
    const ABREV = { multicamada: 'MC', cobre: 'Cu', pead: 'PEAD', aco_npt: 'Aço', aco_npt300: 'Aço', aco_solda: 'Aço', liquida: 'Aço' };
    const fsB = fs * 0.78, rotB = {};
    if (mostrarBitola) for (const s of segs) {
      if (s.existente) continue;
      const A = P(s.a), B = P(s.b), Ls = Math.hypot(B[0] - A[0], B[1] - A[1]), fam = s.f || familia;
      const longo = rotuloTubo(fam, s.d), curto = `${ABREV[fam] || ''} ${diamLabel(fam, s.d)}`.trim();
      const cabe = (t) => t.length * fsB * 0.6 + 36 < Ls;
      const t = cabe(curto) ? curto : null; void longo;
      if (t) rotB[s.id] = { t, A, B, Ls };
    }
    const ladoCota = {};
    for (const s of [...segs].sort((a, b) => segLen(model, b) - segLen(model, a))) {
      if (s.existente && !s.cotar) continue;
      const A = P(s.a), B = P(s.b);
      const d = segDir(model, s);
      const ax = [0, 1, 2].reduce((m, i) => (Math.abs(d[i]) > Math.abs(d[m]) ? i : m), 0);
      const cands = [];
      for (const i of [0, 1, 2]) if (i !== ax) for (const sg of [1, -1]) { const v = [0, 0, 0]; v[i] = sg; cands.push(v); }
      const mx = (A[0] + B[0]) / 2 - cx, my = (A[1] + B[1]) / 2 - cy;
      const extra = '';
      const texto = `${fmtM(segLen(model, s))} m${extra}`;
      // escolhe lado e distância da cota para o texto não ficar em cima de outra cota ou de outro tubo
      const Ls = Math.hypot(B[0] - A[0], B[1] - A[1]), ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
      const tw = texto.length * fs * 0.6, th = fs * 1.2, bw = tw * Math.abs(Math.cos(ang)) + th * Math.abs(Math.sin(ang)), bh = tw * Math.abs(Math.sin(ang)) + th * Math.abs(Math.cos(ang));
      const base0 = (relevo ? 24 : 18) * fontScale;
      let melhor = null, mOff = base0, ms = -Infinity, mBox = null;
      for (const c of cands) {
        const u = unit(c);
        let sc0 = u[0] * mx + u[1] * my;
        if (ax !== 2 && c[2] === 1) sc0 += 40; // horizontais: cota por cima
        if (ax === 2 && (c[0] === 1 || c[1] === -1)) sc0 += 10;
        for (const [ki, off] of [base0, base0 + 22 * fontScale, base0 + 44 * fontScale].entries()) {
          const bx = (A[0] + B[0]) / 2 + u[0] * (off + 8), by = (A[1] + B[1]) / 2 + u[1] * (off + 8);
          const box = [bx - bw / 2, by - bh / 2, bx + bw / 2, by + bh / 2];
          let pen = 0;
          for (const q of caixasCota) if (box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1]) pen += 400;
          for (const id of ids) { const [px, py] = P(id); if (px > box[0] - 6 && px < box[2] + 6 && py > box[1] - 6 && py < box[3] + 6) pen += 120; }
          const sc = sc0 - pen - ki * 30 - (Ls < bw + 10 && ki === 0 ? 20 : 0);
          if (sc > ms) { ms = sc; melhor = u; mOff = off; mBox = box; }
        }
      }
      if (mBox) caixasCota.push(mBox);
      ladoCota[s.id] = melhor;
      els.push(arr('c' + s.id, <Cota key={'c' + s.id} k={'c' + s.id} A={A} B={B} v={melhor} off={mOff} texto={texto} fs={Ls < 26 ? fs * 0.85 : fs} />));
    }
    for (const [sid, r] of Object.entries(rotB)) {
      // etiqueta gravada no próprio tubo: faixa da cor do tubo com o texto, longe dos suportes
      const { A, B, t, Ls } = r;
      const sg = model.segs[sid];
      const ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
      let deg = (ang * 180) / Math.PI; if (deg > 90) deg -= 180; if (deg < -90) deg += 180;
      const h = Math.max(stroke + 3, fsB * 1.35), w = t.length * fsB * 0.6 + 10;
      const sups = suportes && sg ? suportesSeg(model, sg, espacamento) : [];
      let melhorT = 0.5, folga = -1;
      for (const tt of [0.3, 0.7, 0.24, 0.76, 0.4, 0.6]) {
        const d = sups.length ? Math.min(...sups.map((q) => Math.abs(q - tt) * Ls)) - w / 2 : 999;
        if (d > folga + 4) { folga = d; melhorT = tt; }
        if (d > 6) break;
      }
      const cxp = A[0] + (B[0] - A[0]) * melhorT, cyp = A[1] + (B[1] - A[1]) * melhorT;
      els.push(arr('bt' + sid, <g key={'bt' + sid} data-bitola={sid} transform={`rotate(${deg.toFixed(1)} ${cxp.toFixed(1)} ${cyp.toFixed(1)})`}>
        <rect x={cxp - w / 2} y={cyp - h / 2} width={w} height={h} rx={h / 2} fill="#fde047" stroke="#a16207" strokeWidth="0.7" />
        <text x={cxp} y={cyp} textAnchor="middle" dominantBaseline="central" fontSize={fsB} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#422006">{t}</text>
      </g>));
    }
  }
  // nós
  for (const [id, n] of Object.entries(model.nodes)) {
    const [x, y] = P(id);
    const isSel = sel && sel.tipo === 'node' && sel.id === id;
    if (isSel) els.push(<circle key={'hs' + id} cx={x} cy={y} r={14 * fontScale} fill="#38bdf8" opacity="0.45" />);
    if (relevo && ['valvula', 'tampao', 'equipamento'].includes(n.tipo)) continue;
    if (n.tipo === 'ponto') {
      if (relevo) {
        const q = pontosVermelhos[id];
        if (q) els.push(<circle key={'n' + id} cx={q[0]} cy={q[1]} r={4.5 * fontScale} fill={RED} stroke="#fff" strokeWidth={1.2} />);
        continue;
      }
      els.push(<circle key={'n' + id} cx={x} cy={y} r={6 * fontScale} fill={RED} />);
    }
    if (n.tipo === 'ponto') continue;
    else if (n.tipo === 'interliga') els.push(<ellipse key={'n' + id} cx={x} cy={y} rx={13 * fontScale} ry={10 * fontScale} fill="none" stroke={RED} strokeWidth={1.6 * fontScale} />);
    else if (n.tipo === 'valvula') {
      const k = 7 * fontScale;
      els.push(<path key={'n' + id} d={`M${x - k} ${y - k}L${x + k} ${y + k}L${x + k} ${y - k}L${x - k} ${y + k}Z`} fill="#111" />);
    } else if (n.tipo === 'tampao') els.push(<rect key={'n' + id} x={x - 5 * fontScale} y={y - 5 * fontScale} width={10 * fontScale} height={10 * fontScale} fill="#333" />);
    else if (n.tipo === 'equipamento') els.push(<rect key={'n' + id} x={x - 9 * fontScale} y={y - 9 * fontScale} width={18 * fontScale} height={18 * fontScale} fill="#fff" stroke="#1d4ed8" strokeWidth={2 * fontScale} />);
    else if (!deg[id] && !Object.values(model.centrais || {}).some((c) => c.node === id)) els.push(<circle key={'n' + id} cx={x} cy={y} r={4 * fontScale} fill="#111" />);
  }
  // notas com seta
  if (mostrarNotas) {
    for (const [id, n] of Object.entries(model.nodes)) {
      if (!n.nota) continue;
      const [x, y] = P(id);
      const lx = x + (n.lx ?? 0) * fontScale, ly = y + (n.ly ?? 110) * fontScale;
      const lines = wrap(n.nota);
      const lh = 15 * fontScale;
      const h = lines.length * lh;
      // ponto de saída da seta: borda do bloco de texto mais próxima do nó
      const top = ly - h / 2, bot = ly + h / 2;
      const wMax = Math.max(...lines.map((l) => l.length)) * 13 * fontScale * 0.56;
      let sx = lx, sy;
      if (y < top - 6 * fontScale) sy = top - 3 * fontScale;
      else if (y > bot + 6 * fontScale) sy = bot + 4 * fontScale;
      else { sy = ly - lh * 0.3; sx = x < lx ? lx - wMax / 2 - 6 * fontScale : lx + wMax / 2 + 6 * fontScale; }
      const ex0 = x - sx, ey0 = y - sy, L = Math.hypot(ex0, ey0) || 1;
      const ex = x - (ex0 / L) * 11 * fontScale, ey = y - (ey0 / L) * 11 * fontScale;
      const ux = ex0 / L, uy = ey0 / L, a = 9 * fontScale;
      els.push(<line key={'al' + id} x1={sx} y1={sy} x2={ex - ux * a * 0.6} y2={ey - uy * a * 0.6} stroke={RED} strokeWidth={2.4 * fontScale} />);
      els.push(<path key={'ah' + id} d={`M${ex} ${ey}L${ex - ux * a - uy * a * 0.55} ${ey - uy * a + ux * a * 0.55}L${ex - ux * a + uy * a * 0.55} ${ey - uy * a - ux * a * 0.55}Z`} fill={RED} />);
      els.push(
        <text key={'nt' + id} x={lx} y={top + lh * 0.8} textAnchor="middle" fontSize={13 * fontScale} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#111" data-note={id}>
          {lines.map((l, i) => <tspan key={i} x={lx} dy={i ? lh : 0}>{l}</tspan>)}
        </text>,
      );
    }
  }
  return <g>{els}{etiquetasPonto}</g>;
}

export function fitTransform(model, pos, box, maxPxPerM = 60) {
  const ids = Object.keys(pos);
  if (!ids.length) return { T: (p) => p, k: 1 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) {
    const [x, y] = pos[id];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const w = Math.max(x1 - x0, 0.01), h = Math.max(y1 - y0, 0.01);
  const k = Math.min((box.w) / w, (box.h) / h, maxPxPerM);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const T = ([x, y]) => [box.x + box.w / 2 + (x - cx) * k, box.y + box.h / 2 + (y - cy) * k];
  return { T, k };
}

// Linha de cota técnica: linhas de chamada + linha de cota com setas + texto
export function Cota({ A, B, v, off = 22, texto, fs = 11, k }) {
  const ax = A[0] + v[0] * off, ay = A[1] + v[1] * off, bx = B[0] + v[0] * off, by = B[1] + v[1] * off;
  const L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L;
  const sa = 6.5, sw = 2.3;
  const seta = (x, y, dx, dy) => `M${x} ${y}L${x - dx * sa - dy * sw} ${y - dy * sa + dx * sw}L${x - dx * sa + dy * sw} ${y - dy * sa - dx * sw}Z`;
  let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
  const r = (ang * Math.PI) / 180;
  // texto sempre do lado de fora da cota
  const nx = Math.sin(r), ny = -Math.cos(r);
  const lado = nx * v[0] + ny * v[1] >= 0 ? 1 : -1;
  const tx = (ax + bx) / 2 + nx * 6 * lado + (lado < 0 ? nx * -fs * 0.0 : 0), ty = (ay + by) / 2 + ny * 6 * lado + (lado < 0 ? fs * 0.85 * Math.cos(r) : 0);
  const c = '#1b1b1b';
  return (
    <g key={k} pointerEvents="none">
      <line x1={A[0] + v[0] * 4} y1={A[1] + v[1] * 4} x2={ax + v[0] * 5} y2={ay + v[1] * 5} stroke={c} strokeWidth="0.7" />
      <line x1={B[0] + v[0] * 4} y1={B[1] + v[1] * 4} x2={bx + v[0] * 5} y2={by + v[1] * 5} stroke={c} strokeWidth="0.7" />
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke={c} strokeWidth="0.8" />
      <path d={seta(ax, ay, -ux, -uy)} fill={c} />
      <path d={seta(bx, by, ux, uy)} fill={c} />
      <text x={tx} y={ty} transform={`rotate(${ang} ${tx} ${ty})`} textAnchor="middle" fontSize={fs} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#111" stroke="#fff" strokeWidth="3" paintOrder="stroke" pointerEvents="visiblePainted">{texto}</text>
    </g>
  );
}

// Central de GLP: radier de concreto + tela de proteção dimensionada pelo conteúdo
export const ASM_LEN = { A: 1.25, B: 1.55, C: 1.4, D: 1.4 };
// configuração normalizada da central (compatível com projetos antigos)
export function normCentral(c) {
  const eq = c.equip || {};
  const tq = c.tanque === 'P190' ? 'B190' : c.tanque || 'B190';
  const pequeno = tq === 'B100' || tq === 'B190';
  return {
    ...c, tanque: tq, qtd: Math.max(1, c.qtd || 1),
    arranjo: c.arranjo || (pequeno ? 'linha' : (c.qtd || 1) > 2 ? 'agrupado' : 'linha'),
    orient: !pequeno && c.local && c.local !== 'superficie' ? 'h' : (c.orient || 'v'),
    vap: pequeno ? 0 : (c.vap ?? eq.vap ?? (eq.vaporizador ? 1 : 0)),
    vapCap: c.vapCap || 250,
    filtro: pequeno ? false : (c.filtro ?? !!eq.filtro ?? false),
    bloqueador: !pequeno && !!c.bloqueador,
    tomada: !['P13', 'P20', 'P45', 'B100', 'P100'].includes(tq) && !!(c.tomada ?? (c.pit === undefined ? c.pitstop : false)), // B190 também recebe a rede líquida
    pit: pequeno ? 'nao' : (c.pit || 'nao'),
    pitstop: false,
    ligLiq: !['P13', 'P20', 'P45', 'B100', 'P100'].includes(tq) && !!c.ligLiq,
    regulagem: c.regulagem || 'A', coletor: c.coletor || 'roscado',
    local: pequeno ? 'superficie' : (c.local || 'superficie'),
  };
}
export function descricaoCentral(c0) {
  const d = descricaoCentral0(c0);
  return c0?.semPecas ? `${d} — EXISTENTE (representativa, peças não incluídas na lista)` : d;
}
function descricaoCentral0(c0) {
  const c = normCentral(c0);
  const t = TANQUES[c.tanque] || TANQUES.B190;
  const ARR = { linha: 'em linha', em_l: 'em L', em_u: 'em U', agrupado: 'agrupado', paralelo: 'em paralelo', nicho: 'em nicho' };
  if (t.so === 'v') {
    const reg = { A: 'regulador Imar (baixa pressão)', B: 'regulador Clesse (alta pressão)', C: 'regulador Aliança (alta pressão)', D: 'regulagem D' }[c.regulagem] || '';
    return `CENTRAL DE GLP — ${c.qtd} x ${t.nome} em abrigo de alvenaria ${ARR[c.arranjo] || ''} · coletor roscado · ${reg}`;
  }
  if (c.pit === 'exclusivo') return `PIT STOP — ${c.qtd} x ${t.nome} ${c.orient === 'h' ? 'horizontal' : 'vertical'} exclusivo para abastecimento de empilhadeiras`;
  const eq = [c.filtro && 'filtro P90', c.vap > 0 && `${c.vap} vaporizador${c.vap > 1 ? 'es' : ''} ${c.vapCap} kg/h`, c.bloqueador && 'bloqueador de líquido', c.tomada && 'tomada de abastecimento a distância (rede líquida)', c.pit === 'central' && 'Pit Stop interligado (empilhadeiras)'].filter(Boolean);
  return `CENTRAL DE GLP — ${c.qtd} x ${t.nome} ${c.orient === 'h' ? 'horizontal' : 'vertical'} ${ARR[c.arranjo] || ''} com tela de proteção${eq.length ? ' + ' + eq.join(' + ') : ''}`;
}
export function layoutCentral(c0) {
  const c = normCentral(c0);
  const t = TANQUES[c.tanque] || TANQUES.B190;
  if (t.so === 'v') {
    // abrigo de alvenaria (B100/B190) conforme projetos PP.C*B190V / PP.C*B100V
    // medidas dos projetos padrão Consigaz (PP.C*B190V / PP.C*B100V): vão interno por recipiente,
    // módulos de até 4 (B190) ou 6 (B100) recipientes separados por parede de 15 cm, profundidade externa padrão
    const n = c.qtd, e = 0.15, vao = t.vao || 1.0, LD0 = t.prof || 1.25;
    let modulos = null;
    const pos = []; // [x, y, lado] lado = parede onde fica o coletor: 'f' fundo, 'e' esquerda, 'd' direita
    let LW, LD;
    const arr = c.arranjo;
    if (arr === 'em_l' && n > 2) {
      const nl = Math.ceil(n / 3), nf = n - nl;
      LW = nf * vao + LD0 + 2 * e; LD = LD0 + nl * vao;
      for (let i = 0; i < nf; i++) pos.push([e + LD0 + vao * (i + 0.5), e + 0.6, 'f']);
      for (let i = 0; i < nl; i++) pos.push([e + 0.6, e + LD0 + vao * (nl - i - 0.5), 'e']);
      pos.push([e + 0.6, e + 0.6, 'f']);
    } else if (arr === 'em_u' && n > 3) {
      const ns = Math.max(1, Math.floor(n / 4)), nf = n - 2 * ns;
      LW = nf * vao + 2 * LD0 + 2 * e; LD = LD0 + ns * vao;
      for (let i = 0; i < ns; i++) pos.push([e + 0.6, e + LD0 + vao * (ns - i - 0.5), 'e']);
      pos.push([e + 0.6, e + 0.6, 'f']);
      for (let i = 0; i < nf; i++) pos.push([e + LD0 + vao * (i + 0.5), e + 0.6, 'f']);
      pos.push([LW - e - 0.6, e + 0.6, 'f']);
      for (let i = 0; i < ns; i++) pos.push([LW - e - 0.6, e + LD0 + vao * (i + 0.5), 'd']);
    } else if (arr === 'agrupado') {
      const nf = Math.ceil(n / 2);
      LW = nf * vao + 2 * e; LD = 2.6;
      for (let i = 0; i < nf; i++) pos.push([e + vao * (i + 0.5), e + 0.6, 'f']);
      for (let i = 0; i < n - nf; i++) pos.push([e + vao * (i + 0.5), LD - e - 0.6, 'f2']);
    } else {
      const mx = t.mod || 4, k = Math.ceil(n / mx);
      let tam = Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)).sort((a, b) => a - b);
      if (t.nome === 'B190' && n === 10) tam = [4, 4, 2];
      const larg = (q) => (q === 1 && t.um ? t.um : q === 2 && t.dois ? t.dois : q * vao);
      modulos = []; let x = e;
      for (const q of tam) {
        const w = larg(q), passo = w / q;
        for (let i = 0; i < q; i++) pos.push([x + passo * (i + 0.5), e + Math.min(0.6, (LD0 - e) / 2), 'f']);
        modulos.push([x, x + w]); x += w + e;
      }
      LW = x; LD = LD0;
    }
    const cil = pos.filter((q) => q.length === 3 && !(arr === 'em_l' && q === pos[pos.length - 1] && n > 2) );
    const h = c.htela || 2.0, asm = ASM_LEN[c.regulagem];
    return { c, t, n, modulos, horiz: false, abrigo: true, gradil: arr === 'agrupado', e, vao, h, asm, pos, cil, FW: LW, FD: LD, RW: LW, RD: LD, fx0: 0, fy0: 0,
      saida: [LW + 0.35, e + 0.12, 1.75], yMeio: LD / 2 };
  }
  // estacionários (B500 a B4000) — regra dos projetos padrão: 1,00 m da tela aos tanques,
  // 1,00 m entre tanques; casa de equipamentos de 2,00 m quando há vaporizador/filtro.
  const n = c.qtd;
  const horiz = c.orient === 'h';
  const tt = horiz ? { ...t, D: t.Dh || t.D, L: t.Lh || t.L } : t;
  const af = c.afast ?? 1.0, g = 1.0;
  let cols, axis = 'x';
  if (!horiz) cols = c.arranjo === 'agrupado' ? Math.min(n, 2) : 1;
  else if (c.arranjo === 'linha') { cols = n; axis = 'x'; }
  else cols = c.arranjo === 'agrupado' ? Math.min(n, 2) : 1;
  const rows = Math.ceil(n / cols);
  // pegada de cada tanque (x = largura, y = profundidade)
  const px = horiz ? tt.L : tt.D, py = horiz ? (c.arranjo === 'linha' ? tt.D : tt.D) : tt.D;
  const gx = horiz && c.arranjo === 'linha' ? 1.2 : (horiz ? 1.0 : 0.7);
  const tanX = cols * px + (cols - 1) * gx, tanY = rows * py + (rows - 1) * g;
  const FW = Math.max(c.w || 0, tanX + 2 * af), FD = tanY + 2 * af;
  const temCasa = c.vap > 0 || c.filtro;
  const casa = temCasa ? 2.0 : 0;
  const RW = FW, RD = FD + casa;
  const tanques = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols, lin = Math.floor(i / cols);
    tanques.push([(FW - tanX) / 2 + px / 2 + col * (px + gx), af + py / 2 + lin * (py + g)]);
  }
  return { c, t, tt, n, horiz, axis, af, cols, rows, FW, FD, RW, RD, casa, temCasa, fx0: 0, fy0: 0, tanques, abrigo: false,
    h: c.htela || 1.8, hCasa: 2.5, yMeio: FD + casa / 2, saida: temCasa ? [FW * 0.85, RD + 0.15, 0.55] : [FW + 0.35, FD - 0.6, 0.55] };
}
// posição da saída da central em relação à origem (já girada), no mesmo cálculo do desenho
export const saidaCentral = (c) => {
  const L = layoutCentral(c);
  const s = L.saida || [L.fx0 + L.FW + 0.15, L.yMeio, 0.55];
  const rot = (c.rot || 0) % 4, RW = L.RW, RD = L.RD, x = s[0], y = s[1];
  const [X, Y] = rot === 0 ? [x, y] : rot === 1 ? [RD - y, x] : rot === 2 ? [RW - x, RD - y] : [y, RW - x];
  return [X, Y, s[2]];
};
export const extCentral = (c) => {
  const L = layoutCentral(c);
  const alt = Math.max(L.h || 2, L.hCasa || 0, (!L.horiz && L.t ? (L.tt || L.t).L + 0.5 : (L.tt || L.t || {}).D + 0.6) || 0, 2.2);
  return (c.rot || 0) % 2 ? [L.RD, L.RW, alt] : [L.RW, L.RD, alt];
};

registrarExtCentral((c) => extCentral(c));
registrarMontarCentral((c) => montarCentral(normCentral(c)));
export function Central(props) {
  const Lc0 = layoutCentral(props.c);
  return Lc0.abrigo ? <AbrigoGLP {...props} Lc={Lc0} /> : <CentralTela {...props} />;
}

function AbrigoGLP({ c: c0, origem, T, k, fs = 11, sel, Lc }) {
  const c = Lc.c;
  const { t, n, e, vao, h, RW, RD, asm, pos, gradil, modulos } = Lc;
  void c0;
  const rot = (c.rot || 0) % 4;
  const [EX, EY] = rot % 2 ? [RD, RW] : [RW, RD];
  const L2W = (x, y) => (rot === 0 ? [x, y] : rot === 1 ? [RD - y, x] : rot === 2 ? [RW - x, RD - y] : [y, RW - x]);
  const S = (x, y, z) => { const [X, Y] = L2W(x, y); return T(proj3([origem[0] + X, origem[1] + Y, origem[2] + z])); };
  const pts = (arr) => arr.map((q) => S(...q).map((v) => v.toFixed(1)).join(',')).join(' ');
  const eixoL = (v) => { const [a0, b0] = L2W(0, 0), [a1, b1] = L2W(v[0], v[1]); return [a1 - a0, b1 - b0, v[2] || 0]; };
  const prof = (x, y) => { const [X, Y] = L2W(x, y); return X + Y; };
  const perto = (nl) => { const d = eixoL([nl[0], nl[1], 0]); return d[0] + d[1] > 0; };
  const H = h + 0.1, piso = 0.1, proj = c.projecao ? 0.5 : 0;
  const LW = RW, LD = RD;
  const abertas = c.laterais === 'abertas';
  const els = [], fundo = [], frente = [], meio = [];
  if (sel) els.push(<polygon key="sel" points={pts([[-0.1, -0.1, 0], [LW + 0.1, -0.1, 0], [LW + 0.1, LD + 0.1, 0], [-0.1, LD + 0.1, 0]])} fill="none" stroke="#38bdf8" strokeWidth="6" opacity="0.5" />);
  // piso elevado
  els.push(<polygon key="p1" points={pts([[LW, 0, 0], [LW, LD, 0], [LW, LD, piso], [LW, 0, piso]])} fill="#a9a7a0" stroke="#6f6d67" strokeWidth="0.8" />);
  els.push(<polygon key="p2" points={pts([[0, LD, 0], [LW, LD, 0], [LW, LD, piso], [0, LD, piso]])} fill="#c4c2bb" stroke="#6f6d67" strokeWidth="0.8" />);
  els.push(<polygon key="p3" points={pts([[0, 0, piso], [LW, 0, piso], [LW, LD, piso], [0, LD, piso]])} fill="#dcdad3" stroke="#6f6d67" strokeWidth="0.9" />);
  // paredes / portões
  const parede = (key, A, B, z1, transp, vent) => {
    const out = [];
    out.push(<polygon key={key} points={pts([[A[0], A[1], piso], [B[0], B[1], piso], [B[0], B[1], z1], [A[0], A[1], z1]])} fill="#c7c3ba" fillOpacity={transp ? 0.45 : 1} stroke="#7d776b" strokeWidth="1" />);
    for (let z = piso + 0.2; z < z1; z += 0.2) { const a = S(A[0], A[1], z), b = S(B[0], B[1], z); out.push(<line key={key + 'l' + z.toFixed(2)} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#8c8678" strokeWidth="0.45" opacity={transp ? 0.5 : 0.9} />); }
    if (vent) {
      const comp = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / comp, uy = (B[1] - A[1]) / comp;
      const m0 = comp / 2 - 0.25, m1 = comp / 2 + 0.25;
      for (const [z0, z1v] of [[piso + 0.25, piso + 0.65], [H - 0.6, H - 0.2]]) {
        const P = (sv, z) => [A[0] + ux * sv, A[1] + uy * sv, z];
        out.push(<polygon key={key + 'v' + z0} points={pts([P(m0, z0), P(m1, z0), P(m1, z1v), P(m0, z1v)])} fill="#dbe9f7" fillOpacity="0.85" stroke="#2f6fd6" strokeWidth="0.9" />);
        for (let q = 0.06; q < 0.5; q += 0.08) { const a = S(...P(m0 + q, z0)), b = S(...P(m0 + q, z1v)); out.push(<line key={key + 'vq' + z0 + q.toFixed(2)} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#7aa6db" strokeWidth="0.4" />); }
      }
    }
    return <g key={key + 'g'}>{out}</g>;
  };
  const telaLat = (key, A, B) => {
    const out = [<polygon key={key} points={pts([[A[0], A[1], piso], [B[0], B[1], piso], [B[0], B[1], H], [A[0], A[1], H]])} fill="#cfe0f2" fillOpacity="0.18" stroke="#1e6fe0" strokeWidth="2" />];
    return <g key={key + 'g'}>{out}</g>;
  };
  const portoes = (key) => {
    const out = [];
    const vaos = [];
    for (const [a, b] of modulos || [[e, LW - e]]) { const np = Math.max(1, Math.round((b - a) / Math.max(vao, 0.6))), vp = (b - a) / np; for (let j = 0; j < np; j++) vaos.push([a + j * vp, a + (j + 1) * vp]); }
    for (let i = 0; i < vaos.length; i++) {
      const vp = vaos[i][1] - vaos[i][0], x0 = vaos[i][0] + 0.03, x1 = vaos[i][1] - 0.03;
      out.push(<polygon key={key + i} points={pts([[x0, LD, piso + 0.03], [x1, LD, piso + 0.03], [x1, LD, h + 0.05], [x0, LD, h + 0.05]])} fill="#d6e7fa" fillOpacity="0.16" stroke="#1e6fe0" strokeWidth="3" strokeLinejoin="round" />);
      for (let q = 0.08; q < vp - 0.06; q += 0.09) {
        const a = S(x0 + q, LD, piso + 0.05), b = S(Math.min(x1, x0 + q + 0.45), LD, Math.min(h, piso + 0.05 + 0.9));
        const a2 = S(x0 + q, LD, h), b2 = S(Math.min(x1, x0 + q + 0.45), LD, h - 0.9);
        out.push(<line key={key + i + 'm' + q.toFixed(2)} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#6aa0dd" strokeWidth="0.4" opacity="0.7" />);
        out.push(<line key={key + i + 'n' + q.toFixed(2)} x1={a2[0]} y1={a2[1]} x2={b2[0]} y2={b2[1]} stroke="#6aa0dd" strokeWidth="0.4" opacity="0.7" />);
      }
    }
    return <g key={key + 'g'}>{out}</g>;
  };
  const faces = [
    { id: 'fundo', nl: [0, -1], el: (tr) => parede('fu', [0, 0], [LW, 0], H + proj, tr, false) },
    { id: 'esq', nl: [-1, 0], el: (tr) => (abertas ? telaLat('le', [0, 0], [0, LD]) : parede('pe', [0, 0], [0, LD], H, tr, true)) },
    { id: 'dir', nl: [1, 0], el: (tr) => (abertas ? telaLat('ld', [LW, 0], [LW, LD]) : parede('pd', [LW, 0], [LW, LD], H, tr, true)) },
    { id: 'frente', nl: [0, 1], el: () => portoes('pt') },
  ];
  for (const f of faces) (perto(f.nl) ? frente : fundo).push(f.el(perto(f.nl)));
  // paredes internas entre módulos (projetos com mais de um módulo)
  (modulos || []).slice(1).forEach(([x0], i) => meio.push({ p: prof(x0 - e / 2, LD / 2) - 0.2, el: parede('pm' + i, [x0 - e / 2, 0], [x0 - e / 2, LD], H, true, false) }));
  // cilindros (posições conforme arranjo: linha, em L, em U, agrupado c/ gradil)
  const rr = Math.max(1.8, k * 0.022);
  const yCol = e + 0.13, zCol = 1.75, xL = e + 0.13, xR = LW - e - 0.13, yF2 = LD - e - 0.13;
  const dX = eixoL([1, 0, 0]);
  const alvo = ([x, y, lado]) => (lado === 'e' ? [xL, y] : lado === 'd' ? [xR, y] : lado === 'f2' ? [x, yF2] : [x, yCol]);
  for (let i = 0; i < pos.length; i++) {
    const q = pos[i], [x, y] = q, [ax, ay] = alvo(q);
    meio.push({ p: prof(x, y), el: <Recipiente key={'cil' + i} c={S(x, y, piso)} k={k} tipo={c.tanque} /> });
    meio.push({ p: prof(x, y) + 0.01, el: <Pigtail key={'pg' + i} a={S(x, y, piso + t.L + 0.04)} b={S(ax, ay, zCol - 0.08)} r={rr * 0.55} /> });
    const dm = q[2] === 'e' || q[2] === 'd' ? eixoL([0, 1, 0]) : dX;
    meio.push({ p: prof(ax, ay) + 0.005, el: <Te key={'te' + i} p={S(ax, ay, zCol)} dm={dm} db={[0, 0, -1]} r={rr} mat="ferro" /> });
  }
  // coletor principal (fundo) + ramais laterais / segunda linha
  const xIni = pos.some((q) => q[2] === 'e') ? xL : e + 0.18, xFim = LW + 0.35;
  meio.push({ p: prof(xIni, yCol) - 0.02, el: <g key="col"><Tubo a={S(xIni, yCol, zCol)} b={S(xFim, yCol, zCol)} r={rr} mat="t_aco" /><Plugue p={S(xIni, yCol, zCol)} d={eixoL([-1, 0, 0])} r={rr} mat="ferro" /></g> });
  const ys = (lado) => pos.filter((q) => q[2] === lado).map((q) => q[1]);
  if (ys('e').length) { const y1 = Math.max(...ys('e')); meio.push({ p: prof(xL, y1) - 0.02, el: <g key="cole"><Tubo a={S(xL, yCol, zCol)} b={S(xL, y1, zCol)} r={rr} mat="t_aco" /><Plugue p={S(xL, y1, zCol)} d={eixoL([0, 1, 0])} r={rr} mat="ferro" /></g> }); }
  if (ys('d').length) { const y1 = Math.max(...ys('d')); meio.push({ p: prof(xR, y1) - 0.02, el: <g key="cold"><Tubo a={S(xR, yCol, zCol)} b={S(xR, y1, zCol)} r={rr} mat="t_aco" /><Plugue p={S(xR, y1, zCol)} d={eixoL([0, 1, 0])} r={rr} mat="ferro" /></g> }); }
  if (pos.some((q) => q[2] === 'f2')) {
    meio.push({ p: prof(xL, yF2) - 0.02, el: <g key="colf2"><Tubo a={S(e + 0.18, yF2, zCol)} b={S(xR, yF2, zCol)} r={rr} mat="t_aco" /><Tubo a={S(xR, yF2, zCol)} b={S(xR, yCol, zCol)} r={rr} mat="t_aco" /><Plugue p={S(e + 0.18, yF2, zCol)} d={eixoL([-1, 0, 0])} r={rr} mat="ferro" /></g> });
    // gradil central separando as duas fileiras
    const ym = LD / 2;
    fundo.push(<polygon key="grad" points={pts([[e, ym, piso], [LW - e, ym, piso], [LW - e, ym, 1.2], [e, ym, 1.2]])} fill="#cfe0f2" fillOpacity="0.2" stroke="#1e6fe0" strokeWidth="1.6" />);
  }
  // rede líquida (B190): coletor baixo pela frente + por cilindro tê, válvula, mangote e adaptadora
  if (c.tomada || c.ligLiq) {
    const yLq = LD - e - 0.12, zLq = piso + 0.18, rl = rr * 0.9, dYi = eixoL([0, -1, 0]);
    const xs = pos.map((q) => q[0]), x0 = Math.min(...xs), xF = LW + 0.35;
    meio.push({ p: prof(x0, yLq) + 0.4, el: <g key="lqc"><Tubo a={S(x0, yLq, zLq)} b={S(xF, yLq, zLq)} r={rl * 0.8} mat="t_aco" /></g> });
    pos.forEach(([x, y], i) => {
      const yC = y + t.D / 2 + 0.02, yV = yLq - (yLq - yC) * 0.35, zT = piso + t.L * 0.78;
      meio.push({ p: prof(x, yLq) + 0.41, el: <g key={'lq' + i}>{i === pos.indexOf(pos.find((q) => q[0] === x0)) ? <Cotovelo p={S(x, yLq, zLq)} d1={dX.map((v) => v)} d2={dYi} r={rl} mat="ferro" /> : <Te p={S(x, yLq, zLq)} dm={dX} db={dYi} r={rl} mat="ferro" />}<Tubo a={S(x, yLq, zLq)} b={S(x, yV, zLq)} r={rl * 0.7} mat="t_aco" /><Valvula p={S(x, yV, zLq)} d={dYi} r={rl * 0.7} punho="azul" /><Flexivel a={S(x, yV - 0.08, zLq)} b={S(x, yC, zT)} r={rl * 0.6} /><Tubo a={S(x, yC, zT)} b={S(x, yC - 0.06, zT)} r={rl * 0.65} mat="latao" /></g> });
    });
    if (c.tomada) meio.push({ p: prof(xF, yLq) + 0.5, el: <EQUIPAMENTOS.tomada.C key="tomA" p={S(xF + 0.2, yLq, zLq + 0.35)} s={rr * 2.2} d={dX} /> });
  }
  for (const x of [e + 0.08, LW - e - 0.08]) meio.push({ p: prof(x, yCol) - 0.01, el: <Cantoneira key={'ca' + x} p={S(x, yCol, zCol)} parede={S(x, e, zCol)} s={rr} /> });
  void gradil; void n;
  // conjunto de regulagem dentro do abrigo; só um trecho de tubo sai para a rede
  const reg = c.regulagem || 'A';
  // o conjunto cabe no vão interno do abrigo (comprimido se o abrigo for curto)
  const vaoInt = LW - 2 * e - 0.1, scA = Math.min(1, vaoInt / asm);
  const X = (dx) => LW - e - 0.05 - (asm - dx) * scA;
  const P = (dx) => S(X(dx), yCol, zCol);
  const asmEls = [<Valvula key="v1" p={P(0.12)} d={dX} r={rr} />];
  if (reg === 'A') { asmEls.push(<EQUIPAMENTOS.regulador.C key="ra" p={P(0.5)} s={rr * 2.1} d={dX} />, <Luva key="u" p={P(0.85)} d={dX} r={rr} mat="ferro" uniao />, <Valvula key="v2" p={P(1.08)} d={dX} r={rr} />); }
  if (reg === 'B') { asmEls.push(<EQUIPAMENTOS.regulador.C key="rb1" p={P(0.45)} s={rr * 2.1} d={dX} />, <Manometro key="mb1" p={P(0.62)} s={rr * 1.3} />, <EQUIPAMENTOS.regulador.C key="rb2" p={P(0.85)} s={rr * 2.1} d={dX} />, <Manometro key="mb2" p={P(1.02)} s={rr * 1.3} />, <Luva key="u" p={P(1.2)} d={dX} r={rr} mat="ferro" uniao />, <Valvula key="v2" p={P(1.4)} d={dX} r={rr} />); }
  if (reg === 'C') { asmEls.push(<EQUIPAMENTOS.regulador.C key="rc" p={P(0.45)} s={rr * 2.1} d={dX} />, <Te key="tc" p={P(0.78)} dm={dX} db={[0, 0, 1]} r={rr} mat="ferro" />, <Manometro key="mc" p={S(X(0.78), yCol, zCol + 0.05)} s={rr * 1.3} />, <Luva key="u" p={P(1.0)} d={dX} r={rr} mat="ferro" uniao />, <Valvula key="v2" p={P(1.25)} d={dX} r={rr} />); }
  meio.push({ p: prof(X(0.6), yCol) + 0.3, el: <g key="asm">{asmEls}</g> });
  // extintores (2 x PQS) do lado de fora
  for (const [i, dy] of [[0, 0.25], [1, 0.45]]) { const q = S(LW + 0.18, LD - dy, 0); meio.push({ p: prof(LW + 0.18, LD - dy) + 0.5, el: <Extintor key={'ex' + i} c={q} k={k} /> }); }
  // montagem final
  fundo.forEach((x) => els.push(x));
  meio.sort((a, b) => a.p - b.p).forEach((m) => els.push(m.el));
  frente.forEach((x) => els.push(x));
  els.push(<polygon key="laje" points={pts([[-0.05, -0.05, H], [LW + 0.05, -0.05, H], [LW + 0.05, LD + 0.1, H], [-0.05, LD + 0.1, H]])} fill="#bdb6a8" fillOpacity="0.28" stroke="#6f685c" strokeWidth="1.3" />);
  // cotas
  const un = (v) => { const q = pj(v); const L = Math.hypot(...q); return [q[0] / L, q[1] / L]; };
  const W2 = (Xw, Yw, z) => T(proj3([origem[0] + Xw, origem[1] + Yw, origem[2] + z]));
  els.push(<Cota k="cw" A={W2(0, EY, 0)} B={W2(EX, EY, 0)} v={un([0, 1, 0])} off={22} texto={`${fmtM(EX)} m`} fs={fs} />);
  els.push(<Cota k="cd" A={W2(EX, 0, 0)} B={W2(EX, EY, 0)} v={un([1, 0, 0])} off={22} texto={`${fmtM(EY)} m`} fs={fs} />);
  els.push(<Cota k="ch" A={W2(0, EY, piso)} B={W2(0, EY, H)} v={un([-1, 0, 0])} off={18} texto={`${fmtM(h)} m`} fs={fs} />);
  const cantos = [W2(0, 0, 0), W2(EX, 0, 0), W2(EX, EY, 0), W2(0, EY, 0)];
  const yb = Math.max(...cantos.map((q) => q[1])), xc = (Math.min(...cantos.map((q) => q[0])) + Math.max(...cantos.map((q) => q[0]))) / 2;
  const nomeReg = { A: 'regulador Imar (baixa pressão)', B: 'regulador Clesse (alta pressão)', C: 'regulador Aliança (alta pressão)' }[reg];
  void xc; void yb; void nomeReg;
  return <g>{els}</g>;
}

function CentralTela({ c: c0, origem, T, k, fs = 11, sel, labOff = {} }) {
  const Lc = layoutCentral(c0);
  const c = Lc.c;
  const { t, n, horiz, FW, FD, RW, RD, casa, h, hCasa, tanques } = Lc;
  const eq = { filtro: c.filtro, vap: c.vap };
  const rot = (c.rot || 0) % 4;
  const [EX, EY] = rot % 2 ? [RD, RW] : [RW, RD];
  const L2W = (x, y) => (rot === 0 ? [x, y] : rot === 1 ? [RD - y, x] : rot === 2 ? [RW - x, RD - y] : [y, RW - x]);
  const S = (x, y, z) => { const [X, Y] = L2W(x, y); return T(proj3([origem[0] + X, origem[1] + Y, origem[2] + z])); };
  const W = (X, Y, z) => T(proj3([origem[0] + X, origem[1] + Y, origem[2] + z]));
  const pts = (arr) => arr.map((q) => S(...q).map((v) => v.toFixed(1)).join(',')).join(' ');
  const eixoL = (v) => { const [a0, b0] = L2W(0, 0), [a1, b1] = L2W(v[0], v[1]); return [a1 - a0, b1 - b0, v[2] || 0]; };
  const prof = (x, y) => { const [X, Y] = L2W(x, y); return X + Y; };
  const perto = (nl) => { const d = eixoL([nl[0], nl[1], 0]); return d[0] + d[1] > 0; };
  const e = 0.15;
  const els = [], fundo = [], frente = [], meio = [];
  if (sel) els.push(<polygon key="sel" points={pts([[-0.1, -0.1, 0], [RW + 0.1, -0.1, 0], [RW + 0.1, RD + 0.1, 0], [-0.1, RD + 0.1, 0]])} fill="none" stroke="#38bdf8" strokeWidth="6" opacity="0.5" />);
  const enterr = c.local === 'enterrado', aterr = c.local === 'aterrado', soterr = enterr || aterr;
  // base de concreto (ou solo, quando o tanque é enterrado/aterrado)
  if (soterr) {
    els.push(<polygon key="solo" points={pts([[-0.3, -0.3, 0], [RW + 0.3, -0.3, 0], [RW + 0.3, RD + 0.3, 0], [-0.3, RD + 0.3, 0]])} fill="#d9c7a3" fillOpacity="0.55" stroke="#8a6d3b" strokeWidth="0.9" strokeDasharray="6 4" />);
  } else {
  els.push(<polygon key="r1" points={pts([[RW, 0, -e], [RW, RD, -e], [RW, RD, 0], [RW, 0, 0]])} fill="#a9a7a0" stroke="#6f6d67" strokeWidth="0.8" />);
  els.push(<polygon key="r2" points={pts([[0, RD, -e], [RW, RD, -e], [RW, RD, 0], [0, RD, 0]])} fill="#c4c2bb" stroke="#6f6d67" strokeWidth="0.8" />);
  els.push(<polygon key="r0" points={pts([[0, 0, -e], [0, RD, -e], [0, RD, 0], [0, 0, 0]])} fill="#b6b4ad" stroke="#6f6d67" strokeWidth="0.8" />);
  els.push(<polygon key="r3" points={pts([[0, 0, 0], [RW, 0, 0], [RW, RD, 0], [0, RD, 0]])} fill="#dddbd4" stroke="#6f6d67" strokeWidth="0.9" />);
  }
  // painel de tela (alambrado) entre A e B (coordenadas locais)
  const estacas = (key, A, B) => {
    const out = [], comp = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, np = Math.max(1, Math.round(comp / 1.5));
    const P = (sv, z) => [A[0] + ((B[0] - A[0]) * sv) / comp, A[1] + ((B[1] - A[1]) * sv) / comp, z];
    for (let i = 0; i <= np; i++) { const a = S(...P((comp * i) / np, 0)), b = S(...P((comp * i) / np, 0.8)); out.push(<line key={key + 'e' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#b45309" strokeWidth="2.4" strokeLinecap="round" />); }
    for (let i = 0; i < np; i++) { const a = S(...P((comp * i) / np, 0.72)), b = S(...P((comp * (i + 1)) / np, 0.72)), m = S(...P((comp * (i + 0.5)) / np, 0.55)); out.push(<path key={key + 'c' + i} d={`M${a[0]},${a[1]} Q${m[0]},${m[1]} ${b[0]},${b[1]}`} fill="none" stroke="#e11d48" strokeWidth="1.3" strokeDasharray="3 2" />); }
    return <g key={key + 'eg'}>{out}</g>;
  };
  const tela = (key, A, B, portao) => {
    if (soterr) return estacas(key, A, B);
    const out = [];
    const comp = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / comp, uy = (B[1] - A[1]) / comp;
    const P = (sv, z) => [A[0] + ux * sv, A[1] + uy * sv, z];
    out.push(<polygon key={key + 'f'} points={pts([P(0, 0), P(comp, 0), P(comp, h), P(0, h)])} fill="#b9c7d2" fillOpacity="0.1" stroke="none" />);
    const passo = 0.16;
    for (let s0 = passo; s0 < comp + h; s0 += passo) {
      const a1 = S(...P(Math.min(s0, comp), Math.max(0, s0 - comp))), b1 = S(...P(Math.max(0, s0 - h), Math.min(h, s0)));
      const a2 = S(...P(Math.max(0, comp - s0), Math.max(0, s0 - comp))), b2 = S(...P(Math.min(comp, comp - s0 + h), Math.min(h, s0)));
      out.push(<line key={key + 'm' + s0.toFixed(2)} x1={a1[0]} y1={a1[1]} x2={b1[0]} y2={b1[1]} stroke="#6f8494" strokeWidth="0.35" opacity="0.75" />);
      out.push(<line key={key + 'n' + s0.toFixed(2)} x1={a2[0]} y1={a2[1]} x2={b2[0]} y2={b2[1]} stroke="#6f8494" strokeWidth="0.35" opacity="0.75" />);
    }
    const np = Math.max(1, Math.round(comp / 2.3));
    for (let i = 0; i <= np; i++) { const a = S(...P((comp * i) / np, 0)), b = S(...P((comp * i) / np, h + 0.05)); out.push(<line key={key + 'p' + i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#3e4b55" strokeWidth="2.2" strokeLinecap="round" />); }
    const ta = S(...P(0, h)), tb = S(...P(comp, h));
    out.push(<line key={key + 't'} x1={ta[0]} y1={ta[1]} x2={tb[0]} y2={tb[1]} stroke="#3e4b55" strokeWidth="1.6" />);
    if (portao != null) {
      const g0 = portao, g1 = portao + 1.0;
      out.push(<polygon key={key + 'g'} points={pts([P(g0, 0.03), P(g1, 0.03), P(g1, h), P(g0, h)])} fill="none" stroke="#1e6fe0" strokeWidth="2.6" strokeLinejoin="round" />);
    }
    return <g key={key + 'gg'}>{out}</g>;
  };
  // casa de equipamentos (alvenaria, laje, TRRF 2h)
  const parede = (key, A, B, transp) => {
    const out = [<polygon key={key} points={pts([[A[0], A[1], 0], [B[0], B[1], 0], [B[0], B[1], hCasa], [A[0], A[1], hCasa]])} fill="#c7c3ba" fillOpacity={transp ? 0.32 : 1} stroke="#7d776b" strokeWidth="1" />];
    for (let z = 0.2; z < hCasa; z += 0.2) { const a = S(A[0], A[1], z), b = S(B[0], B[1], z); out.push(<line key={key + z.toFixed(1)} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#8c8678" strokeWidth="0.45" opacity={transp ? 0.35 : 0.9} />); }
    return <g key={key + 'g'}>{out}</g>;
  };
  const faces = [
    { nl: [0, -1], el: (tr) => tela('t0', [0, 0], [FW, 0], FW - 1.4) },
    { nl: [-1, 0], el: (tr) => tela('t1', [0, 0], [0, FD], 0.4) },
    { nl: [1, 0], el: (tr) => tela('t2', [FW, 0], [FW, FD], null) },
  ];
  if (!casa) faces.push({ nl: [0, 1], el: () => tela('t3', [0, FD], [FW, FD], null) });
  else {
    faces.push({ nl: [0, -1], el: (tr) => parede('c0', [0, FD], [FW, FD], tr), casa: true });
    faces.push({ nl: [-1, 0], el: (tr) => parede('c1', [0, FD], [0, RD], tr), casa: true });
    faces.push({ nl: [1, 0], el: (tr) => parede('c2', [FW, FD], [FW, RD], tr), casa: true });
    faces.push({ nl: [0, 1], el: (tr) => parede('c3', [0, RD], [FW, RD], tr), casa: true });
  }
  for (const f of faces) (perto(f.nl) ? frente : fundo).push(f.el(perto(f.nl)));
  // paredes internas entre módulos (projetos com mais de um módulo)
  // tanques + coletor de fase vapor até a casa
  const rr = Math.max(2, k * 0.035);
  const dY = eixoL([0, 1, 0]), dX = eixoL([1, 0, 0]);
  const xCol = FW / 2;
  tanques.forEach(([x, y], i) => {
    if (soterr) {
      const Dq = Lc.tt.D, zb = enterr ? -(Dq + 0.3) : 0;
      meio.push({ p: prof(x, y), el: <g key={'tq' + i} opacity={enterr ? 0.5 : 0.85}><Recipiente c={S(x, y, zb)} k={k} tipo={c.tanque} orient="h" eixo={rot % 2 ? 'y' : 'x'} semSapata tampa={enterr ? 0.3 : 0} /></g> });
      if (aterr) {
        const ex = rot % 2 ? Dq / 2 + 0.3 : Lc.tt.L / 2 + 0.3, ey = rot % 2 ? Lc.tt.L / 2 + 0.3 : Dq / 2 + 0.3, H = Dq + 0.3;
        const [X0, Y0] = [x - (rot % 2 ? ey : ex), y - (rot % 2 ? ex : ey)], [X1, Y1] = [x + (rot % 2 ? ey : ex), y + (rot % 2 ? ex : ey)];
        meio.push({ p: prof(x, y) + 0.01, el: <g key={'mt' + i} opacity="0.55"><polygon points={pts([[X1, Y0, 0], [X1, Y1, 0], [X1, Y1, H], [X1, Y0, H]])} fill="#b08d57" stroke="#7c5e2e" /><polygon points={pts([[X0, Y1, 0], [X1, Y1, 0], [X1, Y1, H], [X0, Y1, H]])} fill="#c9a66b" stroke="#7c5e2e" /><polygon points={pts([[X0, Y0, H], [X1, Y0, H], [X1, Y1, H], [X0, Y1, H]])} fill="#d9bc85" stroke="#7c5e2e" /></g> });
      }
      return;
    }
    meio.push({ p: prof(x, y), el: <Recipiente key={'tq' + i} c={S(x, y, 0)} k={k} tipo={c.tanque} orient={horiz ? 'h' : 'v'} eixo={horiz && rot % 2 ? 'y' : 'x'} /> });
  });
  if (n) {
    // tubulação da central: branca com conexões laranja
    const Dp = horiz ? Lc.tt.D : t.D;
    const xs = tanques.map((q) => q[0]), ys = tanques.map((q) => q[1]);
    const emY = Lc.cols === 1 && n > 1; // tanques enfileirados ao longo de Y
    // P(u, w): ponto no eixo do coletor (u = ao longo da fila, w = coordenada fixa)
    const P = (u, w, z) => (emY ? S(w, u, z) : S(u, w, z));
    const PR = (u, w) => (emY ? prof(w, u) : prof(u, w));
    const dU = emY ? dY : dX, dUn = emY ? eixoL([0, -1, 0]) : eixoL([-1, 0, 0]);
    const dW = emY ? dX : dY, dWn = emY ? eixoL([-1, 0, 0]) : eixoL([0, -1, 0]);
    const us = emY ? ys : xs, ws = emY ? xs : ys;
    const uMin = Math.min(...us), uMax = Math.max(...us);
    // coletor de fase vapor do lado da frente (w maior), seguindo até a casa / saída
    const wC = Math.max(...ws) + Dp / 2 + 0.3, zC = 0.35;
    const uFim = emY ? (casa ? FD + 0.55 : FD + 0.2) : Math.max(uMax, FW * 0.85);
    meio.push({ p: PR(uMin, wC) - 0.01, el: <Tubo key="col" a={P(uMin, wC, zC)} b={P(uFim, wC, zC)} r={rr} mat="branco" /> });
    if (!emY) {
      const yF = casa ? FD + 0.55 : wC;
      if (casa) meio.push({ p: prof(uFim, wC), el: <g key="colc"><Tubo a={S(uFim, wC, zC)} b={S(uFim, yF, zC)} r={rr} mat="branco" /><Cotovelo p={S(uFim, wC, zC)} d1={dUn} d2={dY} r={rr} mat="laranja" /></g> });
      else meio.push({ p: prof(uFim, wC), el: <Tubo key="cols" a={S(uFim, wC, zC)} b={S(FW + 0.35, wC, zC)} r={rr} mat="branco" /> });
    }
    tanques.forEach(([x, y], i) => {
      const u = emY ? y : x, w = emY ? x : y;
      meio.push({ p: PR(u, w) + 0.02, el: <Tubo key={'rm' + i} a={P(u, w + Dp * 0.3, zC)} b={P(u, wC, zC)} r={rr * 0.8} mat="branco" /> });
      meio.push({ p: PR(u, wC) + 0.015, el: Math.abs(u - uMin) < 1e-6 ? <Cotovelo key={'cj' + i} p={P(u, wC, zC)} d1={dU} d2={dWn} r={rr} mat="laranja" /> : <Te key={'tj' + i} p={P(u, wC, zC)} dm={dU} db={dWn} r={rr} mat="laranja" /> });
      meio.push({ p: PR(u, wC) + 0.01, el: <Valvula key={'vt' + i} p={P(u, (w + Dp * 0.3 + wC) / 2, zC)} d={dW} r={rr * 0.8} /> });
    });
    // rede líquida: tomada de abastecimento a distância (fora da tela) até cada tanque, pelo lado de trás
    if (c.tomada || c.ligLiq) {
      // rede líquida pela frente dos tanques (lado visível no isométrico)
      const wL = Math.max(...ws) + Dp / 2 + 0.35, zL = 0.12, uP = -1.0;
      meio.push({ p: PR(uP, wL) + 0.01, el: <g key="liq"><Tubo a={P(uP, wL, zL)} b={P(uMax, wL, zL)} r={rr * 0.9} mat="branco" /></g> });
      tanques.forEach(([x, y], i) => {
        const u = emY ? y : x, w = emY ? x : y;
        const fim = Math.abs(u - uMax) < 1e-6;
        // por tanque: tê no coletor líquido + niple + válvula esfera + mangueira Fluxos 1" + adaptadora ACME no tanque
        const wT = w + Dp * 0.32, wV = wL + (wT - wL) * 0.3, wM = wL + (wT - wL) * 0.5, dWi = dW.map((v) => -v);
        meio.push({ p: PR(u, wL) + 0.02, el: <g key={'lq' + i}><Tubo a={P(u, wL, zL)} b={P(u, wM, zL)} r={rr * 0.7} mat="branco" />{fim ? <Cotovelo p={P(u, wL, zL)} d1={dUn} d2={dWi} r={rr * 0.9} mat="laranja" /> : <Te p={P(u, wL, zL)} dm={dU} db={dWi} r={rr * 0.9} mat="laranja" />}<Valvula p={P(u, wV, zL)} d={dWi} r={rr * 0.75} punho="azul" /><Flexivel a={P(u, wM, zL)} b={P(u, wT, zL + 0.3)} r={rr * 0.6} /><Tubo a={P(u, wT, zL + 0.3)} b={P(u, wT - Dp * 0.08, zL + 0.3)} r={rr * 0.65} mat="latao" /></g> });
      });
      if (c.tomada) meio.push({ p: PR(uP, wL) - 0.02, el: <EQUIPAMENTOS.tomada.C key="tom" p={P(uP - 0.2, wL, 0.55)} s={rr * 2.2} d={dUn} /> });
    }
    // Pit Stop (abastecimento de empilhadeiras): cavalete com bomba ao lado da central, ligado pela fase líquida
    if (c.pit && c.pit !== 'nao') {
      const wP = Math.min(...ws) - Dp / 2 - 0.6, uP = uMax + 1.6, zL = 0.15;
      meio.push({ p: PR(uP, wP) - 0.02, el: <g key="pitl"><Tubo a={P(uMax, wP, zL)} b={P(uP, wP, zL)} r={rr * 0.8} mat="branco" /><Tubo a={P(uMax, wP, zL)} b={P(uMax, Math.min(...ws) - Dp * 0.32, zL)} r={rr * 0.7} mat="branco" /><Cotovelo p={P(uMax, wP, zL)} d1={dU} d2={dW} r={rr * 0.8} mat="laranja" /></g> });
      meio.push({ p: PR(uP, wP) + 0.05, el: <PitStop key="pit" c={P(uP + 0.35, wP, 0)} k={k} /> });
    }
  }
  if (casa) {
    const yE = FD + 1.0;
    const nX2 = eixoL([-1, 0, 0]);
    const itens = [];
    if (eq.filtro) itens.push('filtro');
    for (let i = 0; i < eq.vap; i++) itens.push('vap');
    if (c.bloqueador) itens.push('bloq');
    itens.push('reg');
    const passo = FW / (itens.length + 1);
    meio.push({ p: prof(0.3, yE) - 0.02, el: <Tubo key="lq" a={S(passo * 0.6, yE + 0.55, 0.55)} b={S(FW * 0.85, yE + 0.55, 0.55)} r={rr * 0.9} mat="branco" /> });
    meio.push({ p: prof(FW * 0.85, yE + 0.55), el: <g key="ls"><Tubo a={S(FW * 0.85, yE + 0.55, 0.55)} b={S(FW * 0.85, RD + 0.15, 0.55)} r={rr * 0.9} mat="branco" /><Cotovelo p={S(FW * 0.85, yE + 0.55, 0.55)} d1={nX2} d2={dY} r={rr * 0.9} mat="laranja" /></g> });
    itens.forEach((it, i) => {
      const x = passo * (i + 1);
      const pr = prof(x, yE);
      if (it === 'filtro') meio.push({ p: pr, el: <FiltroVaso key={'f' + i} c={S(x, yE, 0)} k={k} /> });
      if (it === 'vap') meio.push({ p: pr, el: <Vaporizador key={'v' + i} c={S(x, yE, 0)} k={k} /> });
      if (it === 'bloq') meio.push({ p: pr, el: <Bloqueador key={'bl' + i} c={S(x, yE + 0.55, 0.2)} k={k} /> });
      if (it === 'reg') meio.push({ p: pr, el: <EQUIPAMENTOS.regulador.C key={'r' + i} p={S(x, yE + 0.55, 0.55)} s={rr * 2.4} d={dX} /> });
    });
  }
  // extintores junto ao portão
  [0, 1].forEach((i) => { const x = FW - 0.9 + i * 0.25; meio.push({ p: prof(x, -0.3) + 9, el: <Extintor key={'ex' + i} c={S(x, -0.35, 0)} k={k} /> }); });
  fundo.forEach((x) => els.push(x));
  meio.sort((a, b) => a.p - b.p).forEach((m) => els.push(m.el));
  frente.forEach((x) => els.push(x));
  if (casa) els.push(<polygon key="laje" points={pts([[-0.05, FD - 0.05, hCasa], [FW + 0.05, FD - 0.05, hCasa], [FW + 0.05, RD + 0.05, hCasa], [-0.05, RD + 0.05, hCasa]])} fill="#bdb6a8" fillOpacity="0.3" stroke="#6f685c" strokeWidth="1.3" />);
  // cotas
  const un = (v) => { const q = pj(v); const L = Math.hypot(...q); return [q[0] / L, q[1] / L]; };
  els.push(<Cota k="cw" A={W(0, EY, -e)} B={W(EX, EY, -e)} v={un([0, 1, 0])} off={22} texto={`base ${fmtM(EX)} m`} fs={fs} />);
  els.push(<Cota k="cd" A={W(EX, 0, -e)} B={W(EX, EY, -e)} v={un([1, 0, 0])} off={22} texto={`base ${fmtM(EY)} m`} fs={fs} />);
  const [qx0, qy0] = L2W(0, 0), [qx1, qy1] = L2W(FW, FD);
  const X0 = Math.min(qx0, qx1), X1 = Math.max(qx0, qx1), Y0 = Math.min(qy0, qy1), Y1 = Math.max(qy0, qy1);
  const hT = soterr ? 0.8 : h, nT = soterr ? 'área' : 'tela';
  els.push(<Cota k="tw" A={W(X0, Y0, hT)} B={W(X1, Y0, hT)} v={un([0, 0, 1])} off={16} texto={`${nT} ${fmtM(X1 - X0)} m`} fs={fs} />);
  els.push(<Cota k="td" A={W(X0, Y0, hT)} B={W(X0, Y1, hT)} v={un([0, 0, 1])} off={16} texto={`${nT} ${fmtM(Y1 - Y0)} m`} fs={fs} />);
  if (soterr) {
    const [tx, ty] = W(EX / 2, EY + 0.6, 0);
    const oL = labOff['ce' + c0.id];
    els.push(<g key="entg" data-arrastar={'ce' + c0.id} transform={oL ? `translate(${oL[0]} ${oL[1]})` : undefined} style={{ cursor: 'move' }}><text key="enttx" x={tx} y={ty + fs * 4.2} textAnchor="middle" fontSize={fs * 0.95} fontWeight="700" fill="#7c2d12">{enterr ? 'TANQUE ENTERRADO · recobrimento mín. 0,30 m' : 'TANQUE ATERRADO · recobrimento mín. 0,30 m'}</text>
    <text key="enttx2" x={tx} y={ty + fs * 5.4} textAnchor="middle" fontSize={fs * 0.8} fill="#7c2d12">área delimitada com estacas e correntes · afastamentos medidos da válvula de segurança, enchimento e nível</text></g>);
  }
  const itensEq = [eq.filtro && 'filtro P90', eq.vap > 0 && `${eq.vap} vaporizador${eq.vap > 1 ? 'es' : ''} ${c.vapCap} kg/h`, c.bloqueador && 'bloqueador de líquido', c.tomada && 'tomada de abastecimento a distância (rede líquida)', c.pit === 'central' && 'Pit Stop interligado (empilhadeiras)'].filter(Boolean);
  const leg = `${n} x ${t.nome}${horiz ? 'H' : 'V'}${itensEq.length ? ' + ' + itensEq.join(' + ') : ''}`;
  const cantos = [W(0, 0, -e), W(EX, 0, -e), W(EX, EY, -e), W(0, EY, -e)];
  const yb = Math.max(...cantos.map((q) => q[1])), xc = (Math.min(...cantos.map((q) => q[0])) + Math.max(...cantos.map((q) => q[0]))) / 2;
  void xc; void yb; void leg;
  return <g>{els}</g>;
}

const pad2 = (n) => String(n).padStart(2, '0');
const fmtQtd = (q) => (Number.isInteger(q) ? q : String(Math.round(q * 10) / 10).replace('.', ','));
const fmtData = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

const Sheet = forwardRef(function Sheet({ model, dados, lista }, ref) {
  // depois de desenhar, mede tudo o que foi desenhado (equipamentos, etiquetas, cotas) e encaixa dentro do quadro do desenho
  const gDes = useRef(null);
  const [aj, setAj] = useState(null);
  useLayoutEffect(() => {
    const g = gDes.current; if (!g) return;
    let b; try { b = g.getBBox(); } catch { return; }
    if (!b || b.width < 1 || b.height < 1) return; // folha escondida (impressão)
    const X0 = GX0 + 14, X1 = GX1 - 14, Y0 = GY0 + 14, Y1 = GY1 - 70; // embaixo ficam as legendas
    const k = Math.min(1, (X1 - X0) / b.width, (Y1 - Y0) / b.height);
    const w = b.width * k, h = b.height * k;
    // só mexe se algo saiu do quadro; senão mantém onde está
    const fora = b.x < X0 - 0.5 || b.y < Y0 - 0.5 || b.x + b.width > X1 + 0.5 || b.y + b.height > Y1 + 0.5;
    const novo = fora ? [k, X0 + (X1 - X0 - w) / 2 - b.x * k, Y0 + (Y1 - Y0 - h) / 2 - b.y * k] : [1, 0, 0];
    const at = aj || [1, 0, 0];
    if (Math.abs(novo[0] - at[0]) > 0.002 || Math.abs(novo[1] - at[1]) > 0.5 || Math.abs(novo[2] - at[2]) > 0.5) setAj(novo);
  });
  const pos = layout(model);
  const posFit = { ...pos };
  pontosCentrais(model).forEach((q, i) => { posFit['__c' + i] = q; });
  // reserva margem para notas
  const hasNotes = Object.values(model.nodes).some((n) => n.nota);
  const m = hasNotes ? 150 : 70;
  const { T } = fitTransform(model, posFit, { x: GX0 + m, y: GY0 + m * 0.8, w: GX1 - GX0 - 2 * m, h: GY1 - GY0 - 2 * m * 0.8 - 60 }, dados.escalaMax || 260);
  const F = FAMILIAS[dados.familia];
  const linhas = [];
  const blocos = lista?.pontos?.length > 1 ? [...lista.pontos.map((p) => ({ titulo: p.rede.nome.toUpperCase(), lista: p.lista })), ...(lista.linhas.some((l) => l.extra) ? [{ titulo: 'PEÇAS AVULSAS', lista: { linhas: lista.linhas.filter((l) => l.extra) } }] : [])] : [{ titulo: null, lista }];
  for (const b of blocos) {
    const linhas0 = b.lista?.linhas || [];
    if (b.titulo) linhas.push({ cab: '■ ' + b.titulo });
    const temC = new Set(linhas0.map((l) => l.grupo)).size > 1;
    linhas0.forEach((l, i) => {
      if (temC && (i === 0 || linhas0[i - 1].grupo !== l.grupo)) linhas.push({ cab: tituloGrupo(l.grupo, b.lista).toUpperCase() });
      linhas.push(l);
    });
  }
  // quebra descrições longas em mais de uma linha, ajustando a fonte para caber no quadro
  const larg = TX1 - TX0 - 18, alt = GY1 - 40 - 318 + 16;
  const montar = (f) => {
    const maxC = Math.floor((larg - f * 2.2) / (f * 0.6));
    const out = [];
    for (const l of linhas) {
      if (l.cab) { out.push({ cab: l.cab }); continue; }
      const pre = `${pad2(fmtQtd(l.qtd))} ${l.un}  ${l.cod || '—'} `;
      const partes = wrap(`${pre}${(l.desc || '').toUpperCase()}${l.estimado ? ' ≈' : ''}`, maxC);
      partes.forEach((t, i) => out.push({ t, cont: i > 0 }));
    }
    return out;
  };
  let fsL = 10.5, rows = montar(fsL);
  while (fsL > 5.6 && rows.length * fsL * 1.42 > alt) { fsL -= 0.3; rows = montar(fsL); }
  const step = fsL * 1.42;
  const txt = { fontFamily: 'Arial, Helvetica, sans-serif', fontStyle: 'italic', fill: '#222' };
  const end = (dados.endereco || '').toUpperCase();
  const endL = wrap(end, 52);
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${SHEET_W} ${SHEET_H}`} width="100%" style={{ display: 'block', background: '#fff' }}>
      <DefsPecas />
      <rect x="0" y="0" width={SHEET_W} height={SHEET_H} fill="#fff" />
      <clipPath id="gclip"><rect x={GX0} y={GY0} width={GX1 - GX0} height={GY1 - GY0} /></clipPath>
      <g clipPath="url(#gclip)"><IsoGrid x0={GX0} y0={GY0} x1={GX1} y1={GY1} s={15} offX={GX0} offY={GY0} /></g>
      <rect x={GX0} y={GY0} width={TX1 - GX0} height={GY1 - GY0} fill="none" stroke="#222" strokeWidth="1.4" />
      <line x1={GX1} y1={GY0} x2={GX1} y2={GY1} stroke="#222" strokeWidth="1.4" />
      {/* carimbo */}
      {[72, 121, 146, 171, 196, 221, 246, 271, 296].map((y) => <line key={y} x1={TX0} y1={y} x2={TX1} y2={y} stroke="#222" strokeWidth="1" />)}
      <line x1={1208} y1={146} x2={1208} y2={171} stroke="#222" />
      <line x1={1208} y1={246} x2={1208} y2={271} stroke="#222" />
      <image href={LOGO} x={TX0 + 10} y={GY0 + 6} width={TX1 - TX0 - 20} height={((TX1 - TX0 - 20) * LOGO_H) / LOGO_W} />
      <text x={TX0 + 18} y={102} fontSize="22" {...txt} fill="#111">ISOMÉTRICO DE INSTALAÇÃO</text>
      <text x={TX1 - 8} y={118} fontSize="10" textAnchor="end" {...txt}>A.INS.004 V3 (2-2)</text>
      <text x={TX0 + 8} y={139} fontSize="11.5" {...txt}>CLIENTE: {(dados.cliente || '').toUpperCase()}</text>
      <text x={TX0 + 8} y={164} fontSize="11.5" {...txt}>CÓD: {dados.codigo || ''}</text>
      <text x={1216} y={164} fontSize="11.5" {...txt}>DATA: {fmtData(dados.data)}</text>
      <text x={TX0 + 8} y={189} fontSize="11.5" {...txt}>Endereço: {endL[0] || ''}</text>
      <text x={TX0 + 8} y={214} fontSize="11.5" {...txt}>{endL.slice(1).join(' ')}</text>
      <text x={TX0 + 8} y={239} fontSize="11.5" {...txt}>Consultor: {dados.consultor || ''}</text>
      <text x={TX0 + 8} y={264} fontSize="11.5" {...txt}>Desenhado por: {dados.desenhista || ''}</text>
      <text x={1216} y={264} fontSize="11.5" {...txt}>{dados.revisao ? `Rev.: ${dados.revisao}` : ''}</text>
      <text x={TX0 + 18} y={290} fontSize="16" {...txt} fill="#111">LISTA DE PEÇAS REDE</text>
      {dados.aprovacao && dados.aprovacao.hash === hashModelo(model) && (() => {
        const ok = dados.aprovacao.status === 'aprovado', c = ok ? '#15803d' : '#b45309', x = GX0 + 14, y = GY0 + 14;
        return <g>
          <rect x={x} y={y} width="250" height="52" rx="6" fill="#fff" stroke={c} strokeWidth="2" />
          <text x={x + 10} y={y + 20} fontSize="13" fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill={c}>{ok ? '✓ APROVADO PELA REVISÃO' : '⚠ APROVADO PELO CONSULTOR COM RESSALVAS'}</text>
          <text x={x + 10} y={y + 38} fontSize="10" fontFamily="Arial, Helvetica, sans-serif" fill="#334155">{fmtData(dados.aprovacao.data.slice(0, 10))} · {dados.aprovacao.por}{ok ? '' : ` · ${dados.aprovacao.pendencias} pendência(s)`}</text>
        </g>;
      })()}
      <rect x={TX0 + 2} y={298} width={TX1 - TX0 - 4} height={GY1 - 300} fill="none" stroke="#222" strokeWidth="1" />
      {rows.map((l, i) => (l.cab
        ? <text key={i} x={TX0 + 8} y={318 + i * step} fontSize={fsL} fontWeight="700" {...txt} fontStyle="normal" fill="#0b3d91">{l.cab}</text>
        : <text key={i} x={TX0 + 8 + (l.cont ? fsL * 2.2 : 0)} y={318 + i * step} fontSize={fsL} {...txt}>{l.t}</text>
      ))}
      {(() => {
        const ls = Object.values(model.centrais || {}).flatMap((c) => wrap(descricaoCentral(c), 150));
        return ls.map((t, i) => {
          const y = GY1 - 10 - (ls.length - 1 - i) * 15;
          return (
            <g key={'dc' + i}>
              <rect x={GX0 + 6} y={y - 12} width={Math.min(t.length * 6.2 + 16, GX1 - GX0 - 12)} height={15} fill="#fff" fillOpacity="0.92" />
              <text x={GX0 + 14} y={y} fontSize="11" fontWeight="700" fontFamily="Arial" fill="#1b2430">{t}</text>
            </g>
          );
        });
      })()}
      <text x={TX0 + 8} y={GY1 - 10} fontSize="8.5" {...txt} fill="#666">Desenho esquemático — cotas em metros. Validar com profissional habilitado antes da execução.</text>
      {/* rede */}
      <g transform={aj && aj[0] !== 1 || (aj && (aj[1] || aj[2])) ? `translate(${aj[1]} ${aj[2]}) scale(${aj[0]})` : undefined}><g ref={gDes}><Rede model={model} pontos={lista?.pontos?.map((p) => p.rede)} pos={pos} T={T} fontScale={1} stroke={dados.estilo !== 'tecnico' ? 7 : 5} familia={dados.familia} projDiam={dados.diametro} pressao={dados.pressao} mostrarPressao={dados.mostrarPressao !== false} espacamento={dados.espacamento} suportes={dados.mostrarSuportes !== false} relevo={dados.estilo !== 'tecnico'} /></g></g>
      {dados.mostrarPressao !== false && (() => { const zp = zonasPressao(model, dados); const temC = Object.keys(model.centrais || {}).length; const dyDesc = Object.values(model.centrais || {}).flatMap((c) => wrap(descricaoCentral(c), 150)).length * 15 + (temC ? 4 : 0); const usados = new Set(Object.values(zp.zona)); if (!usados.size) return null;
        const itens = [temC && ['3,0 kgf/cm²', 'recipiente até o regulador de 1º estágio (dentro da central)'], ...['1,5 kgf/cm²', '280 mmca'].filter((z) => usados.has(z)).map((z) => [z, z === '280 mmca' ? 'após o regulador de 2º estágio / baixa pressão' : 'rede primária, até os reguladores de 2º estágio'])].filter(Boolean);
        return <g key="legp" transform={`translate(0 ${-dyDesc})`}>{itens.map(([z, t], i) => <g key={z}><rect x={GX0 + 14} y={GY1 - 18 - (itens.length - 1 - i) * 18} width={92} height={14} rx={7} fill={COR_PRESSAO[z]} /><text x={GX0 + 60} y={GY1 - 7.5 - (itens.length - 1 - i) * 18} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff" fontFamily="Arial">{z}</text><text x={GX0 + 112} y={GY1 - 7.5 - (itens.length - 1 - i) * 18} fontSize="9.5" fill="#333" fontFamily="Arial">{t}</text></g>)}</g>;
      })()}
    </svg>
  );
});

export default Sheet;

function Legenda({ model, familia, suportes }) {
  const nos = Object.values(model.nodes);
  const segs = Object.values(model.segs);
  const mat = familia === 'cobre' ? 'cobre' : familia === 'pead' ? 'preto' : familia === 'multicamada' ? 'latao' : 'ferro';
  const r = 2.4;
  const itens = [];
  const fams = [...new Set(segs.filter((s) => !s.existente).map((s) => s.f || familia))];
  for (const f of fams) itens.push(['tubo:' + f, (NOME_COR[COR_TUBO[f]] || 'Rede nova').replace(' — ', ' – ')]);
  if (segs.some((s) => s.oculto)) itens.push(['oculto:' + (fams[0] || familia), 'Enterrada / oculta (tracejada)']);
  if (segs.some((s) => s.existente)) itens.push(['exist', 'Rede existente']);
  if (segs.length > 1) itens.push(['cot', 'Cotovelo / curva']);
  if (nos.some((n) => n.tipo === 'interliga') || segs.length > 2) itens.push(['te', 'Tê / derivação']);
  if (!itens.length) return null;
  if (nos.some((n) => n.tipo === 'ponto' || n.tipo === 'valvula')) itens.push(['valv', 'Válvula esférica']);
  if (nos.some((n) => n.tipo === 'ponto' && !n.aparelho)) itens.push(['ponto', 'Ponto de consumo']);
  if (nos.some((n) => n.tipo === 'ponto' && n.aparelho)) itens.push(['flex', 'Flexível']);
  if (nos.some((n) => n.tipo === 'tampao')) itens.push(['plug', 'Tampão / plugue']);
  if (suportes && segs.some((s) => !s.existente)) itens.push(['sup', 'Suporte / abraçadeira']);
  if (segs.some((s) => (s.paredes || []).length)) itens.push(['par', 'Furo em alvenaria (passagem na parede)']);
  const lh = 28, w = 250, h = 28 + itens.length * lh;
  const x0 = GX0 + 12, y0 = GY1 - 12 - h;
  return (
    <g>
      <rect x={x0} y={y0} width={w} height={h} fill="#fff" stroke="#999" strokeWidth="0.8" rx="4" />
      <text x={x0 + 10} y={y0 + 18} fontSize="11" fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#222">LEGENDA</text>
      {itens.map(([k, t], i) => {
        const cx = x0 + 34, cy = y0 + 30 + i * lh + lh / 2;
        const X = pj([1, 0, 0]), Z = pj([0, 0, 1]);
        const a = [cx - X[0] * 14, cy - X[1] * 14], b = [cx + X[0] * 14, cy + X[1] * 14];
        let ic;
        if (k.startsWith('tubo:')) ic = <Tubo a={a} b={b} r={r} mat={COR_TUBO[k.slice(5)] || 'amarelo'} />;
        else if (k.startsWith('oculto:')) ic = <Tubo a={a} b={b} r={r} mat={COR_TUBO[k.slice(7)] || 'amarelo'} oculto />;
        else if (k === 'exist') ic = <Tubo a={a} b={b} r={r} mat="verde" />;
        else if (k === 'cot') ic = <g><Tubo a={[cx - X[0] * 16, cy - X[1] * 16]} b={[cx - X[0] * 5, cy - X[1] * 5]} r={r} mat="amarelo" /><Tubo a={[cx, cy - 5]} b={[cx, cy - 12]} r={r} mat="amarelo" /><Cotovelo p={[cx, cy]} d1={[-1, 0, 0]} d2={[0, 0, 1]} r={r} mat={mat} /></g>;
        else if (k === 'te') ic = <g><Tubo a={a} b={b} r={r} mat="amarelo" /><Te p={[cx, cy]} dm={[1, 0, 0]} db={[0, 0, 1]} r={r} mat={mat} /></g>;
        else if (k === 'valv') ic = <g><Tubo a={a} b={b} r={r} mat="amarelo" /><Valvula p={[cx, cy]} d={[1, 0, 0]} r={r} /></g>;
        else if (k === 'ponto') ic = <circle cx={cx} cy={cy} r="5" fill={RED} stroke="#fff" strokeWidth="1.2" />;
        else if (k === 'flex') ic = <Flexivel a={[cx - 16, cy - 6]} b={[cx + 16, cy + 6]} r={r * 0.75} />;
        else if (k === 'plug') ic = <g><Tubo a={a} b={[cx, cy]} r={r} mat="amarelo" /><Plugue p={[cx, cy]} d={[1, 0, 0]} r={r} /></g>;
        else ic = <g><Tubo a={a} b={b} r={r} mat="amarelo" /><Tubo a={[cx, cy]} b={[cx, cy + 10]} r={r * 0.32} mat="inox" pontas="butt" /><Anel p={[cx, cy]} d={[1, 0, 0]} r={r * 1.3} mat="inox" larg={r * 0.7} /></g>;
        void Z;
        return <g key={k}>{ic}<text x={x0 + 66} y={cy + 4} fontSize="11" fontFamily="Arial, Helvetica, sans-serif" fill="#222">{t}</text></g>;
      })}
    </g>
  );
}
