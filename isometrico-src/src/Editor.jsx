import React, { useEffect, useMemo, useRef, useState } from 'react';
import { suportesSeg, infoMedidores, MEDIDORES, KG_M3, REG_PONTO, zonasPressao, gerarLista, pontosCentrais, origemCentral, layout3, proj, layout, snapDir, DIRS, SCREEN_DIR, C30, S30, uid, segLen, segDir, moveBranch, fmtM, girarTrecho, corrigirJunta, juntaImpossivel, conectoresFaltando, redesDe, redeDe, CORES_PONTO } from './geometry.js';
import { Rede, IsoGrid, extCentral, layoutCentral, normCentral, saidaCentral } from './Sheet.jsx';
import { DefsPecas, APARELHOS, EQUIPAMENTOS, TANQUES, vazaoDe, corRegulador, temBorboleta } from './Pecas3D.jsx';
import { DesenhoPeca } from './DesenhoPeca.jsx';
import MontagemPonto, { ResumoPonto, contextoPonto } from './MontagemPonto.jsx';
import Assistente from './Assistente.jsx';
import { revisarProjeto } from './revisao.js';
import { dimensionar, aplicarDimensionamento, bitolasDe as bitolasFam } from './calculos.js';
import FotoParaRede from './FotoParaRede.jsx';
import MenuPecas, { SeletorTubo, itemDoNo, Miniatura, ITENS } from './MenuPecas.jsx';
import CatalogoPeca, { FORMAS, bitolasDe, formaDe } from './CatalogoPeca.jsx';
import { pecasDoTubo, acabamentosRosca, pecasRosca, tipoPeca, RECEITAS, receitaDoNo, patchReceita } from './pecasTubo.js';
import { PRESSOES, ehTransicao, transicaoTemModo, rotuloTubo, NOME_CURTO } from './rules.js';
import { FAMILIAS, TIPOS_NO, diamLabel, MC_MACHO, MC_FEMEA } from './rules.js';
import { montarCentral, ARRANJOS, VAPS, REGULAGENS, arranjosDe, KIT_TOMADA, KIT_TOMADA_TANQUE, aceitaLiquida } from './centralPecas.js';

const HIT_NODE = 24, HIT_SEG = 16, DRAG_MIN = 10;
const r2 = (v) => Math.round(v * 100) / 100;

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / L2;
  t = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}

export default function Editor({ model, update, dados, sel, setSel, modoExistente, setModoExistente, diamAtual, setDiamAtual, catalogo = [], centralPend, limparPend, setDados: setDadosE = () => {}, irPara = () => {}, iniciarFoto = false, fotoAberta = () => {} }) {
  const [foto, setFoto] = useState(false);
  useEffect(() => { if (iniciarFoto) { setFoto(true); fotoAberta(); } }, [iniciarFoto]); // eslint-disable-line
  const [menu, setMenu] = useState(null); // id do nó que recebe a peça
  const [medir, setMedir] = useState(null);
  const [montagem, setMontagem] = useState(null);
  const [confConex, setConfConex] = useState(null); // nós com conexão nova a confirmar // { id, patch } — confirmação das peças do ponto // null = desligado; { a, b }
  const svgRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ k: 70, ox: 400, oy: 300 });
  const [tbMais, setTbMais] = useState(false);
  const redes = redesDe(model, dados);
  const redeAtual = dados.redeAtual && redes.some((r) => r.id === dados.redeAtual) ? dados.redeAtual : redes[0]?.id || 'r1';
  const novoPonto = () => {
    const n = redes.length + 1, nome = prompt('Nome deste ponto (ex.: Cozinha, Caldeira):', `Ponto ${n}`);
    if (nome == null) return;
    let id = 'r' + n; while (redes.some((r) => r.id === id)) id += 'x';
    const base = redes.length && !(dados.redes || {})[redes[0].id] ? { [redes[0].id]: { nome: redes[0].nome, cor: redes[0].cor } } : {};
    setDadosE({ redes: { ...base, ...(dados.redes || {}), [id]: { nome: nome.trim() || `Ponto ${n}`, cor: CORES_PONTO[(n - 1) % CORES_PONTO.length] } }, redeAtual: id });
    setInicio(true); setTbMais(false);
  };
  const [avisoDesenho, setAvisoDesenho] = useState(null);
  useEffect(() => { const f = (e) => { setSel(null); setFoto({ i: e.detail?.foto ?? 0 }); }; window.addEventListener('abrir-levantamento', f); return () => window.removeEventListener('abrir-levantamento', f); }, []); // eslint-disable-line
  const celular = useCelular();
  const [preview, setPreview] = useState(null);
  const [dialog, setDialog] = useState(null);
  const g = useRef({ pointers: new Map(), gesture: null });
  const pos = useMemo(() => layout(model), [model]);
  const listaR = useMemo(() => gerarLista(model, dados), [model, dados]);
  const revR = useMemo(() => { try { return revisarProjeto(model, dados, listaR); } catch { return []; } }, [model, dados, listaR]);
  // a saída da central fica sempre no início da rede: quando a central muda de tamanho (mais tanques, outro modelo)
  // ou chega perto do tubo, a central se ajusta para a saída cair no ponto da rede
  useEffect(() => {
    const ajustes = [];
    for (const c of Object.values(model.centrais || {})) {
      const n = model.nodes[c.node]; if (!n || !c.o) continue;
      if (!Object.values(model.segs).some((q) => q.a === c.node || q.b === c.node)) continue;
      let off; try { off = saidaCentral(normCentral(c)); } catch { continue; }
      const esp = [c.o[0] + off[0], c.o[1] + off[1], c.o[2] + off[2]];
      const dist = Math.hypot(esp[0] - n.p[0], esp[1] - n.p[1], esp[2] - n.p[2]);
      const ref = c.saidaRef, mudouTam = ref && Math.hypot(ref[0] - off[0], ref[1] - off[1], ref[2] - off[2]) > 0.01;
      const offR = off.map(r2);
      // mudou de tamanho (qtd/modelo): a central cresce para o outro lado e a saída continua no tubo; perto do tubo: encaixa
      const religou = c.nodeRef !== c.node;
      if (dist > 0.01 && (mudouTam || religou || dist < 0.8)) ajustes.push([c.id, [r2(n.p[0] - off[0]), r2(n.p[1] - off[1]), r2(n.p[2] - off[2])], offR]);
      else if (!ref || mudouTam || religou) ajustes.push([c.id, null, offR]);
    }
    if (ajustes.length) update((m) => { for (const [id, o, ref] of ajustes) if (m.centrais[id]) { if (o) m.centrais[id].o = o; m.centrais[id].saidaRef = ref; m.centrais[id].nodeRef = m.centrais[id].node; } }, { silencioso: true });
  }, [model]); // eslint-disable-line
  // bitola automática: a cada mudança recalcula a perda de carga e ajusta os trechos (salvo os escolhidos à mão)
  const ultDim = useRef('');
  useEffect(() => {
    if (dados.bitolaAuto !== true) return; // padrão: aponta o motivo e o consultor autoriza
    const t = setTimeout(() => {
      let r; try { r = dimensionar(model, dados); } catch { return; }
      if (!r.mudancas.length) { ultDim.current = ''; return; }
      const ass = JSON.stringify(r.mudancas.map((x) => [x.id, x.para]));
      if (ass === ultDim.current) return; // evita laço
      ultDim.current = ass;
      update((m) => { aplicarDimensionamento(m, r.mudancas); }, { silencioso: true });
      { const g = {}; for (const x of r.mudancas) { const k = `${x.de} → ${x.para} mm`; g[k] = (g[k] || 0) + 1; }
        setAvisoDesenho(`✓ Bitola ajustada pela perda de carga: ${Object.entries(g).map(([k, q]) => `${q} trecho${q > 1 ? 's' : ''} ${k}`).join(', ')}. Toque no trecho para ver.`); }
    }, 350);
    return () => clearTimeout(t);
  }, [model, dados.bitolaAuto, dados.familia, dados.pressao, dados.perdaMax, dados.pIni]); // eslint-disable-line
  // teclado: Delete/Backspace apaga o que está selecionado; Ctrl+Z / Ctrl+Y desfaz e refaz
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target, tag = (t?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); update.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); update.redo(); return; }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (!sel) return;
      e.preventDefault();
      if (sel.tipo === 'seg' && model.segs[sel.id]) { update((m) => { delete m.segs[sel.id]; limparSoltos(m); }); setSel(null); setAvisoDesenho('✓ Trecho apagado. Ctrl+Z desfaz.'); return; }
      if (sel.tipo === 'sup' && model.segs[sel.id]) { const sg = model.segs[sel.id], ts = suportesSeg(model, sg, dados.espacamento); update((m) => { m.segs[sel.id].supPos = ts.filter((_, k) => k !== sel.j); }); setSel({ tipo: 'seg', id: sel.id }); setAvisoDesenho('✓ Suporte apagado. Ctrl+Z desfaz.'); return; }
      if (sel.tipo === 'central' && model.centrais?.[sel.id]) { update((m) => { const ct = m.centrais[sel.id]; delete m.centrais[sel.id]; if (!Object.values(m.segs).some((x) => x.a === ct.node || x.b === ct.node)) delete m.nodes[ct.node]; }); setSel(null); setAvisoDesenho('✓ Central apagada. Ctrl+Z desfaz.'); return; }
      if (sel.tipo === 'node' && model.nodes[sel.id]) {
        const n = model.nodes[sel.id], ss = Object.values(model.segs).filter((x) => x.a === sel.id || x.b === sel.id);
        if (n.tipo !== 'livre' && n.tipo !== 'inicio') { update((m) => { if (ss.length || Object.values(m.centrais || {}).some((c) => c.node === sel.id)) m.nodes[sel.id] = { p: m.nodes[sel.id].p, tipo: 'livre', nota: '' }; else delete m.nodes[sel.id]; }); setAvisoDesenho('✓ Ponto apagado (o tubo fica). Ctrl+Z desfaz.'); }
        else if (ss.length === 1) { update((m) => { delete m.segs[ss[0].id]; limparSoltos(m); }); setSel(null); setAvisoDesenho('✓ Trecho da ponta apagado. Ctrl+Z desfaz.'); }
        else if (!ss.length) {
          if (Object.values(model.centrais || {}).some((c) => c.node === sel.id)) setAvisoDesenho('Esse ponto é a saída da central: puxe o tubo dele ou apague a central.');
          else { update((m) => { delete m.nodes[sel.id]; }); setSel(null); setAvisoDesenho('✓ Ponto solto apagado. Ctrl+Z desfaz.'); }
        }
        else setAvisoDesenho('Para apagar, selecione o trecho de tubo (não a conexão).');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, model, dados.espacamento]); // eslint-disable-line
  // correção automática: conexão errada que tem correção segura é corrigida sozinha, e o ponto mostra o que mudou
  const ultFix = useRef('');
  useEffect(() => {
    const autos = revR.filter((r) => r.fix?.auto);
    if (!autos.length) { ultFix.current = ''; return; }
    const ass = JSON.stringify(autos.map((r) => [r.titulo, r.alvo?.id]));
    if (ass === ultFix.current) return;
    ultFix.current = ass;
    const tmp = structuredClone(model);
    const msgs = autos.map((r) => { try { const x = r.fix.aplicar(tmp); return typeof x === 'string' ? x : 'Corrigido.'; } catch { return null; } });
    update((m) => { autos.forEach((r, i) => { try { r.fix.aplicar(m); } catch { /* */ } if (msgs[i] && r.alvo?.tipo === 'node' && m.nodes[r.alvo.id]) { const nn = m.nodes[r.alvo.id]; nn.corrigido = nn.corrigido && !nn.corrigido.includes(msgs[i]) && autos.slice(0, i).some((x) => x.alvo?.id === r.alvo.id) ? nn.corrigido + ' · ' + msgs[i] : msgs[i]; } }); }, { silencioso: true });
    if (msgs.filter(Boolean).length) setAvisoDesenho('✓ Corrigido automaticamente: ' + msgs.filter(Boolean).join(' · '));
  }, [revR]); // eslint-disable-line
  const nodeIds = Object.keys(model.nodes);
  const F = FAMILIAS[dados.familia];

  useEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = () => {
    const pts = [...Object.values(pos), ...pontosCentrais(model)];
    if (!pts.length) { setView({ k: 70, ox: size.w / 2, oy: size.h / 2 }); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    let k = Math.min((size.w - 80) / Math.max(x1 - x0, 0.5), (size.h - 100) / Math.max(y1 - y0, 0.5), 140);
    // inclui as observações (posicionadas em px) no enquadramento
    let bx0, by0, bx1, by1;
    for (let it = 0; it < 4; it++) {
      bx0 = x0 * k; bx1 = x1 * k; by0 = y0 * k; by1 = y1 * k;
      for (const [id, n] of Object.entries(model.nodes)) {
        if (!n.nota || !pos[id]) continue;
        const cx = pos[id][0] * k + (n.lx ?? 0), cy = pos[id][1] * k + (n.ly ?? 110);
        const linhas = Math.ceil(n.nota.length / 22), w = Math.min(n.nota.length, 22) * 7.3;
        bx0 = Math.min(bx0, cx - w / 2); bx1 = Math.max(bx1, cx + w / 2);
        by0 = Math.min(by0, cy - linhas * 8); by1 = Math.max(by1, cy + linhas * 8);
      }
      for (const [id, n] of Object.entries(model.nodes)) {
        if (!pos[id] || !((n.tipo === 'ponto' && n.aparelho) || n.tipo === 'equipamento')) continue;
        const cx = pos[id][0] * k, cy = pos[id][1] * k;
        bx0 = Math.min(bx0, cx - 30); bx1 = Math.max(bx1, cx + 110); by0 = Math.min(by0, cy - 60); by1 = Math.max(by1, cy + 110);
      }
      const f = Math.min((size.w - 60) / (bx1 - bx0), (size.h - 150) / (by1 - by0), 1);
      if (f >= 0.99) break;
      k *= f;
    }
    setView({ k, ox: size.w / 2 - (bx0 + bx1) / 2, oy: (size.h - 50) / 2 - (by0 + by1) / 2 });
  };
  const didFit = useRef(false);
  useEffect(() => {
    if (!celular || !sel || !size.h) return;
    let w = null;
    if (sel.tipo === 'node' && pos[sel.id]) w = pos[sel.id];
    else if (sel.tipo === 'seg' && model.segs[sel.id]) { const sg = model.segs[sel.id]; if (pos[sg.a] && pos[sg.b]) w = [(pos[sg.a][0] + pos[sg.b][0]) / 2, (pos[sg.a][1] + pos[sg.b][1]) / 2]; }
    else if (sel.tipo === 'central') { const c = model.centrais?.[sel.id]; if (c && pos[c.node]) w = pos[c.node]; }
    if (!w) return;
    const [x, y] = T(w), alvoY = size.h * 0.3;
    if (y > size.h * 0.52 || y < 40 || x < 20 || x > size.w - 20) setView((v) => ({ ...v, oy: v.oy + (alvoY - y), ox: x < 20 || x > size.w - 20 ? v.ox + (size.w / 2 - x) : v.ox }));
  }, [sel?.tipo, sel?.id, celular]); // eslint-disable-line
  useEffect(() => { if (!didFit.current && size.w > 100 && size.h > 100) { didFit.current = true; fit(); } }, [size]); // eslint-disable-line

  const T = ([x, y]) => [x * view.k + view.ox, y * view.k + view.oy];
  const local = (e) => { const r = svgRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  const hitTest = (x, y) => {
    // raio de toque do ponto encolhe em trechos curtos, para o meio do tubo continuar selecionável
    const raio = {};
    for (const s of Object.values(model.segs)) {
      const [ax, ay] = T(pos[s.a]), [bx, by] = T(pos[s.b]);
      const Lp = Math.hypot(bx - ax, by - ay) * 0.35;
      for (const k of [s.a, s.b]) raio[k] = Math.min(raio[k] ?? HIT_NODE, Math.max(7, Lp));
    }
    let best = null, bd = Infinity;
    for (const id of nodeIds) { const [nx, ny] = T(pos[id]); const d = Math.hypot(nx - x, ny - y); if (d < (raio[id] ?? HIT_NODE) && d < bd) { bd = d; best = id; } }
    if (best) return { node: best };
    let bs = null, bsd = HIT_SEG, bt = 0;
    for (const s of Object.values(model.segs)) {
      const [ax, ay] = T(pos[s.a]), [bx, by] = T(pos[s.b]);
      const { d, t } = distToSeg(x, y, ax, ay, bx, by);
      if (d < bsd) { bsd = d; bs = s.id; bt = t; }
    }
    if (bs) return { seg: bs, t: bt };
    const p3 = layout3(model);
    for (const c of Object.values(model.centrais || {})) {
      const o = origemCentral(c, p3); if (!o) continue;
      const q = [];
      const [EX, EY] = extCentral(c);
      for (const xx of [0, EX]) for (const yy of [0, EY]) for (const zz of [0, c.htela || 1.8]) q.push(T(proj([o[0] + xx, o[1] + yy, o[2] + zz])));
      const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]);
      if (x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)) return { central: c.id };
    }
    return {};
  };

  const onDown = (e) => {
    e.preventDefault();
    svgRef.current.setPointerCapture(e.pointerId);
    const [x, y] = local(e);
    const G = g.current;
    G.pointers.set(e.pointerId, [x, y]);
    if (G.pointers.size === 2) {
      const [[ax, ay], [bx, by]] = [...G.pointers.values()];
      G.gesture = { type: 'pinch', d0: Math.hypot(ax - bx, ay - by), view0: view, c: [(ax + bx) / 2, (ay + by) / 2] };
      setPreview(null);
      return;
    }
    const noteEl = e.target.closest?.('[data-note]');
    if (noteEl) {
      const id = noteEl.getAttribute('data-note');
      const n = model.nodes[id];
      G.gesture = { type: 'note', id, start: [x, y], l0: [n.lx ?? 0, n.ly ?? 110], moved: false };
      return;
    }
    const ptEl = !medir && e.target.closest?.('[data-ponta]');
    if (ptEl) { const [sid, ld] = ptEl.getAttribute('data-ponta').split('|'); const sg = model.segs[sid]; G.gesture = { type: 'ponta', sid, mov: sg[ld], fixo: sg[ld === 'a' ? 'b' : 'a'], start: [x, y], moved: false }; return; }
    const arEl = !medir && e.target.closest?.('[data-arrastar]');
    if (arEl) { const key = arEl.getAttribute('data-arrastar'); G.gesture = { type: 'lab', key, start: [x, y], l0: model.labOff?.[key] || [0, 0], moved: false }; return; }
    const plEl = !medir && e.target.closest?.('[data-plab]');
    if (plEl) { const [sid, k] = plEl.getAttribute('data-plab').split('|'); const o = model.segs[sid]?.parLab?.[k] || [0, 0]; G.gesture = { type: 'plab', sid, k, start: [x, y], l0: o, moved: false }; return; }
    const supEl = !medir && e.target.closest?.('[data-sup]');
    if (supEl) { const [sid, j] = supEl.getAttribute('data-sup').split('|'); setSel({ tipo: 'sup', id: sid, j: Number(j) }); setUltimo(null); return; }
    const apEl = !medir && e.target.closest?.('[data-ap]');
    if (apEl) {
      const id = apEl.getAttribute('data-ap');
      G.gesture = { type: 'ap', id, start: [x, y], off0: model.nodes[id]?.apOff || [0, 0, 0], moved: false };
      return;
    }
    if (G.modoCentral) { G.gesture = { type: 'central', start: [x, y] }; return; }
    G.gesture = { type: 'press', start: [x, y], hit: hitTest(x, y), view0: view };
  };

  const onMove = (e) => {
    const G = g.current;
    if (!G.pointers.has(e.pointerId)) return;
    const [x, y] = local(e);
    G.pointers.set(e.pointerId, [x, y]);
    const ges = G.gesture;
    if (!ges) return;
    if (ges.type === 'pinch' && G.pointers.size === 2) {
      const [[ax, ay], [bx, by]] = [...G.pointers.values()];
      const d = Math.hypot(ax - bx, ay - by);
      const f = d / ges.d0;
      const k = Math.min(3000, Math.max(8, ges.view0.k * f));
      const [cx, cy] = ges.c;
      const ncx = (ax + bx) / 2, ncy = (ay + by) / 2;
      const wx = (cx - ges.view0.ox) / ges.view0.k, wy = (cy - ges.view0.oy) / ges.view0.k;
      setView({ k, ox: ncx - wx * k, oy: ncy - wy * k });
      return;
    }
    if (ges.type === 'ap') {
      if (!ges.moved && Math.hypot(x - ges.start[0], y - ges.start[1]) < DRAG_MIN) return;
      ges.moved = true;
      // converte o arraste da tela para o plano do piso usando a própria projeção do desenho
      const p0 = pos[ges.id], t0 = T(p0), t1 = T([p0[0] + 1, p0[1], p0[2] || 0]), t2 = T([p0[0], p0[1] + 1, p0[2] || 0]);
      const e1 = [t1[0] - t0[0], t1[1] - t0[1]], e2 = [t2[0] - t0[0], t2[1] - t0[1]];
      const dx = x - ges.start[0], dy = y - ges.start[1], det = e1[0] * e2[1] - e1[1] * e2[0];
      const u = (dx * e2[1] - dy * e2[0]) / det, w = (e1[0] * dy - e1[1] * dx) / det;
      const q = (v) => Math.round(v * 20) / 20;
      update((m) => { m.nodes[ges.id].apOff = [q(ges.off0[0] + u), q(ges.off0[1] + w), ges.off0[2] || 0]; }, { merge: 'ap' + ges.id });
      return;
    }
    if (ges.type === 'ponta') {
      if (!ges.moved && Math.hypot(x - ges.start[0], y - ges.start[1]) < DRAG_MIN) return;
      ges.moved = true;
      const h = hitTest(x, y).node;
      ges.alvo = h && h !== ges.mov && h !== ges.fixo ? h : null;
      const [fx, fy] = T(pos[ges.fixo]), [tx, ty] = ges.alvo ? T(pos[ges.alvo]) : [x, y];
      setPreview({ x1: fx, y1: fy, x2: tx, y2: ty, ux: 0, uy: 0, L: 0, ligar: true, semAlvo: !ges.alvo });
      return;
    }
    if (ges.type === 'lab') {
      if (Math.hypot(x - ges.start[0], y - ges.start[1]) < 3 && !ges.moved) return;
      ges.moved = true;
      update((m) => { m.labOff = { ...(m.labOff || {}), [ges.key]: [Math.round(ges.l0[0] + x - ges.start[0]), Math.round(ges.l0[1] + y - ges.start[1])] }; }, { merge: 'lab' + ges.key });
      return;
    }
    if (ges.type === 'plab') {
      ges.moved = true;
      const fsc = 1;
      update((m) => { const sg = m.segs[ges.sid]; sg.parLab = { ...(sg.parLab || {}), [ges.k]: [ges.l0[0] + (x - ges.start[0]) / fsc, ges.l0[1] + (y - ges.start[1]) / fsc] }; }, { merge: 'plab' + ges.sid + ges.k });
      return;
    }
    if (ges.type === 'note') {
      ges.moved = true;
      const [l0x, l0y] = ges.l0;
      update((m) => { m.nodes[ges.id].lx = l0x + (x - ges.start[0]); m.nodes[ges.id].ly = l0y + (y - ges.start[1]); }, { merge: 'note' + ges.id });
      return;
    }
    const [sx, sy] = ges.start;
    if (ges.type === 'central') {
      const a = chao(sx, sy), b = chao(x, y);
      const pas = passo();
      const w = Math.max(pas, Math.round(Math.abs(b[0] - a[0]) / pas) * pas), d = Math.max(pas, Math.round(Math.abs(b[1] - a[1]) / pas) * pas);
      const o = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), 0];
      ges.box = { o, w, d };
      const P = (xx, yy) => T(proj([o[0] + xx, o[1] + yy, 0]));
      setPreview({ central: [P(0, 0), P(w, 0), P(w, d), P(0, d)], label: `${fmtM(w)} x ${fmtM(d)} m`, at: P(w, d) });
      return;
    }
    if (ges.type === 'press' && ges.hit.central && Math.hypot(x - sx, y - sy) > DRAG_MIN) {
      ges.type = 'moveCentral';
      ges.c0 = chao(sx, sy);
      const ct = model.centrais[ges.hit.central];
      ges.o0 = (origemCentral(ct, layout3(model)) || [0, 0, 0]).slice();
      // saída ainda sem tubo: anda junto com a central
      const semTubo = !Object.values(model.segs).some((q) => q.a === ct.node || q.b === ct.node);
      ges.n0 = semTubo && model.nodes[ct.node] ? model.nodes[ct.node].p.slice() : null;
      setSel(null); setUltimo(null);
    }
    if (ges.type === 'moveCentral') {
      const c1 = chao(x, y), pas = passo();
      const dx = Math.round((c1[0] - ges.c0[0]) / pas) * pas, dy = Math.round((c1[1] - ges.c0[1]) / pas) * pas;
      const id = ges.hit.central, o0 = ges.o0;
      const n0 = ges.n0;
      update((m) => { m.centrais[id].o = [r2(o0[0] + dx), r2(o0[1] + dy), o0[2]]; const nn = m.nodes[m.centrais[id].node]; if (n0 && nn) nn.p = [r2(n0[0] + dx), r2(n0[1] + dy), n0[2]]; }, { merge: 'mover' + id + ges.start.join() });
      return;
    }
    if (ges.type === 'press' && Math.hypot(x - sx, y - sy) > DRAG_MIN) {
      const h = ges.hit;
      if (h.node || h.seg || !nodeIds.length || G.modoInicio) {
        let origin, o;
        if (h.node) { origin = { node: h.node }; o = T(pos[h.node]); }
        else if (h.seg) {
          const s = model.segs[h.seg];
          const [ax, ay] = T(pos[s.a]), [bx, by] = T(pos[s.b]);
          origin = { seg: h.seg, t: h.t }; o = [ax + (bx - ax) * h.t, ay + (by - ay) * h.t];
        } else { origin = { free: [sx, sy] }; o = [sx, sy]; }
        ges.type = 'draw'; ges.origin = origin; ges.o = o;
      } else { ges.type = 'pan'; }
    }
    if (ges.type === 'pan') {
      setView({ ...ges.view0, ox: ges.view0.ox + (x - sx), oy: ges.view0.oy + (y - sy) });
    }
    if (ges.type === 'draw') {
      const [ox, oy] = ges.o;
      const dir = snapDir(x - ox, y - oy);
      const [ux, uy] = SCREEN_DIR[dir];
      const Lpx = Math.max(0, (x - ox) * ux + (y - oy) * uy);
      const pas = passo();
      const L = Math.max(pas, Math.round(Lpx / view.k / pas) * pas);
      ges.dir = dir; ges.Lpx = Lpx; ges.L = L; ges.last = [x, y];
      const vis = L * view.k;
      // soltar em cima de outro ponto da rede = interligar sozinho até ele
      const alvo = ges.origin.node ? hitTest(x, y).node : null;
      ges.alvo = alvo && alvo !== ges.origin.node ? alvo : null;
      if (ges.alvo) { const [tx, ty] = T(pos[ges.alvo]); setPreview({ x1: ox, y1: oy, x2: tx, y2: ty, dir, ux, uy, L, ligar: true }); return; }
      setPreview({ x1: ox, y1: oy, x2: ox + ux * vis, y2: oy + uy * vis, dir, ux, uy, L });
    }
  };

  const onUp = (e) => {
    const G = g.current;
    G.pointers.delete(e.pointerId);
    const ges = G.gesture;
    if (G.pointers.size > 0) { if (ges?.type === 'pinch') G.gesture = null; return; }
    G.gesture = null;
    setPreview(null);
    if (!ges) return;
    if (ges.type === 'ap') { if (!ges.moved) { setSel({ tipo: 'node', id: ges.id }); setUltimo(ges.id); } return; }
    if (ges.type === 'ponta') {
      if (!ges.moved) return;
      if (!ges.alvo) { setAvisoDesenho('Solte a ponta em cima de um ponto da rede (uma bolinha/conexão) para ligar lá.'); setTimeout(() => setAvisoDesenho(null), 4000); return; }
      const { sid, mov, fixo, alvo } = ges;
      update((m) => {
        const velho = m.segs[sid]; delete m.segs[sid];
        const grauMov = Object.values(m.segs).filter((q) => q.a === mov || q.b === mov).length;
        if (!grauMov && m.nodes[mov]?.tipo === 'livre' && !Object.values(m.centrais || {}).some((c) => c.node === mov)) delete m.nodes[mov];
        ultimoSegApagado.current = velho;
      });
      interligar(fixo, alvo, null, ultimoSegApagado.current);
      return;
    }
    if (ges.type === 'lab') { if (!ges.moved) { const agora = Date.now(); if (G.ultLab && G.ultLab.key === ges.key && agora - G.ultLab.t < 450 && model.labOff?.[ges.key]) { update((m) => { delete m.labOff[ges.key]; }); setAvisoDesenho('✓ Etiqueta voltou para o lugar.'); G.ultLab = null; return; } G.ultLab = { key: ges.key, t: agora }; } if (!ges.moved) { const k = ges.key, sid = k.startsWith('bt') ? k.slice(2) : k.startsWith('pz') ? k.slice(2) : k.startsWith('c') && model.segs[k.slice(1)] ? k.slice(1) : null; if (sid && model.segs[sid]) { setSel({ tipo: 'seg', id: sid }); setUltimo(null); } } else setAvisoDesenho('✓ Etiqueta movida. Toque duas vezes nela para voltar ao lugar.'); return; }
    if (ges.type === 'plab') { if (!ges.moved) { setSel({ tipo: 'seg', id: ges.sid }); setUltimo(null); } return; }
    if (ges.type === 'central') {
      if (ges.box && ges.box.w * view.k > 10) criarCentral(ges.box);
      return;
    }
    if (ges.type === 'draw') {
      if (ges.alvo) { interligar(ges.origin.node, ges.alvo, ges.dir); return; }
      if (ges.Lpx > 12) {
        if (digitar) setDialog({ origin: ges.origin, dir: ges.dir, valor: fmtM(ges.L), d: diamAtual, existente: modoExistente });
        else criarTrecho({ origin: ges.origin, dir: ges.dir, L: ges.L, d: diamAtual, existente: modoExistente });
      }
      return;
    }
    if (ges.type === 'press' && medir) {
      const h = ges.hit;
      if (h.node) setMedir((m) => (!m.a || m.b ? { a: h.node } : { ...m, b: h.node }));
      return;
    }
    if (ges.type === 'press' && ligarDe) {
      const h = ges.hit;
      if (h.node && h.node !== ligarDe) interligar(ligarDe, h.node);
      setLigarDe(null);
      return;
    }
    if (ges.type === 'press') {
      const h = ges.hit;
      if (h.node) { setSel({ tipo: 'node', id: h.node }); setUltimo(null); }
      else if (h.seg) { setSel({ tipo: 'seg', id: h.seg }); setUltimo(null); }
      else if (h.central) { setSel({ tipo: 'central', id: h.central }); setUltimo(null); }
      else if (!nodeIds.length || G.modoInicio) {
        // cria ponto inicial
        const [sx, sy] = ges.start;
        const vx = (sx - view.ox) / view.k, vy = (sy - view.oy) / view.k;
        const id = uid();
        const p = [r2((vx / C30 + vy / S30) / 2), r2((vy / S30 - vx / C30) / 2), 0];
        update((m) => { m.nodes[id] = { p, tipo: 'livre', nota: '' }; });
        setUltimo(id); setSel(null);
        G.modoInicio = false; setInicio(false);
      } else {
        // ponto inicial solto (sem tubo): tocar em outro lugar move o início para lá
        const usados = new Set(Object.values(model.segs).flatMap((x) => [x.a, x.b]));
        const presosCentral = new Set(Object.values(model.centrais || {}).map((c) => c.node));
        const soltos = nodeIds.filter((id) => !usados.has(id) && !presosCentral.has(id) && model.nodes[id].tipo === 'livre');
        if (soltos.length) {
          const id = soltos.includes(ultimo) ? ultimo : soltos[soltos.length - 1];
          const [sx, sy] = ges.start;
          const vx = (sx - view.ox) / view.k, vy = (sy - view.oy) / view.k;
          const p = [r2((vx / C30 + vy / S30) / 2), r2((vy / S30 - vx / C30) / 2), model.nodes[id].p[2] || 0];
          update((m) => { m.nodes[id].p = p; });
          setUltimo(id);
        }
        setSel(null);
      }
    }
  };

  const onWheel = (e) => {
    const [x, y] = local(e);
    const f = Math.exp(-e.deltaY * 0.0015);
    const k = Math.min(3000, Math.max(8, view.k * f));
    const wx = (x - view.ox) / view.k, wy = (y - view.oy) / view.k;
    setView({ k, ox: x - wx * k, oy: y - wy * k });
  };

  const [inicio, setInicio] = useState(false);
  const [ultimo, setUltimo] = useState(null);
  const [refit, setRefit] = useState(0);
  useEffect(() => { if (refit) fit(); }, [refit]); // eslint-disable-line
  const ultimaMedida = useRef('1,00');
  // mantém o último ponto desenhado sempre visível
  useEffect(() => {
    if (!ultimo || !pos[ultimo] || !size.w) return;
    // se algum trecho saiu da tela, reenquadra o desenho inteiro (com zoom)
    const mx = 40, myTop = 40, myBot = 90;
    // mantém o zoom escolhido: só desloca a tela se o último ponto saiu da área visível
    const [x, y] = T(pos[ultimo]);
    let dx = 0, dy = 0;
    if (x < mx) dx = mx - x + 60; else if (x > size.w - mx) dx = size.w - mx - x - 60;
    if (y < myTop) dy = myTop - y + 60; else if (y > size.h - myBot) dy = size.h - myBot - y - 60;
    if (dx || dy) setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }));
  }, [ultimo, model]); // eslint-disable-line
  useEffect(() => { g.current.modoInicio = inicio; }, [inicio]);

  const confirmar = () => {
    const L = parseFloat(String(dialog.valor).replace(',', '.'));
    if (!(L > 0)) return;
    criarTrecho({ origin: dialog.origin, dir: dialog.dir, L, d: dialog.d, existente: dialog.existente });
    setDialog(null);
  };
  const passo = () => (view.k >= 80 ? 0.05 : view.k >= 35 ? 0.1 : 0.25);
  const chao = (sx, sy) => { const vx = (sx - view.ox) / view.k, vy = (sy - view.oy) / view.k; return [(vx / C30 + vy / S30) / 2, (vy / S30 - vx / C30) / 2]; };
  const [digitar, setDigitar] = useState(false);
  const [modoCentral, setModoCentral] = useState(false);
  const [novaCentral, setNovaCentral] = useState(false);
  useEffect(() => { if (centralPend && size.w) { const { cap, ...cfg } = centralPend; void cap; limparPend(); inserirCentral(cfg); } }); // eslint-disable-line
  const inserirCentral = (cfg) => {
    const id = uid(), nid = uid();
    const ct = { id, node: nid, w: 0, d: 0, rot: 0, ...cfg };
    const L = layoutCentral(ct);
    // ponto de saída da rede: fim da linha de equipamentos (tela) ou lateral do abrigo
    const saida = L.saida || [L.fx0 + L.FW + 0.15, L.yMeio, 0.55];
    // se já existe rede, a central é ligada no início dela (saída da central = primeiro ponto da rede)
    const ocupados = new Set(Object.values(model.centrais || {}).map((c) => c.node));
    const grauDe = (id) => Object.values(model.segs).filter((x) => x.a === id || x.b === id).length;
    const inicio = Object.keys(model.centrais || {}).length ? null : Object.entries(model.nodes).find(([id, n]) => n.tipo === 'inicio' && !ocupados.has(id))
      || Object.entries(model.nodes).find(([id]) => grauDe(id) === 1 && !ocupados.has(id) && Object.values(model.segs).some((x) => x.a === id))
      || Object.entries(model.nodes).find(([id, n]) => grauDe(id) === 0 && !ocupados.has(id) && n.tipo === 'livre');
    let o;
    if (inicio) {
      const p = inicio[1].p;
      o = [r2(p[0] - saida[0]), r2(p[1] - saida[1]), r2(p[2] - saida[2])];
      ct.node = inicio[0];
    } else {
      const c0 = chao(size.w / 2, size.h * 0.45);
      o = [r2(c0[0] - L.RW / 2), r2(c0[1] - L.RD / 2), 0];
    }
    ct.o = o;
    update((m) => {
      if (!inicio) m.nodes[nid] = { p: [r2(o[0] + saida[0]), r2(o[1] + saida[1]), saida[2]], tipo: 'livre', nota: '' };
      m.centrais = m.centrais || {};
      m.centrais[id] = ct;
    });
    setNovaCentral(false);
    setSel(null);
    if (!inicio) setUltimo(nid);
    setRefit((v) => v + 1);
  };
  useEffect(() => { g.current.modoCentral = modoCentral; }, [modoCentral]);
  const criarCentral = ({ o, w, d }) => {
    const id = uid(), nid = uid();
    update((m) => {
      m.nodes[nid] = { p: [r2(o[0] + w), r2(o[1] + d / 2), 0.6], tipo: 'livre', nota: '' };
      m.centrais = m.centrais || {};
      m.centrais[id] = { id, node: nid, o: [r2(o[0]), r2(o[1]), 0], w: r2(w), d: r2(d), h: 1.5, tanque: 'B190', qtd: 2, orient: 'v', base: 'radier', rot: 0, equip: {} };
    });
    setModoCentral(false);
    setSel({ tipo: 'central', id });
    setUltimo(nid);
  };
  // liga dois pontos com tubo em "L" (eixos do isométrico), criando as curvas no caminho
  const [ligarDe, setLigarDe] = useState(null);
  // vindo da avaliação do local: insere a central escolhida lá
  useEffect(() => { const f = (e) => { if (Object.keys(model.centrais || {}).length && !confirm('Este desenho já tem central. Inserir outra, a da avaliação?')) return; inserirCentral({ regulagem: 'A', laterais: 'alvenaria', vapCap: 250, ...e.detail }); }; window.addEventListener('inserir-central', f); return () => window.removeEventListener('inserir-central', f); });
  const ultimoSegApagado = useRef(null);
  useEffect(() => { const f = (e) => { setLigarDe(e.detail); setSel(null); }; window.addEventListener('ligar-de', f); return () => window.removeEventListener('ligar-de', f); }, []);
  const interligarRef = useRef(null);
  const [kitTom, setKitTom] = useState(false);
  useEffect(() => { const f = (e) => setKitTom(e.detail || true); window.addEventListener('kit-tomada', f); return () => window.removeEventListener('kit-tomada', f); }, []);
  useEffect(() => { const f = (e) => { interligarRef.current?.(e.detail.a, e.detail.b); setTimeout(() => setUltimo(null), 0); }; window.addEventListener('iso-interligar', f); return () => window.removeEventListener('iso-interligar', f); }, []);
  const interligar = (aId, bId, dirPref, base) => {
    const A = model.nodes[aId]?.p, B = model.nodes[bId]?.p; if (!A || !B) return;
    const dlt = B.map((v, i) => r2(v - A[i]));
    if (dlt.every((v) => Math.abs(v) < 0.01)) return;
    const eixoPref = dirPref ? DIRS[dirPref].findIndex((v) => v !== 0) : 0;
    // escolhe a ordem dos eixos que não passa por cima de tubos que já existem
    const segsM = Object.values(model.segs).map((q) => [model.nodes[q.a]?.p, model.nodes[q.b]?.p]).filter((q) => q[0] && q[1]);
    const noSeg = (pt) => segsM.some(([a, b]) => { const ab = b.map((v, i) => v - a[i]), ap = pt.map((v, i) => v - a[i]), L2 = ab.reduce((t, v) => t + v * v, 0) || 1, t = ap.reduce((u, v, i) => u + v * ab[i], 0) / L2; if (t < -0.001 || t > 1.001) return false; return Math.hypot(...ap.map((v, i) => v - ab[i] * t)) < 0.02; });
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    const custo = (ord) => { let p = [...A], c = 0; const pass = ord.filter((i) => Math.abs(dlt[i]) >= 0.01); pass.forEach((i, k) => { const ini = [...p]; p = p.map((v, j) => (j === i ? v + dlt[i] : v)); const meio = ini.map((v, j) => (v + p[j]) / 2); if (noSeg(meio)) c += 10; if (k < pass.length - 1 && noSeg(p)) c += 5; }); return c + (ord[0] === eixoPref ? 0 : 0.5) + (ord[ord.length - 1] === 2 ? 0 : 0.2); };
    const ordem = perms.reduce((m2, o) => (custo(o) < custo(m2) ? o : m2), perms[0]);
    const [fSel, dSel] = base ? [base.f || dados.familia, base.d] : String(diamAtual).includes('|') ? diamAtual.split('|') : [dados.familia, diamAtual];
    update((m) => {
      let cur = aId, p = [...A];
      const passos = ordem.filter((i) => Math.abs(dlt[i]) >= 0.01);
      passos.forEach((i, k) => {
        p = p.map((v, j) => (j === i ? r2(v + dlt[i]) : v));
        let nid = k === passos.length - 1 ? bId : Object.keys(m.nodes).find((id) => Math.hypot(...m.nodes[id].p.map((v, j) => v - p[j])) < 0.011);
        if (!nid) { nid = uid(); m.nodes[nid] = { p: [...p], tipo: 'livre', nota: '' }; }
        if (Object.values(m.segs).some((q) => (q.a === cur && q.b === nid) || (q.a === nid && q.b === cur))) { cur = nid; return; }
        const rO = Object.values(m.segs).find((x) => x.a === cur || x.b === cur);
        const sid = uid(); m.segs[sid] = { id: sid, a: cur, b: nid, d: dSel, f: fSel, existente: !!modoExistente, rede: rO ? redeDe(rO) : redeAtual };
        for (const k of [cur, nid]) if (juntaImpossivel(m, k)) corrigirJunta(m, k, sid);
        cur = nid;
      });
    });
    setAvisoDesenho('✓ Interligado: o tubo foi até o ponto com as curvas necessárias. Confira as medidas tocando em cada trecho.'); setTimeout(() => setAvisoDesenho(null), 4500);
    setSel(null); setUltimo(bId);
  };
  interligarRef.current = interligar;
  const criarTrecho = (dialog) => {
    const L = dialog.L;
    const { origin, dir } = dialog;
    const dv = DIRS[dir];
    let novoSel = null, juntas = [], bloqueado = false, msgJunta = null;
    update((m) => {
      let fromId;
      if (origin.node) fromId = origin.node;
      else if (origin.seg) {
        const s = m.segs[origin.seg];
        const len = segLen(m, s);
        const sd = segDir(m, s);
        let dist = Math.round(origin.t * len * 20) / 20;
        dist = Math.min(Math.max(dist, 0.05), Math.max(len - 0.05, 0.05));
        const a = m.nodes[s.a].p;
        fromId = uid();
        m.nodes[fromId] = { p: a.map((v, i) => r2(v + sd[i] * dist)), tipo: s.existente && !dialog.existente ? 'interliga' : 'livre', nota: '' };
        const s1 = uid(), s2 = uid();
        m.segs[s1] = { ...s, id: s1, b: fromId };
        m.segs[s2] = { ...s, id: s2, a: fromId };
        delete m.segs[s.id];
      } else {
        const [sx, sy] = origin.free;
        const vx = (sx - view.ox) / view.k, vy = (sy - view.oy) / view.k;
        fromId = uid();
        m.nodes[fromId] = { p: [r2((vx / C30 + vy / S30) / 2), r2((vy / S30 - vx / C30) / 2), 0], tipo: 'livre', nota: '' };
      }
      const a = m.nodes[fromId].p;
      // não deixa o tubo voltar por cima de um tubo que já sai deste ponto na mesma direção (vira "plugue" no desenho)
      const sobre = Object.values(m.segs).find((x) => (x.a === fromId || x.b === fromId) && (() => { const o = m.nodes[x.a === fromId ? x.b : x.a].p; const L2 = Math.hypot(...o.map((v, i) => v - a[i])) || 1; return o.every((v, i) => Math.abs((v - a[i]) / L2 - dv[i]) < 0.01); })());
      if (sobre) { bloqueado = true; return; }
      const p = a.map((v, i) => r2(v + dv[i] * L));
      // conecta em nó existente se coincidir
      let toId = Object.keys(m.nodes).find((id) => id !== fromId && Math.hypot(...m.nodes[id].p.map((v, i) => v - p[i])) < 0.011);
      if (!toId) { toId = uid(); m.nodes[toId] = { p, tipo: 'livre', nota: '' }; }
      const sid = uid();
      const [fSel, dSel] = String(dialog.d).includes('|') ? dialog.d.split('|') : [dados.familia, dialog.d];
      const redeOrig = Object.values(m.segs).find((x) => x.a === fromId || x.b === fromId);
      m.segs[sid] = { id: sid, a: fromId, b: toId, d: dSel, f: fSel, existente: !!dialog.existente, rede: redeOrig ? redeDe(redeOrig) : redeAtual };
      novoSel = toId;
      for (const k of [fromId, toId]) if (juntaImpossivel(m, k)) msgJunta = corrigirJunta(m, k, sid);
      const grau = (id) => Object.values(m.segs).filter((x) => x.a === id || x.b === id).length;
      juntas = [fromId, toId].filter((id) => grau(id) >= 2 && m.nodes[id].tipo !== 'ponto' && !dialog.existente);
    });
    if (bloqueado) { setAvisoDesenho('Esse tubo voltaria por cima de um tubo que já existe. Para encurtar, toque no trecho e mude o comprimento.'); setTimeout(() => setAvisoDesenho(null), 5000); return; }
    void juntas; // conexão automática do tubo; para trocar, toque nela
    if (msgJunta) { setAvisoDesenho((msgJunta.startsWith('Corrigido') ? '✓ ' : '') + msgJunta); setTimeout(() => setAvisoDesenho(null), 6000); }
    setDiamAtual(dialog.d);
    ultimaMedida.current = fmtM(L);
    setSel(null);
    setUltimo(novoSel);
    setInicio(false);
  };

  const gridA = (() => {
    const opts = [0.1, 0.25, 0.5, 1, 2, 5];
    for (const o of opts) if (o * view.k >= 22) return o * view.k;
    return 5 * view.k;
  })();

  const diams = Object.keys(F.diametros);

  return (
    <div className="editor">
      <div className={'toolbar' + (tbMais ? ' mais' : '')}>
        <div className="tb-tubo" style={{ order: 2 }}><SeletorTubo value={diamAtual} onChange={setDiamAtual} /></div>
        <button className="btn-acao" style={{ order: 2 }} onClick={() => update.undo()} title="Desfazer" aria-label="Desfazer"><span>↶</span><i> Desfazer</i></button>
        <button className="btn-acao" style={{ order: 2 }} onClick={() => update.redo()} title="Refazer" aria-label="Refazer"><span>↷</span><i> Refazer</i></button>
        <button className={'tb-ico' + (novaCentral ? ' on' : '')} style={{ order: 3 }} onClick={() => { setNovaCentral(true); setTbMais(false); }} title="Configurar e inserir a central de GLP" aria-label="Central"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="9" width="18" height="11" rx="1" fill="#b45309" /><rect x="4.5" y="10.5" width="15" height="8" fill="#f1f5f9" /><circle cx="8.5" cy="14.5" r="3" fill="#fff" stroke="#64748b" /><circle cx="15.5" cy="14.5" r="3" fill="#fff" stroke="#64748b" /><circle cx="8.5" cy="14.5" r="1" fill="#e30613" /><circle cx="15.5" cy="14.5" r="1" fill="#e30613" /></svg></button>
        <button className="tb-ico" style={{ order: 3 }} onClick={() => { fit(); setTbMais(false); }} title="Ver o desenho inteiro" aria-label="Ver tudo">⤢</button>
        <button className={'tb-mais-btn' + (tbMais ? ' on' : '')} style={{ order: 10 }} onClick={() => setTbMais(!tbMais)} aria-label="Mais ferramentas">⋯</button>
        <div className="tb-sec">
          <div className="seg-toggle" style={{ order: 1 }}>
            <button className={!modoExistente ? 'on y' : ''} onClick={() => setModoExistente(false)}>● Rede nova</button>
            <button className={modoExistente ? 'on g' : ''} onClick={() => setModoExistente(true)}>● Rede existente</button>
          </div>
          <button style={{ order: 3 }} className={dados.mostrarPressao !== false ? 'on' : ''} onClick={() => setDadosE({ mostrarPressao: dados.mostrarPressao === false })} title="Mostrar ou esconder as etiquetas de pressão">🏷 Pressões</button>
          <div className="tb-ponto" style={{ order: 3 }}>
            <span className="dot" style={{ background: (redes.find((r) => r.id === redeAtual) || {}).cor || CORES_PONTO[0] }} />
            <select value={redeAtual} onChange={(e) => setDadosE({ redeAtual: e.target.value })} title="Ponto (isométrico) que você está desenhando">
              {(redes.length ? redes : [{ id: 'r1', nome: 'Ponto 1' }]).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
            <button title="Renomear este ponto" onClick={() => { const r = redes.find((x) => x.id === redeAtual) || { id: redeAtual, nome: 'Ponto 1', cor: CORES_PONTO[0] }; const nome = prompt('Nome deste ponto:', r.nome); if (nome) setDadosE({ redes: { ...(dados.redes || {}), [r.id]: { nome: nome.trim(), cor: r.cor } } }); }}>✎</button>
            <button onClick={novoPonto} title="Começar outro isométrico nesta mesma prancha">＋ Novo ponto</button>
          </div>
          <button style={{ order: 4 }} className={inicio ? 'on' : ''} onClick={() => { setInicio(!inicio); setTbMais(false); }} title="Começar um trecho solto (ex.: rede existente separada)">＋ Novo início</button>
          <button style={{ order: 6 }} className={digitar ? 'on' : ''} onClick={() => setDigitar(!digitar)} title="Pedir a medida digitada ao soltar o trecho">⌨ Digitar</button>
          <button style={{ order: 6 }} onClick={() => { setFoto(true); setTbMais(false); }} title="Levantamento com fotos">📷 Fotos</button>
          <button style={{ order: 5 }} onClick={() => { setKitTom(true); setTbMais(false); }} title="Kit tomada de abastecimento a distância (rede líquida)">⛽ Kit tomada</button>
        </div>
      </div>
      <div className="canvas-wrap">
        <svg ref={svgRef} width={size.w} height={size.h} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} style={{ touchAction: 'none', display: 'block' }}>
          <DefsPecas />
          <rect width={size.w} height={size.h} fill="#fff" />
          <IsoGrid x0={0} y0={0} x1={size.w} y1={size.h} s={gridA} offX={view.ox} offY={view.oy} stroke="#e1e4e8" />
          <Rede model={model} pontos={redes} pos={pos} T={T} sel={sel} fontScale={1} espacamento={dados.espacamento} suportes={dados.mostrarSuportes !== false} familia={dados.familia} projDiam={dados.diametro} pressao={dados.pressao} mostrarPressao={dados.mostrarPressao !== false} stroke={Math.max(5, Math.min(9, view.k * 0.07))} />
          {ultimo && pos[ultimo] && !dialog && (() => { const [ux0, uy0] = T(pos[ultimo]); return (
            <g pointerEvents="none"><circle cx={ux0} cy={uy0} r="16" fill="none" stroke="#0ea5e9" strokeWidth="3" className="pulse" /><circle cx={ux0} cy={uy0} r="11" fill="none" stroke="#0ea5e9" strokeWidth="2" data-ultimo="1" /></g>
          ); })()}
          {(() => {
            // sinal em tudo que tem problema: conexão, tubo, ponto, central
            const grupos = {};
            for (const r of revR) {
              if (!r.alvo || (r.nivel !== 'erro' && r.nivel !== 'atencao')) continue;
              let p = null, seg = null;
              if (r.alvo.tipo === 'node' && pos[r.alvo.id]) p = T(pos[r.alvo.id]);
              else if (r.alvo.tipo === 'seg' && model.segs[r.alvo.id]) { const sg = model.segs[r.alvo.id]; if (pos[sg.a] && pos[sg.b]) { const a = T(pos[sg.a]), b = T(pos[sg.b]); p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; seg = [a, b]; } }
              else if (r.alvo.tipo === 'central') { const c = model.centrais?.[r.alvo.id]; if (c && pos[c.node]) p = T(pos[c.node]); }
              if (!p) continue;
              const k = r.alvo.tipo + r.alvo.id;
              const g = grupos[k] || (grupos[k] = { p, seg, n: 0, erro: false });
              g.n++; if (r.nivel === 'erro') g.erro = true;
            }
            return Object.entries(grupos).map(([k, g]) => { const cor = g.erro ? '#dc2626' : '#d97706'; return (
              <g key={'pb' + k} pointerEvents="none" data-problema={k}>
                {g.seg && <line x1={g.seg[0][0]} y1={g.seg[0][1]} x2={g.seg[1][0]} y2={g.seg[1][1]} stroke={cor} strokeOpacity="0.28" strokeWidth="16" strokeLinecap="round" />}
                {!g.seg && <circle cx={g.p[0]} cy={g.p[1]} r="15" fill={cor} fillOpacity="0.16" stroke={cor} strokeWidth="3" className="pulse" />}
                <g transform={`translate(${g.p[0] - 16} ${g.p[1] - 18})`}><circle r="10" fill={cor} stroke="#fff" strokeWidth="2" /><text y="4.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">{g.n > 1 ? g.n : '!'}</text></g>
              </g>
            ); });
          })()}
          {Object.entries(model.nodes).filter(([, n]) => Object.keys(n.trocas || {}).length || (n.pecas || []).length).map(([id]) => { if (!pos[id]) return null; const [bx, by] = T(pos[id]); return (
            <g key={'b' + id} pointerEvents="none" transform={`translate(${bx + 13} ${by - 15})`}><circle r="9" fill="#f59e0b" stroke="#fff" strokeWidth="2" /><text y="4" textAnchor="middle" fontSize="11">🔧</text></g>
          ); })}
          {medir?.a && pos[medir.a] && (() => {
            const [ax, ay] = T(pos[medir.a]);
            if (!medir.b || !pos[medir.b]) return <circle cx={ax} cy={ay} r="12" fill="none" stroke="#7c3aed" strokeWidth="3" pointerEvents="none" />;
            const [bx, by] = T(pos[medir.b]);
            const pa = model.nodes[medir.a].p, pb = model.nodes[medir.b].p;
            const d = pb.map((v, i) => v - pa[i]), L = Math.hypot(...d);
            const mx = (ax + bx) / 2, my = (ay + by) / 2;
            return (
              <g pointerEvents="none">
                <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#7c3aed" strokeWidth="3" strokeDasharray="8 5" />
                <circle cx={ax} cy={ay} r="7" fill="#7c3aed" /><circle cx={bx} cy={by} r="7" fill="#7c3aed" />
                <rect x={mx - 92} y={my - 44} width="184" height="40" rx="12" fill="#4c1d95" />
                <text x={mx} y={my - 26} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">{fmtM(L)} m em linha reta</text>
                <text x={mx} y={my - 10} textAnchor="middle" fontSize="11" fill="#ddd6fe">horiz. {fmtM(Math.hypot(d[0], d[1]))} m · altura {fmtM(Math.abs(d[2]))} m</text>
              </g>
            );
          })()}
          {preview?.central && (
            <g pointerEvents="none">
              <polygon points={preview.central.map((q) => q.join(',')).join(' ')} fill="#38bdf8" fillOpacity="0.18" stroke="#0369a1" strokeWidth="2" strokeDasharray="8 5" />
              <rect x={preview.at[0] + 8} y={preview.at[1] + 6} width="130" height="30" rx="15" fill="#0f2a4a" />
              <text x={preview.at[0] + 73} y={preview.at[1] + 27} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">{preview.label}</text>
            </g>
          )}
          {(sel?.tipo === 'seg' || sel?.tipo === 'sup') && model.segs[sel.id] && !preview && ['a', 'b'].map((ld) => { const nid = model.segs[sel.id][ld]; if (!pos[nid]) return null; const [hx, hy] = T(pos[nid]); return (
            <g key={'h' + ld} data-ponta={`${sel.id}|${ld}`} style={{ cursor: 'grab' }}>
              <circle cx={hx} cy={hy} r="22" fill="transparent" />
              <circle cx={hx} cy={hy} r="11" fill="#0ea5e9" stroke="#fff" strokeWidth="3" />
              <path d={`M${hx - 4} ${hy}h8M${hx} ${hy - 4}v8`} stroke="#fff" strokeWidth="2" />
            </g>); })}
          {preview && preview.ligar && (
            <g pointerEvents="none">
              <line x1={preview.x1} y1={preview.y1} x2={preview.x2} y2={preview.y2} stroke="#0ea5e9" strokeWidth="5" strokeDasharray="10 7" strokeLinecap="round" />
              <circle cx={preview.x2} cy={preview.y2} r="16" fill="#0ea5e922" stroke="#0ea5e9" strokeWidth="3" />
              <rect x={preview.x2 - 70} y={preview.y2 - 52} width="140" height="28" rx="14" fill="#0f2a4a" />
              <text x={preview.x2} y={preview.y2 - 33} textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff">{preview.semAlvo ? 'leve até um ponto' : '🔗 soltar = ligar aqui'}</text>
            </g>
          )}
          {preview && !preview.central && !preview.ligar && (
            <g pointerEvents="none">
              <line x1={preview.x1} y1={preview.y1} x2={preview.x2} y2={preview.y2} stroke={modoExistente ? '#3b5a12' : '#e0c800'} strokeWidth="7" strokeLinecap="round" />
              <path d={`M${preview.x2 + preview.ux * 14} ${preview.y2 + preview.uy * 14}L${preview.x2 - preview.uy * 10} ${preview.y2 + preview.ux * 10}L${preview.x2 + preview.uy * 10} ${preview.y2 - preview.ux * 10}Z`} fill="#0ea5e9" />
              <rect x={preview.x2 + preview.ux * 22 - 52} y={preview.y2 + preview.uy * 22 - 34} width="104" height="30" rx="15" fill="#0f2a4a" />
              <text x={preview.x2 + preview.ux * 22} y={preview.y2 + preview.uy * 22 - 13} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">{fmtM(preview.L)} m</text>
            </g>
          )}
        </svg>
        {!nodeIds.length && !dialog && !modoCentral && (
          <div className="hint">
            <b>Comece pela origem da rede.</b><br />
            Toque e arraste na direção do tubo — a metragem aparece enquanto você puxa. Para medida exata, toque no tubo depois. Para inserir a central, toque em ▭ Central.
          </div>
        )}
        {inicio && <div className="hint small">Toque ou arraste num espaço vazio para começar um trecho solto.</div>}
        {modoCentral && <div className="hint small">Puxe um retângulo no chão para desenhar a central — a medida aparece enquanto arrasta.</div>}
        <div className="zoom">
          <button onClick={() => setView((v) => ({ k: v.k * 1.25, ox: size.w / 2 - (size.w / 2 - v.ox) * 1.25, oy: size.h / 2 - (size.h / 2 - v.oy) * 1.25 }))}>＋</button>
          <button onClick={() => setView((v) => ({ k: v.k / 1.25, ox: size.w / 2 - (size.w / 2 - v.ox) / 1.25, oy: size.h / 2 - (size.h / 2 - v.oy) / 1.25 }))}>－</button>
        </div>
      {ligarDe && <div className="aviso-desenho ligar" onClick={() => setLigarDe(null)}>🔗 Toque no ponto da rede onde este tubo deve chegar (ou aqui para cancelar).</div>}
      {avisoDesenho && <div className="aviso-desenho" onClick={() => setAvisoDesenho(null)}>{avisoDesenho.startsWith('✓') ? '' : '⚠️ '}{avisoDesenho}</div>}
      <Assistente model={model} dados={dados} setSel={setSel} irPara={irPara} abrirFoto={() => setFoto(true)} setDados={setDadosE} usuario={dados.consultor} update={update} />
      {kitTom && <KitTomada model={model} update={update} centralId={typeof kitTom === 'string' ? kitTom : null} fechar={(msg) => { setKitTom(false); if (msg) setAvisoDesenho(msg); }} />}
      {foto && <FotoParaRede onClose={() => setFoto(false)} dados={dados} levId={dados.levId} setLevId={(v) => setDadosE({ levId: v || undefined })} fotoIni={foto?.i || 0}
        temLev={Object.values(model.segs).some((x) => x.lev)}
        onAplicar={(m) => { update((mm) => {
          // refazer: tira o que veio das fotos antes e põe o novo
          for (const [k, x] of Object.entries(mm.segs)) if (x.lev) delete mm.segs[k];
          for (const [k, x] of Object.entries(mm.nodes)) if (x.lev && !Object.values(mm.segs).some((q) => q.a === k || q.b === k)) delete mm.nodes[k];
          Object.assign(mm.nodes, m.nodes); Object.assign(mm.segs, m.segs);
        }); setRefit((v) => v + 1); }} />}
      {!sel && !dialog && !menu && ultimo && model.nodes[ultimo] && grau(model, ultimo) === 0 && !Object.values(model.centrais || {}).some((c) => c.node === ultimo) && (
        <div className="quickbar">
          <span className="atual">Início do desenho: arraste a partir dele, ou toque em outro lugar para mudar o início.</span>
          <button className="danger" onClick={() => { update((m) => { delete m.nodes[ultimo]; }); setUltimo(null); }}>🗑 Apagar início</button>
        </div>
      )}
      {!sel && !dialog && !menu && ultimo && model.nodes[ultimo] && grau(model, ultimo) === 1 && (
        <div className="quickbar">
          <button className="primary add" onClick={() => setSel({ tipo: 'node', id: ultimo })}>{model.nodes[ultimo].tipo === 'livre' ? '＋ Adicionar no fim do trecho' : '↻ Trocar peça'}</button>
          {model.nodes[ultimo].tipo !== 'livre' && <span className="atual">{itemDoNo(model.nodes[ultimo])?.nome}</span>}
          <button className="x" onClick={() => setUltimo(null)}>✕</button>
        </div>
      )}

      {confConex?.length > 0 && model.nodes[confConex[0]] && (
        <ConfirmarConexao key={confConex[0]} id={confConex[0]} model={model} dados={dados} catalogo={catalogo}
          onClose={() => setConfConex((c) => c.slice(1))}
          onApply={(trocas) => { update((m) => { const nn = m.nodes[confConex[0]]; nn.trocas = { ...(nn.trocas || {}), ...trocas }; for (const k of Object.keys(nn.trocas)) if (nn.trocas[k] === '') delete nn.trocas[k]; nn.confirmado = true; }); setConfConex((c) => c.slice(1)); }} />
      )}
      {montagem && model.nodes[montagem.id] && (
        <MontagemPonto id={montagem.id} n={{ ...model.nodes[montagem.id], ...montagem.patch }} model={model} dados={dados} catalogo={catalogo}
          onCancel={() => setMontagem(null)}
          onApply={(patch) => { update((m) => { const nn = m.nodes[montagem.id]; delete nn.cod; Object.assign(nn, montagem.patch, patch); }); setMontagem(null); }} />
      )}
      {dialog && (
        <form className="medida" onSubmit={(e) => { e.preventDefault(); confirmar(); }}>
          <div className="medida-top">
            <span className="dirtag">{dirNome(dialog.dir)}</span>
            <div className="medida-input">
              <input autoFocus inputMode="decimal" value={dialog.valor} onFocus={(e) => e.target.select()} onChange={(e) => setDialog({ ...dialog, valor: e.target.value })} />
              <span>m</span>
            </div>
            <button type="submit" className="primary">OK</button>
            <button type="button" className="x" onClick={() => setDialog(null)}>✕</button>
          </div>
          <div className="chips">
            {['0,20', '0,50', '1,00', '1,50', '2,00', '3,00', '5,00'].map((v) => <button type="button" key={v} onClick={() => setDialog({ ...dialog, valor: v })}>{v}</button>)}
            <SeletorTubo value={dialog.d} onChange={(v) => setDialog({ ...dialog, d: v })} />
            <label className="check mini"><input type="checkbox" checked={!!dialog.existente} onChange={(e) => setDialog({ ...dialog, existente: e.target.checked })} /> existente</label>
          </div>
        </form>
      )}
      </div>

      {sel && !dialog && !menu && <Painel model={model} update={update} sel={sel} setSel={setSel} dados={dados} abrirMenu={setMenu} abrirMontagem={(id, patch) => setMontagem({ id, patch })} catalogo={catalogo} />}
      {novaCentral && <NovaCentral onClose={() => setNovaCentral(false)} onAplicar={inserirCentral} />}
      {menu && model.nodes[menu] && (
        <MenuPecas fim={grau(model, menu) <= 1} atual={itemDoNo(model.nodes[menu])?.id} onClose={() => setMenu(null)}
          onPick={(it) => { if (it.patch.tipo === 'ponto') { update((m) => { Object.assign(m.nodes[menu], it.patch, { valvTipo: it.patch.valvTipo || 'reta' }); delete m.nodes[menu].cod; }); setMenu(null); return; } update((m) => { Object.assign(m.nodes[menu], it.patch); if (it.patch.tipo !== 'equipamento') delete m.nodes[menu].cod; }); setMenu(null); }} />
      )}

    </div>
  );
}

// todos os nós ligados (rede que sai da central anda junto)
function componente(m, start) {
  const viz = {};
  for (const s of Object.values(m.segs)) { (viz[s.a] = viz[s.a] || []).push(s.b); (viz[s.b] = viz[s.b] || []).push(s.a); }
  const vis = new Set([start]), q = [start];
  while (q.length) { const n = q.shift(); for (const o of viz[n] || []) if (!vis.has(o)) { vis.add(o); q.push(o); } }
  return [...vis];
}

function grau(m, id) {
  let n = 0;
  for (const s of Object.values(m.segs)) if (s.a === id || s.b === id) n++;
  return n;
}

function dirNome(k) {
  return { '+z': '↑ Sobe', '-z': '↓ Desce', '+x': '↘ Frente', '-x': '↖ Fundo', '+y': '↙ Esquerda', '-y': '↗ Direita' }[k] || '';
}

const NOTAS_RAPIDAS = {
  ponto: ['Ponto a 20 cm do piso, para alimentar a caldeira', 'Ponto para fogão', 'Ponto para aquecedor', 'Ponto para forno'],
  interliga: ['Interliga na rede existente', 'Rede existente - vem da central'],
  equipamento: ['Regulador de pressão', 'Medidor', 'Abrigo de medidores'],
  livre: ['Rede existente - vem da central', 'Sobe pela parede', 'Passa pelo forro'],
  valvula: ['Válvula de bloqueio'],
  tampao: ['Ponta tampada para futura ampliação'],
};

// ───────── fim do tubo: um toque escolhe a peça (com os códigos certos para aquele tubo) ─────────
const saL = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const bitola = (t) => { const bs = bitolasDe(t); return bs.length === 1 ? bs[0] : bs.length ? 'varias:' + bs.join('|') : ''; };
const ROTULO = (ctx) => (ctx ? `${NOME_CURTO?.[ctx.fam] || ctx.fam} ${diamLabel(ctx.fam, ctx.diam)}` : '');
const CAMPOS_PONTO = ['cod', 'valvTipo', 'valvCod', 'plugCod', 'cotDir', 'cotCod', 'semValv', 'conCod', 'flexCod', 'equip', 'aparelho', 'trocas'];

// linha de peça com botão (lista do tubo)
function LinhaPeca({ c, acao, txt = '＋ Pôr', on }) {
  return (
    <button className={'pt-linha' + (on ? ' on' : '')} onClick={acao}>
      {on ? <span className="cat-forma">✓</span> : <DesenhoPeca desc={c.desc} cod={c.cod} tam={34} />}
      <span className="cat-txt"><b>{c.desc}</b><small>{c.cod}</small></span>
      {txt && <span className="pt-add">{txt}</span>}
    </button>
  );
}

function Aviso({ feito, desfazer }) {
  if (!feito) return null;
  return <div className="fim-ok pt-ok"><span>{feito}</span>{desfazer && <button onClick={desfazer}>Desfazer</button>}</div>;
}

// lista das peças de um ponto (vem do cálculo da lista); cada uma pode ser trocada por outra do mesmo tubo
function PecasLista({ id, n, model, dados, catalogo, update, ctx, avisar }) {
  const itens = useMemo(() => gerarLista(model, dados).porNo?.[id] || [], [model, dados, id]);
  const [aberto, setAberto] = useState(null);
  const [busca, setBusca] = useState(false);
  const cat = catalogo || [];
  const tub = useMemo(() => {
    if (!ctx) return [];
    const { mesmo } = pecasDoTubo(cat, ctx.fam, ctx.diam), vist = new Set(mesmo.map((c) => c.cod));
    return [...mesmo, ...acabamentosRosca(cat, ctx.rosca).filter((c) => !vist.has(c.cod))];
  }, [cat, ctx?.fam, ctx?.diam, ctx?.rosca]); // eslint-disable-line
  const trocas = n.trocas || {};
  const desc = (cod) => cat.find((c) => c.cod === cod)?.desc || cod;
  const tipoDe = (d) => { const t = saL(d); if (/^regulador|kit clesse/.test(t)) return 'regulador'; if (/flex|mangueira/.test(t)) return 'flexivel'; if (/p13/.test(t) && !/tamp/.test(t)) return 'valvula'; return tipoPeca(d); };
  const alts = (p) => {
    const tp = tipoDe(p.desc);
    if (tp === 'regulador') return cat.filter((c) => /regulador/i.test(c.desc));
    if (tp === 'flexivel') return cat.filter((c) => /flex/i.test(c.desc));
    return tub.filter((c) => tipoDe(c.desc) === tp);
  };
  const escolher = (p, cod) => {
    update((m) => { const nn = m.nodes[id]; if (nn.tipo === 'equipamento' && !p.cod) { nn.cod = cod; return; } nn.trocas = { ...(nn.trocas || {}) }; if (cod === p.cod) delete nn.trocas[p.k]; else nn.trocas[p.k] = cod; });
    avisar?.(`✓ Trocado: ${desc(cod)} (${cod}).`); setAberto(null); setBusca(false);
  };
  if (!itens.length) return null;
  return (
    <div className="pt-lista">
      {itens.map((p) => {
        const atual = trocas[p.k] && trocas[p.k] !== '-' ? trocas[p.k] : p.cod;
        const ab = aberto === p.k;
        const lst = ab ? [{ cod: p.cod, desc: p.desc }, ...alts(p).filter((c) => c.cod !== p.cod)] : [];
        return (
          <div key={p.k} className={'pl-item' + (ab ? ' ab' : '')}>
            <div className="pl-lin">
              <span className="cat-txt"><b>{atual ? desc(atual) : p.desc}</b><small>{atual || 'sem código'}{p.qtd > 1 ? ` · ${p.qtd} un` : ''}{atual !== p.cod ? ' · trocada' : ''}</small></span>
              <button className="pl-trocar" onClick={() => { setAberto(ab ? null : p.k); setBusca(false); }}>{ab ? 'Fechar' : 'Trocar'}</button>
            </div>
            {ab && (
              <div className="pl-alts">
                <span className="pt-dica">Trocar por (só peças do {ROTULO(ctx)}):</span>
                {lst.map((c) => <LinhaPeca key={c.cod} c={c} on={c.cod === atual} txt={c.cod === atual ? 'atual' : c.cod === p.cod ? 'sugerida' : ''} acao={() => escolher(p, c.cod)} />)}
                {busca ? <CatalogoPeca catalogo={catalogo} rosca={ctx?.rosca} doTubo={tub} titulo="Procurar outra peça" onPick={(c) => escolher(p, c.cod)} onFechar={() => setBusca(false)} />
                  : <button className="link-btn" onClick={() => setBusca(true)}>🔍 Procurar outra</button>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// peças da ponta EM ORDEM (do tubo para fora): trocar, tirar e ＋ inserir em qualquer posição.
// Na primeira mudança a lista sugerida vira a lista do consultor (n.cadeia) e o desenho segue a ordem dela.
function CadeiaLista({ id, n, model, dados, catalogo, update, ctx, tub, avisar }) {
  const cat = catalogo || [];
  const sug = useMemo(() => gerarLista(model, dados).porNo?.[id] || [], [model, dados, id]);
  const [aberto, setAberto] = useState(null); // { i, modo: 'trocar'|'inserir' }
  const desc = (cod) => cat.find((c) => c.cod === cod)?.desc || cod;
  const atual = n.cadeia || [
    ...sug.flatMap((p) => { const c = n.trocas?.[p.k] && n.trocas[p.k] !== '-' ? n.trocas[p.k] : p.cod; if (n.trocas?.[p.k] === '-') return []; return Array.from({ length: Math.max(1, p.qtd || 1) > 3 ? 1 : Math.max(1, p.qtd || 1) }, () => ({ cod: c, desc: c ? desc(c) : p.desc, forma: formaDe(c ? desc(c) : p.desc), ...(formaDe(c ? desc(c) : p.desc) === 'cotovelo' && n.cotDir ? { dir: n.cotDir } : {}) })); }),
    ...(n.pecas || []).filter((x) => x.desenho).map((x) => ({ cod: x.cod, desc: desc(x.cod), forma: x.desenho })),
  ];
  const gravar = (nova, msg) => {
    update((m) => { const nn = m.nodes[id]; nn.cadeia = nova; nn.pecas = (nn.pecas || []).filter((x) => !x.desenho); });
    avisar?.(msg); setAberto(null);
  };
  const tipoDe = (d) => { const f = formaDe(d); return f === 'conexao' ? tipoPeca(d) : f; };
  const alts = (item) => { const tp = tipoDe(item.desc || desc(item.cod)); if (tp === 'regulador') return cat.filter((c) => /regulador/i.test(c.desc)); if (tp === 'flexivel') return cat.filter((c) => /flex/i.test(c.desc)); return tub.filter((c) => tipoDe(c.desc) === tp && c.cod !== item.cod); };
  const DIRSN = [['+x', '↘'], ['-x', '↖'], ['+y', '↙'], ['-y', '↗'], ['+z', '↑'], ['-z', '↓']];
  const Inserir = ({ i }) => (aberto?.i === i && aberto.modo === 'inserir'
    ? <div className="cd-ins"><CatalogoPeca catalogo={catalogo} rosca={ctx?.rosca} doTubo={tub} titulo={`Inserir peça na posição ${i + 1}`} onPick={(c) => { const nova = [...atual]; nova.splice(i, 0, { cod: c.cod, desc: c.desc, forma: formaDe(c.desc) }); gravar(nova, `✓ ${c.desc} (${c.cod}) inserida na posição ${i + 1}.`); }} onFechar={() => setAberto(null)} /></div>
    : <button className="cd-mais" onClick={() => setAberto({ i, modo: 'inserir' })}>＋ inserir aqui</button>);
  return (
    <div className="cd">
      <span className="pt-dica">Do tubo para fora. Toque no desenho para ver o detalhe da peça.</span>
      <Inserir i={0} />
      {atual.map((it, i) => (
        <React.Fragment key={i + (it.cod || '')}>
          <div className={'pl-item' + (aberto?.i === i && aberto.modo === 'trocar' ? ' ab' : '')}>
            <div className="pl-lin">
              <span className="cd-n">{i + 1}</span>
              <DesenhoPeca desc={it.desc || desc(it.cod)} cod={it.cod} />
              <span className="cat-txt"><b>{it.desc || desc(it.cod)}</b><small>{it.cod || 'sem código'}</small></span>
              <button className="pl-trocar" onClick={() => setAberto(aberto?.i === i && aberto.modo === 'trocar' ? null : { i, modo: 'trocar' })}>Trocar</button>
              <button className="pl-trocar cd-x" title="Tirar esta peça" onClick={() => gravar(atual.filter((_, j) => j !== i), `Peça ${it.cod} tirada.`)}>✕</button>
            </div>
            {it.forma === 'cotovelo' && <div className="cd-dir">Vira para: {DIRSN.filter(([k]) => !ctx?.dir || Math.abs(DIRS[k][0] * ctx.dir[0] + DIRS[k][1] * ctx.dir[1] + DIRS[k][2] * ctx.dir[2]) < 0.5).map(([k, t]) => <button key={k} className={it.dir === k ? 'on' : ''} onClick={() => gravar(atual.map((x, j) => (j === i ? { ...x, dir: k } : x)), 'Direção do cotovelo mudada.')}>{t}</button>)}</div>}
            {aberto?.i === i && aberto.modo === 'trocar' && (
              <div className="pl-alts">
                <span className="pt-dica">Trocar por (só peças do {ROTULO(ctx)}):</span>
                {alts(it).slice(0, 30).map((c) => <LinhaPeca key={c.cod} c={c} txt="" acao={() => gravar(atual.map((x, j) => (j === i ? { ...x, cod: c.cod, desc: c.desc, forma: formaDe(c.desc) } : x)), `✓ Trocado: ${c.desc} (${c.cod}).`)} />)}
                <CatalogoPeca catalogo={catalogo} rosca={ctx?.rosca} doTubo={tub} titulo="Ou procure outra" onPick={(c) => gravar(atual.map((x, j) => (j === i ? { ...x, cod: c.cod, desc: c.desc, forma: formaDe(c.desc) } : x)), `✓ Trocado: ${c.desc} (${c.cod}).`)} />
              </div>
            )}
          </div>
          <Inserir i={i + 1} />
        </React.Fragment>
      ))}
      {n.cadeia && <button className="link-btn" onClick={() => { update((m) => { delete m.nodes[id].cadeia; }); avisar?.('Voltou para as peças sugeridas.'); }}>↺ Voltar para a sugestão do sistema</button>}
    </div>
  );
}

// fim do tubo: escolhe o que vai na ponta; as peças já vêm do tubo; toque em Trocar para mudar
function FimDoTubo({ id, n, model, dados, catalogo, update }) {
  const ctx = contextoPonto(id, model, dados);
  const [feito, setFeito] = useState(null);
  const [undo, setUndo] = useState(null);
  const [busca, setBusca] = useState(false);
  const cat = catalogo || [];
  const extras = (n.pecas || []).filter((pc) => pc.desenho);
  const descDe = (cod) => cat.find((c) => c.cod === cod)?.desc || cod;
  const rid = receitaDoNo(n), cot = !!n.cotDir;
  const tub = useMemo(() => {
    if (!ctx) return [];
    const { mesmo } = pecasDoTubo(cat, ctx.fam, ctx.diam), vist = new Set(mesmo.map((c) => c.cod));
    const ac = acabamentosRosca(cat, ctx.rosca).filter((c) => !vist.has(c.cod)); ac.forEach((c) => vist.add(c.cod));
    return [...mesmo, ...ac, ...pecasRosca(cat, ctx.rosca).filter((c) => !vist.has(c.cod))];
  }, [cat, ctx?.fam, ctx?.diam, ctx?.rosca]); // eslint-disable-line
  const guardar = () => setUndo(JSON.parse(JSON.stringify(model.nodes[id])));
  const desfazer = undo ? () => { const u = undo; update((m) => { m.nodes[id] = u; }); setUndo(null); setFeito(null); } : null;
  const limpar = (nn) => { for (const k of [...CAMPOS_PONTO, 'equip', 'flex', 'valvula', 'cadeia']) delete nn[k]; };
  const receita = (r, c = cot, dir = n.cotDir, ap = n.aparelho || '') => {
    guardar();
    if (r === 'tomada') {
      update((m) => { const nn = m.nodes[id]; limpar(nn); delete nn.cadeia; nn.pecas = (nn.pecas || []).filter((x) => !x.desenho); Object.assign(nn, { tipo: 'equipamento', equip: 'tomada' }); for (const ct of Object.values(m.centrais || {})) { if (!aceitaLiquida(ct)) continue; if (ct.tomada) ct.tomada = false; ct.ligLiq = true; } });
      const nt = Object.values(model.centrais || {}).filter(aceitaLiquida).reduce((a2, ct) => a2 + (ct.qtd || 1), 0);
      setFeito(`✓ Kit da ponta de abastecimento (10 itens da tomada 1") na lista.${nt ? ` Na central entrou a ligação nos tanques: ${nt} tanque${nt > 1 ? 's' : ''} × ${KIT_TOMADA_TANQUE.length} peças.` : ' Insira a central para entrar a ligação nos tanques.'}`);
      return;
    }
    const patch = patchReceita(cat, ctx, r, c, dir, ap);
    update((m) => { const nn = m.nodes[id]; limpar(nn); Object.assign(nn, patch); });
    const R = RECEITAS.find((x) => x.id === r);
    setFeito(`✓ ${R?.nome}${c && !['tampao', 'regulador'].includes(r) ? ' com cotovelo' : ''} no desenho e na lista.`);
  };
  const pegar = (c, forma) => {
    guardar();
    update((m) => { const nn = m.nodes[id]; nn.pecas = [...(nn.pecas || []), { cod: c.cod, qtd: 1, desenho: forma || formaDe(c.desc) }]; });
    setFeito(`✓ ${c.desc} (${c.cod}) colocada.`); setBusca(false);
  };
  const tirar = (i) => { guardar(); update((m) => { const nn = m.nodes[id]; let k2 = -1; nn.pecas = (nn.pecas || []).filter((x) => { if (x.desenho) { k2++; if (k2 === i) return false; } return true; }); }); };
  const soTubo = () => { guardar(); update((m) => { const nn = m.nodes[id]; limpar(nn); delete nn.cadeia; nn.tipo = 'livre'; nn.pecas = (nn.pecas || []).filter((x) => !x.desenho); }); setFeito('Ponta sem peças: escolha abaixo o que vai nela.'); };
  const dirs = [['+x', 'Direita ↘'], ['-x', 'Esquerda ↖'], ['+y', 'Frente ↙'], ['-y', 'Fundo ↗'], ['+z', 'Sobe ↑'], ['-z', 'Desce ↓']]
    .filter(([k]) => !ctx?.dir || Math.abs(DIRS[k][0] * ctx.dir[0] + DIRS[k][1] * ctx.dir[1] + DIRS[k][2] * ctx.dir[2]) < 0.5);
  const aps = ITENS.filter((i) => i.ap);

  if (busca) return <div className="fim-tubo"><CatalogoPeca catalogo={catalogo} rosca={ctx?.rosca} doTubo={tub} titulo="Pôr outra peça nesta ponta" onPick={pegar} onFechar={() => setBusca(false)} /></div>;
  return (
    <div className="fim-tubo">
      <div className="fim-cab"><b>Fim do tubo</b><span className="pt-chip">{ROTULO(ctx)}</span></div>
      <Aviso feito={feito} desfazer={desfazer} />
      <div className="pt-sec">1. O que vai nesta ponta?</div>
      <div className="pt-receitas">
        {RECEITAS.filter((r) => !r.liquida || ['liquida', 'aco_npt', 'aco_npt300', 'aco_solda'].includes(ctx?.fam) || rid === 'tomada').map((r) => (
          <button key={r.id} className={rid === r.id ? 'on' : ''} onClick={() => receita(r.id)}>
            <span>{r.ic}</span><b>{r.nome}</b><small>{r.sub}</small>
          </button>
        ))}
      </div>
      {rid === 'tomada' && (
        <div className="kit-resumo">
          <b>⛽ Kit tomada de abastecimento 1" (lista padrão)</b>
          <span>Na ponta: válvula de enchimento 3/4", buchas, niples, tês, válvula de alívio, manômetro e válvula esfera tripartida 1". A ligação nos tanques (tê, niple, válvula, mangueira Fluxos 1", luva, bucha e adaptadora ACME) entra na central, multiplicada pelo número de tanques.</span>
        </div>
      )}
      {rid && !['tampao', 'regulador', 'tomada'].includes(rid) && (
        <div className="pt-cot">
          <label className="check"><input type="checkbox" checked={cot} onChange={(e) => receita(rid, e.target.checked)} /> ↪ Com cotovelo (o ponto vira 90°)</label>
          {cot && <div className="pt-dirs">{dirs.map(([k, t]) => <button key={k} className={n.cotDir === k ? 'on' : ''} onClick={() => receita(rid, true, k)}>{t}</button>)}</div>}
        </div>
      )}
      {rid === 'regulador' && (() => {
        const regs = cat.filter((c) => /^regulador/i.test(c.desc)).map((c) => ({ ...c, kg: Number(((c.desc.match(/(\d+(?:[.,]\d+)?)\s*kg\/h/i) || [])[1] || '0').replace(',', '.')) })).sort((a, b) => (a.kg || 999) - (b.kg || 999));
        const COR = { inox: '#b9c0c7', azul: '#2462c9', amarelo: '#e6cf1a', laranja: '#e0701a', verde: '#3b8a2a' };
        const escolher = (c) => {
          const bor = temBorboleta(c.desc);
          update((m) => {
            const nn = m.nodes[id]; nn.cod = c.cod;
            if (bor) { const pp = patchReceita(cat, ctx, 'p13', false); nn.cadeia = [...(pp.conCod && pp.conCod !== '-' ? [{ cod: pp.conCod, desc: descDe(pp.conCod), forma: 'conexao' }] : []), ...(pp.valvCod ? [{ cod: pp.valvCod, desc: descDe(pp.valvCod), forma: 'p13' }] : []), { cod: c.cod, desc: c.desc, forma: 'regulador' }]; }
            else delete nn.cadeia;
          });
          setFeito(bor ? `✓ ${c.desc}: tem borboleta, então entrou com a válvula P13 (encaixe direto).` : `✓ ${c.desc} escolhido.`);
        };
        return (
          <div className="pt-cot">
            <b className="pt-dica">Modelo do regulador (cor = como é na peça):</b>
            <div className="pt-regs">{regs.map((c) => <button key={c.cod} className={n.cod === c.cod ? 'on' : ''} onClick={() => escolher(c)}><i style={{ background: COR[corRegulador(c.desc)] }} />{c.kg ? `${String(c.kg).replace('.', ',')} kg/h` : c.cod}<small>{c.desc.replace(/^regulador( de pressão| para gás)?\s*/i, '').slice(0, 38)}{temBorboleta(c.desc) ? ' · borboleta P13' : ''}</small></button>)}</div>
          </div>
        );
      })()}
      {rid === 'regulador' && <div className="foto-aviso">➜ Para seguir a rede depois do regulador (ex.: até um fogão), arraste a partir dele. Depois do regulador a pressão já passa para 280 mmca.</div>}
      {rid === 'aparelho' && (
        <div className="pt-dirs">
          <button className={!n.aparelho ? 'on' : ''} onClick={() => receita('aparelho', cot, n.cotDir, '')}>Só flexível</button>
          {aps.filter((i) => i.ap !== 'outro').map((i) => <button key={i.id} className={n.aparelho === i.ap ? 'on' : ''} onClick={() => receita('aparelho', cot, n.cotDir, i.ap)}>{i.nome}</button>)}
          <button className={'pt-novo' + (n.aparelho === 'outro' ? ' on' : '')} onClick={() => receita('aparelho', cot, n.cotDir, 'outro')}>＋ Outro (criar)</button>
        </div>
      )}
      {rid === 'aparelho' && n.aparelho && (
        <div className="pt-equip">
          {n.aparelho === 'fogao_ind' && (
            <div className="bocas">
              <span>Bocas</span>
              <div className="pt-dirs">{[1, 2, 3, 4, 5, 6, 8, 10, 12].map((b) => <button key={b} className={(n.bocas || 4) === b ? 'on' : ''} onClick={() => update((m) => { m.nodes[id].bocas = b; delete m.nodes[id].vazao; })}>{b}</button>)}</div>
              <div className="pt-dirs">{[[false, 'Simples (0,4 kg/h por boca)'], [true, 'Dupla (0,6 kg/h por boca)']].map(([v, t]) => <button key={t} className={!!n.dupla === v ? 'on' : ''} onClick={() => update((m) => { m.nodes[id].dupla = v; delete m.nodes[id].vazao; })}>{t}</button>)}</div>
            </div>
          )}
          {n.aparelho === 'outro' && <label>Nome do equipamento<input value={n.apNome || ''} placeholder="Ex.: Secador de grãos" onChange={(e) => update((m) => { m.nodes[id].apNome = e.target.value; }, { merge: 'apn' + id })} /></label>}
          <label>Vazão (kg/h)<input inputMode="decimal" value={String(n.vazao ?? '').replace('.', ',')} placeholder={String(vazaoDe({ ...n, vazao: '' }) || 'ex.: 2,5').replace('.', ',')} onChange={(e) => { const v = e.target.value.replace(',', '.'); update((m) => { if (v === '') delete m.nodes[id].vazao; else m.nodes[id].vazao = v; }, { merge: 'vz' + id }); }} /></label>
          <span className="pt-dica">{n.aparelho === 'outro' ? 'Aparece no desenho com esse nome e entra no cálculo de consumo.' : 'Deixe vazio para usar a vazão padrão.'}</span>
        </div>
      )}
      {(rid || extras.length > 0 || n.cadeia) && <>
        <div className="pt-sec">2. Peças desta ponta <span className="pt-dica">(já do {ROTULO(ctx)} · trocar, tirar ou ＋ inserir)</span></div>
        <CadeiaLista id={id} n={n} model={model} dados={dados} catalogo={catalogo} update={update} ctx={ctx} tub={tub} avisar={setFeito} />
      </>}
      <div className="pt-rodape">
        <button className="link-btn" onClick={() => setBusca(true)}>＋ Pôr outra peça</button>
        <button className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent('ligar-de', { detail: id }))}>🔗 Interligar com outro ponto</button>
        {(rid || extras.length > 0 || n.cadeia) && <button className="link-btn pt-tirar" onClick={soTubo}>✕ Deixar só o tubo</button>}
      </div>
    </div>
  );
}

// conexão no meio da rede (curva, tê, luva): já vem a do tubo; tocar em outra troca na hora
function ConexaoDaCurva({ id, n, model, dados, catalogo, update, abrirMenu }) {
  const ctx = contextoPonto(id, model, dados);
  const reto = (() => { const ss = Object.values(model.segs).filter((x) => x.a === id || x.b === id); if (ss.length !== 2) return false; const p0 = model.nodes[id].p; const v = ss.map((x) => { const o = model.nodes[x.a === id ? x.b : x.a].p, L = Math.hypot(...o.map((q, i) => q - p0[i])) || 1; return o.map((q, i) => (q - p0[i]) / L); }); return v[0][0] * v[1][0] + v[0][1] * v[1][1] + v[0][2] * v[1][2] < -0.99; })();
  const itens = useMemo(() => gerarLista(model, dados).porNo?.[id] || [], [model, dados, id]);
  const [feito, setFeito] = useState(null);
  const [undo, setUndo] = useState(null);
  const [busca, setBusca] = useState(null);
  const cat = catalogo || [];
  const tub = useMemo(() => (ctx ? pecasDoTubo(cat, ctx.fam, ctx.diam) : { mesmo: [], reducoes: [] }), [cat, ctx?.fam, ctx?.diam]); // eslint-disable-line
  const dsNo = Object.values(model.segs).filter((x) => x.a === id || x.b === id).map((x) => Number(x.d)).filter((v) => !isNaN(v));
  const dMaxNo = dsNo.length && new Set(dsNo).size > 1 ? Math.max(...dsNo) : null;
  const tubMax = useMemo(() => (ctx && dMaxNo ? pecasDoTubo(cat, ctx.fam, dMaxNo) : null), [cat, ctx?.fam, dMaxNo]); // eslint-disable-line
  const trocas = n.trocas || {};
  const desc = (cod) => cat.find((c) => c.cod === cod)?.desc || cod;
  const escolher = (p, cod) => {
    setUndo(JSON.parse(JSON.stringify(n.trocas || {})));
    update((m) => { const nn = m.nodes[id]; nn.trocas = { ...(nn.trocas || {}) }; if (cod === p.cod) delete nn.trocas[p.k]; else nn.trocas[p.k] = cod; nn.confirmado = true; delete nn.corrigido; });
    setFeito(`✓ Trocado no desenho e na lista: ${desc(cod)} (${cod}).`); setBusca(null);
  };
  const desfazer = undo ? () => { const u = undo; update((m) => { m.nodes[id].trocas = u; }); setUndo(null); setFeito(null); } : null;
  return (
    <div className="fim-tubo">
      <div className="fim-cab"><b>{itens.length ? 'Conexão deste ponto' : 'Junção sem peça'}</b><span className="pt-chip">{dMaxNo ? `${NOME_CURTO?.[ctx?.fam] || ''} ${dMaxNo} → ${Math.min(...dsNo)} mm` : ROTULO(ctx)}</span></div>
      <Aviso feito={feito} desfazer={desfazer} />
      {n.corrigido && <div className="corrigido">🔧 <b>Corrigido automaticamente:</b> {n.corrigido} <button className="link-btn" onClick={() => update((m) => { delete m.nodes[id].corrigido; })}>Entendi</button></div>}
      {dMaxNo && itens.length > 0 && <div className="pt-explica">Aqui o tubo muda de <b>{dMaxNo} mm</b> para <b>{Math.min(...dsNo)} mm</b>. A montagem certa é a <b>conexão de {dMaxNo} mm + luva de redução {dMaxNo}×{Math.min(...dsNo)}</b>: são as {itens.length} peças abaixo, as duas entram juntas.</div>}
      {itens.length > 0 && <span className="pt-dica">Toque em outra peça para trocar. Se escolher uma que não serve, o sistema corrige e avisa.</span>}
      {juntaImpossivel(model, id) && (
        <div className="junta-erro">
          <b>⛔ Este tê não existe</b>
          <span>Três tubos em três direções diferentes não cabem num tê só. O certo é: tê + um pedaço de tubo + cotovelo.</span>
          <button className="primary" onClick={() => { let msg = null; update((m) => { msg = corrigirJunta(m, id); }); setFeito(msg); }}>🔧 Corrigir automático</button>
        </div>
      )}
      {conectoresFaltando(model, id, true).map((f) => f.ok ? (
        <div key={'ok' + f.k} className="con-ok">✓ Com o conector {f.con} ({f.conDesc}) ligando o tubo na rosca. <button className="link-btn" onClick={() => update((m) => { const nn = m.nodes[id]; nn.conOk = { ...(nn.conOk || {}) }; delete nn.conOk[f.k]; })}>tirar</button></div>
      ) : (
        <div key={'fc' + f.k} className="junta-erro">
          <b>⚠️ Falta o conector</b>
          <span>O {f.cod} tem uma ponta com <b>rosca {f.femea ? 'fêmea' : 'macho'} {f.rosca}</b>, e o tubo que chega nela é multicamada. Sem o conector, o tubo não encaixa.</span>
          {f.con ? <span>Sugestão: <b>{f.con}</b> {f.conDesc}.</span> : <span>Não achei o conector no catálogo: procure um conector multicamada {f.mm} mm × rosca {f.femea ? 'macho' : 'fêmea'} {f.rosca}.</span>}
          <div className="je-bts">
            {f.con && <button className="primary" onClick={() => { update((m) => { const nn = m.nodes[id]; nn.conOk = { ...(nn.conOk || {}), [f.k]: f.cod }; }); setFeito(`✓ Conector ${f.con} incluído no desenho e na lista.`); }}>🔧 Colocar o conector</button>}
            <button onClick={() => { update((m) => { const nn = m.nodes[id]; nn.trocas = { ...(nn.trocas || {}) }; delete nn.trocas[f.k]; }); setFeito('↺ Voltou para a conexão automática do tubo.'); }}>↺ Voltar para a conexão do tubo</button>
          </div>
        </div>
      ))}
      {!itens.length && <span className="pt-dica">Aqui o tubo segue reto, sem conexão.</span>}
      {itens.map((p) => {
        const tp = tipoPeca(p.desc), atual = trocas[p.k] && trocas[p.k] !== '-' ? trocas[p.k] : p.cod;
        const fonte = tp === 'cotovelo' && tubMax ? tubMax : tub;
        const alts = [{ cod: p.cod, desc: p.desc }, ...fonte.mesmo.filter((c) => c.cod !== p.cod && tipoPeca(c.desc) === tp)];
        if (!alts.some((c) => c.cod === atual)) alts.push({ cod: atual, desc: desc(atual) });
        const reds = tub.reducoes.filter((c) => tipoPeca(c.desc) === tp);
        return (
          <div key={p.k} className="pt-bloco">
            <b className="pt-sub">{tp === 'cotovelo' ? (dMaxNo ? `Curva · cotovelo de ${dMaxNo} mm` : 'Curva · cotovelo') : tp === 'te' ? 'Derivação · tê' : /REDU/i.test(p.desc) ? `Redução · ${dMaxNo || ''}${dMaxNo ? ' → ' + Math.min(...dsNo) + ' mm' : ''}` : tp === 'luva' ? 'Emenda · luva' : 'Peça'}</b>
            <div className="pt-lista">
              {alts.filter((c) => c.cod).map((c) => <LinhaPeca key={c.cod} c={c} on={c.cod === atual} txt={c.cod === p.cod ? (c.cod === atual ? 'automática' : 'voltar') : ''} acao={() => escolher(p, c.cod)} />)}
            </div>
            {reds.length > 0 && <details className="pt-red"><summary>Mudar de tubo ou bitola (reduções)</summary><div className="pt-lista">{reds.map((c) => <LinhaPeca key={c.cod} c={c} on={c.cod === atual} txt="" acao={() => escolher(p, c.cod)} />)}</div></details>}
            {busca === p.k ? <BuscaPeca catalogo={catalogo} placeholder="Buscar outra peça (ex.: cotovelo 20 macho)" onPick={(c) => escolher(p, c.cod)} />
              : <button className="link-btn" onClick={() => setBusca(p.k)}>🔍 Procurar outra no catálogo</button>}
          </div>
        );
      })}
      {reto ? <button className="link-btn" onClick={() => abrirMenu(id)}>＋ Pôr uma válvula, ponto ou equipamento aqui</button>
        : <span className="pt-dica">Para pôr válvula ou equipamento, toque num trecho reto (ou na ponta do tubo).</span>}
    </div>
  );
}

export function useCelular() {
  const q = '(max-width: 899px)';
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener?.('change', f); return () => mq.removeEventListener?.('change', f); }, []);
  return m;
}

// alça do painel no celular: toque ou arraste para cima = maior; para baixo = menor
function MaisOpcoes({ celular, children, rotulo = 'Mais opções (observação, excluir)' }) {
  const [ab, setAb] = useState(false);
  if (!celular) return <>{children}</>;
  return <>{ab ? children : null}<button className="link-btn mais-op" onClick={() => setAb(!ab)}>{ab ? '▲ Menos opções' : '▼ ' + rotulo}</button></>;
}

function Alca() {
  const st = useRef(null);
  const alterna = (el, grande) => el?.classList.toggle('grande', grande);
  return (
    <div className="painel-alca" role="button" aria-label="Aumentar ou diminuir o painel"
      onPointerDown={(e) => { st.current = e.clientY; }}
      onPointerUp={(e) => { const dy = e.clientY - (st.current ?? e.clientY); const el = e.currentTarget.parentElement; if (Math.abs(dy) < 8) alterna(el, !el.classList.contains('grande')); else alterna(el, dy < 0); st.current = null; }}>
      <span />
    </div>
  );
}

export function ProblemasAqui({ alvo, model, dados, update, ocultar = [] }) {
  const itens = useMemo(() => { try { return revisarProjeto(model, dados, gerarLista(model, dados)).filter((r) => r.alvo && r.alvo.tipo === alvo.tipo && r.alvo.id === alvo.id && r.nivel !== 'dica' && !ocultar.includes(r.titulo)); } catch { return []; } }, [model, dados, alvo.tipo, alvo.id]); // eslint-disable-line
  const [feito, setFeito] = useState(null);
  if (!itens.length) return feito ? <div className="con-ok">✓ {feito}</div> : null;
  return (
    <div className="prob-aqui">
      {itens.map((r, i) => (
        <div key={i} className={'prob-it ' + r.nivel}>
          <b>{r.nivel === 'erro' ? '⛔' : '⚠️'} {r.titulo}</b>
          <span>{r.texto}</span>
          {r.fix && <button className="primary" onClick={() => { if (r.fix.evento) { window.dispatchEvent(new CustomEvent(r.fix.evento.nome, { detail: r.fix.evento })); setFeito(r.fix.aplicar()); return; } const msg = r.fix.aplicar(structuredClone(model)); update((m) => { r.fix.aplicar(m); }); setFeito(typeof msg === 'string' ? msg : 'Corrigido.'); }}>🔧 {r.fix.rotulo}</button>}
        </div>
      ))}
    </div>
  );
}

function Painel({ model, update, sel, setSel, dados, abrirMenu, abrirMontagem, catalogo }) {
  const cel = useCelular();
  if (sel.tipo === 'node') {
    const n = model.nodes[sel.id];
    if (!n) return null;
    const lst = Object.values(model.segs).filter((s) => s.a === sel.id || s.b === sel.id);
    const set = (patch, merge) => update((m) => Object.assign(m.nodes[sel.id], patch), merge ? { merge } : undefined);
    const it = itemDoNo(n);
    const fimTubo = grau(model, sel.id) === 1 && (['livre', 'ponto', 'tampao'].includes(n.tipo) || (n.tipo === 'equipamento' && (n.equip || 'regulador') === 'regulador'));
    const fams = [...new Set(lst.map((s) => s.f || dados.familia))];
    const trans = fams.length > 1 && ehTransicao(fams[0], fams[1]);
    const comModo = trans && transicaoTemModo(fams[0], fams[1]);
    const modelos = n.tipo === 'equipamento' && (n.equip || 'regulador') === 'regulador' ? catalogo.filter((c) => /regulador|kit clesse/i.test(c.desc))
      : n.tipo === 'equipamento' && n.equip === 'medidor' ? catalogo.filter((c) => /medidor/i.test(c.desc) && !/n[íi]vel/i.test(c.desc)) : null;
    return (
      <div className="painel">
        <Alca />
        <div className="painel-head">
          <b>Ponto selecionado</b>
          <button onClick={() => setSel(null)}>✕</button>
        </div>
        <ProblemasAqui alvo={{ tipo: 'node', id: sel.id }} model={model} dados={dados} update={update} ocultar={['Falta o conector nesta conexão', 'Tê que não existe']} />
        {!Object.values(model.segs).some((x) => x.a === sel.id || x.b === sel.id) && !Object.values(model.centrais || {}).some((c) => c.node === sel.id) && (
          <button className="danger" onClick={() => { update((m) => { delete m.nodes[sel.id]; }); setSel(null); }}>🗑 Apagar este ponto solto</button>
        )}
        {fimTubo ? (
          <FimDoTubo key={sel.id} id={sel.id} n={n} model={model} dados={dados} catalogo={catalogo} update={update} />
        ) : n.tipo === 'livre' && grau(model, sel.id) >= 2 ? (
          <ConexaoDaCurva key={sel.id} id={sel.id} n={n} model={model} dados={dados} catalogo={catalogo} update={update} abrirMenu={abrirMenu} />
        ) : (
          <div className="peca-atual">
            <span>{n.tipo === 'livre' ? 'Sem peça (conexão automática)' : it?.nome}</span>
            <button className="primary" onClick={() => abrirMenu(sel.id)}>{n.tipo === 'livre' ? '＋ Adicionar peça' : 'Trocar peça'}</button>
          </div>
        )}
        {n.tipo === 'equipamento' && n.equip === 'medidor' && <PainelMedidor id={sel.id} n={n} model={model} dados={dados} catalogo={catalogo} set={set} />}
        {n.tipo === 'ponto' && grau(model, sel.id) !== 1 && (
          <div className="ponto-opcoes">
            {n.aparelho && (
              <div className="mover-ap">
                <span>Mover equipamento</span>
                <div>
                  {[['←', [-0.1, 0, 0]], ['→', [0.1, 0, 0]], ['↖', [0, 0.1, 0]], ['↘', [0, -0.1, 0]], ['▲', [0, 0, 0.1]], ['▼', [0, 0, -0.1]]].map(([t, d]) => (
                    <button key={t} onClick={() => { const o = n.apOff || [0, 0, 0]; set({ apOff: o.map((v, i) => r2(v + d[i])) }, 'mv' + sel.id); }}>{t}</button>
                  ))}
                  {n.apOff && <button onClick={() => set({ apOff: null })}>Voltar</button>}
                </div>
              </div>
            )}
          </div>
        )}
        {trans && (
          <div className="sub"><span>Transição {fams.map((f) => NOME_CURTO[f]).join(' → ')}{comModo ? ': como liga no aço?' : ''}</span>
            {comModo && [['femea', 'Rosca fêmea (direto no tubo)'], ['macho', 'Rosca macho + luva de aço']].map(([k, t]) => (
              <button key={k} className={(n.transicao || 'femea') === k ? 'on' : ''} onClick={() => set({ transicao: k })}>{t}</button>
            ))}
          </div>
        )}
        {modelos && (
          <label className="full">Modelo (entra na lista de peças)
            <select value={n.cod || ''} onChange={(e) => set({ cod: e.target.value })}>
              <option value="">— definir depois —</option>
              {modelos.map((c) => <option key={c.cod} value={c.cod}>{c.cod} · {c.desc}</option>)}
            </select>
          </label>
        )}
        {n.tipo !== 'livre' && !fimTubo && <><div className="pt-sec">Peças deste ponto <span className="pt-dica">(toque em Trocar para mudar)</span></div><PecasLista id={sel.id} n={n} model={model} dados={dados} catalogo={catalogo} update={update} ctx={contextoPonto(sel.id, model, dados)} /></>}
        <MaisOpcoes celular={cel}>
        <label className="full">Observação na folha (com seta)
          <textarea rows={2} value={n.nota || ''} placeholder="Ex.: Ponto a 20 cm do piso, para alimentar a caldeira" onChange={(e) => set({ nota: e.target.value }, 'nota' + sel.id)} />
        </label>
        <div className="chips">
          {(NOTAS_RAPIDAS[n.tipo] || []).map((t) => <button key={t} onClick={() => set({ nota: t })}>{t}</button>)}
        </div>
        <div className="painel-foot">
          <span className="muted">Arraste o texto no desenho para posicionar.</span>
          {n.tipo !== 'livre' ? (
            <button className="danger" title="Tira só o ponto (válvula, peças, aparelho). A tubulação continua desenhada." onClick={() => {
              update((m) => {
                const usado = Object.values(m.segs).some((s) => s.a === sel.id || s.b === sel.id) || Object.values(m.centrais || {}).some((c) => c.node === sel.id);
                if (usado) m.nodes[sel.id] = { p: m.nodes[sel.id].p, tipo: 'livre', nota: '' };
                else delete m.nodes[sel.id];
              });
              setSel(null);
            }}>Excluir ponto (o tubo fica)</button>
          ) : null}
          {grauNo(model, sel.id) === 1 && (
            <button className="danger leve" title="Apaga só o último pedaço de tubo que chega aqui. O resto da rede continua." onClick={() => {
              if (!confirm('Apagar só o último pedaço de tubo que chega neste ponto? O resto da rede continua.')) return;
              update((m) => {
                for (const s of Object.values(m.segs)) if (s.a === sel.id || s.b === sel.id) delete m.segs[s.id];
                delete m.nodes[sel.id];
                limparSoltos(m);
              });
              setSel(null);
            }}>Apagar o último tubo</button>
          )}
        </div>
        </MaisOpcoes>
      </div>
    );
  }
  if (sel.tipo === 'central') return <PainelCentral c={model.centrais?.[sel.id]} update={update} setSel={setSel} model={model} dados={dados} />;
  const s = model.segs[sel.id];
  if (!s) return null;
  const L = segLen(model, s);
  return <PainelSeg key={sel.id + L} s={s} L={L} model={model} update={update} setSel={setSel} dados={dados} supSel={sel.tipo === 'sup' ? sel.j : null} />;
}

function PainelSeg({ s, L, model, update, setSel, dados, supSel }) {
  const ts = suportesSeg(model, s, dados.espacamento), manual = Array.isArray(s.supPos);
  const setSup = (lista) => update((m) => { m.segs[s.id].supPos = lista.map((t) => Math.round(t * 1000) / 1000).sort((a, b) => a - b); });
  const porUm = () => { const pts = [0, ...ts, 1]; let melhor = 0; for (let i = 1; i < pts.length - 1; i++) if (pts[i + 1] - pts[i] > pts[melhor + 1] - pts[melhor]) melhor = i; setSup([...ts, (pts[melhor] + pts[melhor + 1]) / 2]); };
  const tirar = (j) => { setSup(ts.filter((_, k) => k !== j)); setSel({ tipo: 'seg', id: s.id }); };
  const blocoSup = !s.existente && !s.oculto && (
    <div className={'sup-bloco' + (supSel != null ? ' ativo' : '')}>
      <div className="sup-tit">🔩 Suportes neste trecho: <b>{ts.length}</b> <span className="muted small">{manual ? '(ajustado à mão)' : `(automático, 1 a cada ${String(dados.espacamento || 1).replace('.', ',')} m)`}</span></div>
      {supSel != null && ts[supSel] != null && <button className="danger wide" onClick={() => tirar(supSel)}>🗑 Excluir o suporte selecionado</button>}
      <div className="sup-btns">
        <button disabled={!ts.length} onClick={() => tirar(supSel ?? ts.length - 1)}>－ Tirar um</button>
        <button onClick={porUm}>＋ Pôr um</button>
        {manual && <button onClick={() => update((m) => { delete m.segs[s.id].supPos; })}>↺ Automático</button>}
      </div>
      <div className="muted small">Toque num suporte no desenho para escolher qual excluir.</div>
    </div>
  );
  const zonaAuto = useMemo(() => { const m2 = { ...model, segs: { ...model.segs, [s.id]: { ...s, pressao: undefined } } }; return zonasPressao(m2, dados).zona[s.id]; }, [model, dados, s]);
  const [val, setVal] = useState(fmtM(L));
  const aplicar = () => {
    const nL = parseFloat(val.replace(',', '.'));
    if (!(nL > 0)) return;
    update((m) => {
      const seg = m.segs[s.id];
      const d = segDir(m, seg);
      const old = segLen(m, seg);
      moveBranch(m, seg, seg.b, d.map((v) => v * (nL - old)));
      for (const id in m.nodes) m.nodes[id].p = m.nodes[id].p.map(r2);
    });
  };
  const cel = useCelular();
  const [aba, setAba] = useState(null);
  const ver = (k) => !cel || aba === k;
  const tubo = `${NOME_CURTO?.[s.f || dados.familia] || ''} ${diamLabel(s.f || dados.familia, s.d)}`;
  const nPar = (s.paredes || []).length;
  return (
    <div className="painel">
      <Alca />
      <div className="painel-head"><b>{cel ? `Trecho · ${tubo}` : 'Trecho selecionado'}</b><button onClick={() => setSel(null)}>✕</button></div>
      <ProblemasAqui alvo={{ tipo: 'seg', id: s.id }} model={model} dados={dados} update={update} />
      {s.dAuto && s.dBase != null && <div className="bit-auto">📐 <b>Bitola automática: {s.d} mm</b> (desenhado {s.dBase} mm). A perda de carga pediu um tubo maior; as conexões já acompanham.</div>}
      {s.dForcado && <div className="bit-auto forc">🔒 Bitola fixada por você: o cálculo não mexe neste trecho. <button className="link-btn" onClick={() => update((m) => { delete m.segs[s.id].dForcado; })}>Voltar ao automático</button></div>}
      {s.dManual && !s.dForcado && !s.existente && <div className="bit-auto">✋ Bitola escolhida à mão: o sistema só aumenta se a perda de carga exigir. <button className="link-btn" onClick={() => update((m) => { delete m.segs[s.id].dManual; })}>Deixar automática</button></div>}
      <span className="pt-dica">Para ligar este tubo em outro ponto, arraste a bolinha azul da ponta até lá.</span>
      {s.foto && <button className="foto-ref" onClick={() => window.dispatchEvent(new CustomEvent('abrir-levantamento', { detail: { foto: Number(String(s.foto).split('.')[0]) - 1 } }))}>📷 Trecho {s.foto} · ver na foto {String(s.foto).split('.')[0]}</button>}
      <label className="comp-lin">{!cel && 'Comprimento (m)'}
        <div className="inline">
          <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && aplicar()} />
          {cel && <span className="un">m</span>}
          <button className="primary" onClick={aplicar}>Aplicar</button>
        </div>
      </label>
      {cel && (
        <div className="seg-chips">
          {[['dir', 'Girar'], ['mat', 'Material'], ['sup', `Suportes (${ts.length})`, s.existente || s.oculto], ['par', nPar ? `Parede (${nPar})` : 'Parede'], ['mais', 'Mais opções']].filter((x) => !x[2]).map(([k, t]) => (
            <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(aba === k ? null : k)}>{t}</button>
          ))}
          <button className="chip-excluir" onClick={() => { update((m) => { delete m.segs[s.id]; limparSoltos(m); }); setSel(null); }}>🗑 Excluir trecho</button>
        </div>
      )}
      {ver('dir') && (() => {
        const pa = model.nodes[s.a]?.p, pb = model.nodes[s.b]?.p; if (!pa || !pb) return null;
        const L0 = Math.hypot(...pb.map((v, i) => v - pa[i])) || 1, du = pb.map((v, i) => Math.round((v - pa[i]) / L0));
        const D6 = [['+x', 'Direita ↘'], ['-x', 'Esquerda ↖'], ['+y', 'Frente ↙'], ['-y', 'Fundo ↗'], ['+z', 'Sobe ↑'], ['-z', 'Desce ↓']];
        const DV = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
        const atualK = Object.keys(DV).find((k) => DV[k].every((v, i) => v === du[i]));
        return (
          <div className="sup-bloco">
            <b>↻ Direção deste trecho</b>
            <span className="pt-dica">Toque na direção certa: o trecho gira e a rede depois dele acompanha.</span>
            <div className="pt-dirs">{D6.map(([k, t]) => <button key={k} className={atualK === k ? 'on' : ''} onClick={() => { let erro = null; update((m) => { erro = girarTrecho(m, s.id, DV[k]); }); if (erro) alert(erro); }}>{t}</button>)}</div>
          </div>
        );
      })()}
      {ver('mat') && (
        <label>Material e diâmetro
          <SeletorTubo value={`${s.f || dados.familia}|${s.d}`} onChange={(v) => update((m) => { const [f, d] = v.split('|'); const sg = m.segs[s.id]; sg.f = f; sg.d = d; sg.dManual = true; delete sg.dBase; delete sg.dAuto; })} />
        </label>
      )}
      {ver('mat') && !s.existente && (
        <div className="forcar">
          <label className="check"><input type="checkbox" checked={!!s.dForcado} onChange={(e) => update((m) => { const sg = m.segs[s.id]; if (e.target.checked) { sg.dForcado = true; delete sg.dAuto; delete sg.dBase; } else delete sg.dForcado; })} /> 🔒 <b>Usar a minha escolha</b> neste trecho (o cálculo não muda)</label>
          <button className="link-btn" onClick={() => { if (!confirm(`Usar ${rotuloTubo(s.f || dados.familia, s.d)} em toda a rede nova? O cálculo deixa de ajustar a bitola e as conexões seguem a sua escolha.`)) return; update((m) => { for (const sg of Object.values(m.segs)) { if (sg.existente || (sg.f || dados.familia) !== (s.f || dados.familia)) continue; sg.d = s.d; sg.dForcado = true; delete sg.dAuto; delete sg.dBase; delete sg.dManual; } }); }}>Usar {rotuloTubo(s.f || dados.familia, s.d)} em toda a rede</button>
          {s.dForcado && <span className="aviso-forcado">⚠️ Bitola escolhida por você. Se o tubo for menor que o cálculo pede, pode faltar pressão ou vazão no equipamento (falha no funcionamento). O aviso fica na revisão.</span>}
        </div>
      )}
      {ver('mais') && (
      <div className="row2">
        <label className="check"><input type="checkbox" checked={!!s.existente} onChange={(e) => update((m) => { m.segs[s.id].existente = e.target.checked; })} /> Rede existente (verde, fora da lista)</label>
        <label className="check"><input type="checkbox" checked={!!s.oculto} onChange={(e) => update((m) => { m.segs[s.id].oculto = e.target.checked; })} /> Enterrada / atrás de algo (tracejada)</label>
        <label>Pressão deste trecho
          <select value={s.pressao || ''} onChange={(e) => update((m) => { m.segs[s.id].pressao = e.target.value || undefined; })}>
            <option value="">Automática{zonaAuto ? ` (${zonaAuto})` : ''}</option>
            {PRESSOES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <span className="muted small">Vale para este trecho e para a rede depois dele.</span>
        </label>
        {s.existente && <label className="check"><input type="checkbox" checked={!!s.cotar} onChange={(e) => update((m) => { m.segs[s.id].cotar = e.target.checked; })} /> Mostrar cota</label>}
      </div>
      )}
      {ver('par') && (<div className={'sup-bloco' + ((s.paredes || []).length ? ' parede' : '')}>
        <label className="check"><input type="checkbox" checked={!!(s.paredes || []).length} onChange={(e) => update((m) => { if (e.target.checked) m.segs[s.id].paredes = [0.5]; else { delete m.segs[s.id].paredes; delete m.segs[s.id].paredeLuva; } })} /> 🧱 Este trecho atravessa parede (furo em alvenaria)</label>
        {(s.paredes || []).map((t, k) => (
          <div key={k} className="parede-lin">
            <span className="muted small">Parede {k + 1}: posição no trecho</span>
            <input type="range" min="5" max="95" value={Math.round(t * 100)} onChange={(e) => update((m) => { m.segs[s.id].paredes[k] = Number(e.target.value) / 100; }, { merge: 'par' + s.id + k })} />
            <span className="small">{String((t * L).toFixed(2)).replace('.', ',')} m</span>
            <button onClick={() => update((m) => { m.segs[s.id].paredes.splice(k, 1); if (!m.segs[s.id].paredes.length) delete m.segs[s.id].paredes; })}>✕</button>
          </div>
        ))}
        {(s.paredes || []).length > 0 && <>
          <button onClick={() => update((m) => { m.segs[s.id].paredes.push(0.25); })}>＋ Outra parede neste trecho</button>
          <label className="check"><input type="checkbox" checked={!!s.paredeLuva} onChange={(e) => update((m) => { m.segs[s.id].paredeLuva = e.target.checked; })} /> Com tubo luva (camisa de proteção) — entra na lista</label>
          <label>Texto no desenho<input value={s.paredeTexto || ''} placeholder="furo em alvenaria" onChange={(e) => update((m) => { m.segs[s.id].paredeTexto = e.target.value; }, { merge: 'pt' + s.id })} /></label>
        </>}
      </div>
      )}
      {(ver('sup') || (cel && supSel != null)) && blocoSup}
      {ver('mais') && (
      <div className="painel-foot">
        <span className="muted">Mudar o comprimento empurra o resto da rede junto.</span>
        <button className="danger" onClick={() => { update((m) => { delete m.segs[s.id]; limparSoltos(m); }); setSel(null); }}>Excluir trecho</button>
      </div>
      )}
    </div>
  );
}

const CAP_M3 = { B500: 0.5, B1000: 1, B2000: 2, B4000: 4 };
export function afastEnterrado(tanque) {
  const v = CAP_M3[tanque] || 0;
  if (v <= 8) return { divisa: 3, passeio: v > 5.5 ? 7.5 : 3, entre: v <= 2 ? 0 : 1.0, v };
  return { divisa: 15, passeio: v > 120 ? 22.5 : 15, entre: 1.5, v };
}
function RegrasEnterrado({ c }) {
  const a = afastEnterrado(c.tanque), ent = c.local === 'enterrado';
  return (
    <div className="tip regras-ent">
      <b>{ent ? '⬇ Tanque enterrado' : '⛰ Tanque aterrado'} · {c.tanque} ({String(a.v).replace('.', ',')} m³)</b>
      <ul>
        <li>{ent ? 'Na cova, com o topo do tanque a no mínimo 0,30 m abaixo do solo.' : 'No nível do solo, todo coberto com no mínimo 0,30 m de terra ou areia.'} Material sem pedras nem abrasivos.</li>
        <li>Proteção anticorrosiva que o aterro não danifique (o tanque precisa vir preparado para enterrar).</li>
        <li>Afastamentos medidos da <b>válvula de segurança, do bocal de enchimento e do indicador de nível</b>: {a.divisa} m de divisas e edificações; {a.passeio} m do passeio público.</li>
        <li>Enchimento e indicador de nível a 3 m de fontes de ignição, aberturas e ventilação.</li>
        <li>Em caixa de alvenaria o afastamento cai pela metade, com no mínimo 1,0 m do costado até divisa ou edificação.</li>
        <li>Entre tanques: {a.entre ? `${String(a.entre).replace('.', ',')} m` : 'sem afastamento mínimo (deixar espaço para manutenção)'}. Nunca um sobre o outro.</li>
        <li>Área cercada com estacas e correntes, sem outro uso e sem cobertura de material combustível. Se passa veículo perto, barreira de proteção (mureta ou pilares).</li>
        <li>Terreno com lençol freático alto ou risco de inundação: ancorar o tanque contra flutuação.</li>
        <li>Válvula de segurança com no mínimo 70% da vazão exigida para tanque de superfície. Tomada de abastecimento nunca em caixa subterrânea.</li>
        <li>Avaliação da central a cada 5 anos no máximo. Confira também a norma do Corpo de Bombeiros do estado.</li>
      </ul>
    </div>
  );
}
export function EscolhaCentral({ c, set, opcaoPecas = true }) {
  const t = TANQUES[c.tanque] || TANQUES.B190;
  const pequeno = t.so === 'v';
  const nc = normCentral(c);
  const arrs = arranjosDe(c.tanque);
  const opcArr = Object.keys(ARRANJOS).filter((k) => arrs.includes(k) || (pequeno ? ['linha', 'em_l', 'em_u', 'agrupado'] : ['linha', 'agrupado']).includes(k));
  const [verLista, setVerLista] = useState(false);
  const mc = useMemo(() => montarCentral(nc), [JSON.stringify(nc)]);
  const L = layoutCentral({ ...c, w: 0, d: 0 });
  return (
    <>
      {opcaoPecas && (
        <div className="sub"><span>Esta central é</span>
          <button className={!c.semPecas ? 'on' : ''} onClick={() => set({ semPecas: false })}>Nova (entra na lista de peças)</button>
          <button className={c.semPecas ? 'on' : ''} onClick={() => set({ semPecas: true })}>Existente (só representação)</button>
        </div>
      )}
      {opcaoPecas && c.semPecas && <div className="tip">Central existente: aparece no desenho e no cálculo da rede, mas <b>as peças dela não entram na lista</b>.</div>}
      <div className="sub"><span>Tipo de recipiente</span>
        {Object.entries(TANQUES).map(([k, x]) => <button key={k} className={c.tanque === k ? 'on' : ''} onClick={() => set({ tanque: k, orient: x.so === 'v' ? 'v' : (c.orient || 'v'), arranjo: undefined, qtd: Math.min(x.so === 'v' ? 16 : 10, c.qtd || 1), ...(x.so === 'v' ? { vap: 0 } : {}), ...(['B100', 'P13', 'P45'].includes(k) ? { ligLiq: false, tomada: false } : {}) })}>{x.nome}</button>)}
      </div>
      <div className="qtd">
        <span>Quantidade de recipientes</span>
        <button onClick={() => set({ qtd: Math.max(1, (c.qtd || 1) - 1) })}>−</button>
        <b>{c.qtd || 1}</b>
        <button onClick={() => set({ qtd: Math.min(pequeno ? 16 : 10, (c.qtd || 1) + 1) })}>＋</button>
      </div>
      {!pequeno && (
        <div className="sub"><span>Instalação do tanque</span>
          {[['superficie', 'Superfície'], ['enterrado', 'Enterrado'], ['aterrado', 'Aterrado']].map(([k, x]) => <button key={k} className={nc.local === k ? 'on' : ''} onClick={() => set({ local: k, ...(k !== 'superficie' ? { orient: 'h', vap: 0 } : {}) })}>{x}</button>)}
        </div>
      )}
      {!pequeno && nc.local !== 'superficie' && <RegrasEnterrado c={nc} />}
      {!pequeno && nc.local === 'superficie' && (
        <div className="sub"><span>Posição do tanque</span>
          {[['v', 'Vertical'], ['h', 'Horizontal (sobre sapatas)']].map(([k, x]) => <button key={k} className={nc.orient === k ? 'on' : ''} onClick={() => set({ orient: k })}>{x}</button>)}
        </div>
      )}
      <div className="sub"><span>Arranjo</span>
        {opcArr.map((k) => <button key={k} className={nc.arranjo === k ? 'on' : ''} onClick={() => set({ arranjo: k })}>{ARRANJOS[k]}{arrs.includes(k) ? '' : ' *'}</button>)}
      </div>
      <div className="sub"><span>Regulagem</span>
        {Object.entries(REGULAGENS).map(([k, x]) => <button key={k} className={nc.regulagem === k ? 'on' : ''} onClick={() => set({ regulagem: k })}>{k} · {x.nome}</button>)}
      </div>
      {pequeno && (
        <>
          <div className="sub"><span>Laterais do abrigo</span>
            {[['alvenaria', 'Alvenaria com ventilação'], ['abertas', 'Abertas com tela']].map(([k, x]) => <button key={k} className={(c.laterais || 'alvenaria') === k ? 'on' : ''} onClick={() => set({ laterais: k })}>{x}</button>)}
          </div>
          {aceitaLiquida(c) && <div className="sub"><span>Rede líquida</span><button className={c.tomada ? 'on' : ''} onClick={() => set({ tomada: !c.tomada, pitstop: false })}>{c.tomada ? '✓ ' : ''}Tomada de abastecimento a distância</button></div>}
          <label className="check"><input type="checkbox" checked={!!c.projecao} onChange={(e) => set({ projecao: e.target.checked })} /> A menos de 1 m da divisa (parede de fundo 50 cm acima da laje)</label>
        </>
      )}
      {!pequeno && (
        <>
          <div className="qtd">
            <span>Vaporizadores</span>
            <button onClick={() => set({ vap: Math.max(0, nc.vap - 1) })}>−</button>
            <b>{nc.vap}</b>
            <button onClick={() => set({ vap: Math.min(4, nc.vap + 1) })}>＋</button>
          </div>
          {nc.vap > 0 && (
            <div className="sub"><span>Capacidade do vaporizador</span>
              {VAPS.map((x) => <button key={x.cap} className={nc.vapCap === x.cap ? 'on' : ''} onClick={() => set({ vapCap: x.cap })}>{x.nome}</button>)}
            </div>
          )}
          {nc.tomada && (
            <div className="qtd">
              <span>Distância da tomada até a central (m)</span>
              <button onClick={() => set({ distLiq: Math.max(0, (c.distLiq || 0) - 5) })}>−5</button>
              <b>{c.distLiq || 0}</b>
              <button onClick={() => set({ distLiq: (c.distLiq || 0) + 5 })}>＋5</button>
            </div>
          )}
          <div className="sub"><span>Equipamentos</span>
            <button className={nc.filtro ? 'on' : ''} onClick={() => set({ filtro: !nc.filtro })}>{nc.filtro ? '✓ ' : ''}Filtro P90</button>
            <button className={nc.bloqueador ? 'on' : ''} onClick={() => set({ bloqueador: !nc.bloqueador })}>{nc.bloqueador ? '✓ ' : ''}Bloqueador de líquido</button>
            <button className={nc.tomada ? 'on' : ''} onClick={() => set({ tomada: !nc.tomada, pitstop: false })}>{nc.tomada ? '✓ ' : ''}Tomada de abastecimento a distância (rede líquida)</button>
          </div>
          <div className="sub"><span>Pit Stop (abastecimento de empilhadeiras)</span>
            {[['nao', 'Sem Pit Stop'], ['central', 'Interligado nesta central'], ['exclusivo', 'Tanque só para o Pit Stop']].map(([k, x]) => <button key={k} className={nc.pit === k ? 'on' : ''} onClick={() => set(k === 'exclusivo' ? { pit: k, qtd: 1, vap: 0, filtro: false, bloqueador: false, tomada: false } : { pit: k })}>{x}</button>)}
          </div>
        </>
      )}
      <div className="tip">{L.abrigo ? <>{t.nome}: abrigo de alvenaria <b>{fmtM(L.RW)} x {fmtM(L.RD)} m</b>.</> : <>Tela <b>{fmtM(L.FW)} x {fmtM(L.FD)} m</b>{L.casa ? <> + casa de equipamentos {fmtM(L.FW)} x 2,00 m</> : ''} · base {fmtM(L.RW)} x {fmtM(L.RD)} m{nc.orient === 'h' ? ' · sapatas 0,40 x 1,00 x 0,40 m' : ''}.</>}</div>
      {!(opcaoPecas && c.semPecas) && <div className="tip pecas-central">
        <b>{mc.itens.length} itens na lista</b> · base {mc.base || '—'} {mc.exato ? <span className="ok">padrão exato</span> : <span className="est">ajustado (itens marcados ≈)</span>}
        {mc.notas.map((x, i) => <div key={i} className="nota">• {x}</div>)}
        <button className="link" onClick={() => setVerLista(!verLista)}>{verLista ? 'Ocultar peças' : 'Ver peças da central'}</button>
        {verLista && (
          <table className="mini-lista"><tbody>
            {mc.itens.map((it, i) => <tr key={i} className={it.estimado ? 'est' : ''}><td>{fmtQ(it.qtd)} {it.un}</td><td>{it.cod}</td><td>{it.desc}{it.estimado ? ' ≈' : ''}</td></tr>)}
          </tbody></table>
        )}
      </div>}
    </>
  );
}
const fmtQ = (q) => (Number.isInteger(q) ? q : String(Math.round(q * 10) / 10).replace('.', ','));

function NovaCentral({ onClose, onAplicar }) {
  const [c, setC] = useState({ tanque: 'B190', qtd: 3, orient: 'v', regulagem: 'A', laterais: 'alvenaria', vap: 0, vapCap: 250, filtro: false, bloqueador: false });
  const set = (p) => setC((x) => ({ ...x, ...p }));
  return (
    <div className="menu-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="menu-pecas">
        <div className="menu-head"><b>Nova central de GLP</b><button className="x" onClick={onClose}>✕</button></div>
        <div className="menu-corpo nc">
          <EscolhaCentral c={c} set={set} />
          <button className="primary wide" onClick={() => onAplicar(c)}>Aplicar e inserir a central</button>
        </div>
      </div>
    </div>
  );
}

// Kit tomada de abastecimento a distância (rede líquida): escolhe a central, informa a distância e já vê a lista do kit
export function KitTomada({ model, update, fechar, centralId }) {
  const ests = Object.values(model.centrais || {}).filter(aceitaLiquida);
  const [cid, setCid] = useState(centralId && ests.some((c) => c.id === centralId) ? centralId : ests[0]?.id);
  const c = ests.find((x) => x.id === cid);
  const q = c?.qtd || 1;
  const inserir = () => { update((m) => Object.assign(m.centrais[cid], Object.values(m.nodes).some((x) => x.equip === 'tomada') ? { ligLiq: true, tomada: false } : { tomada: true }, { pitstop: false, pit: m.centrais[cid].pit === 'exclusivo' ? 'nao' : m.centrais[cid].pit })); fechar('✓ Kit tomada de abastecimento incluído: as peças já estão na lista, separadas (tomada e material por tanque).'); };
  const tabela = (lst, mult) => <table className="kit-lista"><thead><tr><th>Qtd</th><th>Código</th><th>Peça</th></tr></thead><tbody>{lst.map(([cod, desc, n]) => <tr key={cod}><td>{n * mult}</td><td>{cod}</td><td>{desc}</td></tr>)}</tbody></table>;
  return (
    <div className="modal-bg kit-bg" onClick={() => fechar()}>
      <div className="modal kit-tomada" onClick={(e) => e.stopPropagation()}>
        <div className="painel-head"><b>⛽ Kit tomada de abastecimento (rede líquida)</b><button onClick={() => fechar()}>✕</button></div>
        {!ests.length ? (
          <p className="muted">Este kit vai em central de B190 ou de tanque estacionário (B500 a B4000). Insira a central primeiro em <b>▭ Central</b>.</p>
        ) : (
          <>
            {ests.length > 1 && <div className="sub"><span>Central</span>{ests.map((x, i) => <button key={x.id} className={x.id === cid ? 'on' : ''} onClick={() => setCid(x.id)}>Central {i + 1} · {x.qtd} × {x.tanque}</button>)}</div>}
            {ests.length === 1 && <p className="small muted">Central: {c.qtd} × {c.tanque}{c.tomada ? ' · kit já incluído (pode atualizar)' : ''}</p>}
            <div className="bom-grupo">⛽ Tomada de abastecimento (ponta)</div>
            {tabela(KIT_TOMADA, 1)}
            <div className="bom-grupo">🛢 Material por tanque dentro da central ({q} × {c.tanque})</div>
            {tabela(KIT_TOMADA_TANQUE, q)}
            <p className="small muted">Lista padrão Consigaz. O tubo da rede líquida sai do desenho (trechos de aço 1").</p>
            <div className="row-gap">
              <button className="primary" onClick={inserir}>{c?.tomada ? 'Atualizar o kit' : 'Inserir o kit'}</button>
              {c?.tomada && <button onClick={() => { update((m) => { m.centrais[cid].tomada = false; }); fechar('Kit tomada de abastecimento retirado.'); }}>Retirar o kit</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PainelCentral({ c, update, setSel, model, dados }) {
  const [v, setV] = useState(() => ({ w: fmtM(c?.w || 2), d: fmtM(c?.d || 1), h: fmtM(c?.htela || 1.8), af: fmtM(c?.afast ?? 1.0) }));
  if (!c) return null;
  const set = (patch) => update((m) => Object.assign(m.centrais[c.id], patch));
  const num = (t) => parseFloat(String(t).replace(',', '.'));
  const aplicar = () => {
    const w = num(v.w), d = num(v.d), h = num(v.h) || 1.8;
    if (!(w > 0 && d > 0 && h > 0)) return;
    update((m) => {
      const ct = m.centrais[c.id];
      if (!ct.o) ct.o = origemCentral(ct, layout3(m)) || [0, 0, 0];
      const af = num(v.af);
      Object.assign(ct, { w, d, htela: h, afast: af >= 0 ? af : 1.0 });
    });
  };
  const t = TANQUES[c.tanque === 'P190' ? 'B190' : c.tanque] || TANQUES.B190;
  return (
    <div className="painel">
      <Alca />
      <div className="painel-head"><b>Central de GLP</b><button onClick={() => setSel(null)}>✕</button></div>
      <ProblemasAqui alvo={{ tipo: 'central', id: c.id }} model={model} dados={dados} update={update} />
      {aceitaLiquida(c) && !c.tomada && (
        <div className="kit-resumo">
          <label className="check"><input type="checkbox" checked={!!c.ligLiq} onChange={(e) => set({ ligLiq: e.target.checked })} /> 🔗 <b>Ligação da rede líquida nos tanques</b></label>
          <span>{c.qtd} tanque{c.qtd > 1 ? 's' : ''} × {KIT_TOMADA_TANQUE.length} peças: {KIT_TOMADA_TANQUE.map(([cod, d, q]) => `${q * c.qtd} ${d}`).join(' · ')}</span>
        </div>
      )}
      {aceitaLiquida(c) && <button onClick={() => window.dispatchEvent(new CustomEvent('kit-tomada', { detail: c.id }))}>⛽ {c.tomada ? `Kit tomada de abastecimento (${c.distLiq || 0} m) · editar` : 'Inserir kit tomada de abastecimento'}</button>}
      <div className="row3">
        <label>Radier larg. (m)<input inputMode="decimal" value={v.w} onChange={(e) => setV({ ...v, w: e.target.value })} /></label>
        <label>Radier prof. (m)<input inputMode="decimal" value={v.d} onChange={(e) => setV({ ...v, d: e.target.value })} /></label>
        <label>{(TANQUES[c.tanque] || {}).so === 'v' ? 'Altura abrigo (m)' : 'Altura tela (m)'}<input inputMode="decimal" value={v.h} onChange={(e) => setV({ ...v, h: e.target.value })} /></label>
      </div>
      {(TANQUES[c.tanque] || {}).so !== 'v' && <label className="full">Afastamento da tela até os recipientes (m)<input inputMode="decimal" value={v.af} onChange={(e) => setV({ ...v, af: e.target.value })} /></label>}
      <button className="primary" onClick={aplicar}>Aplicar medidas</button>

      
      <EscolhaCentral c={c} set={set} />
      <button onClick={() => set({ rot: ((c.rot || 0) + 1) % 4 })}>↻ Girar 90°</button>
      <div className="painel-foot">
        <span className="muted">Arraste a central para mudar de lugar (a rede não se move). Para sair com a rede, arraste a partir do ponto de saída.</span>
        <button className="danger" onClick={() => { update((m) => { const ct = m.centrais[c.id]; delete m.centrais[c.id]; const temSeg = Object.values(m.segs).some((s) => s.a === ct.node || s.b === ct.node); if (!temSeg) delete m.nodes[ct.node]; }); setSel(null); }}>Excluir central</button>
      </div>
    </div>
  );
}

function grauNo(m, id) { let g = 0; for (const s of Object.values(m.segs)) { if (s.a === id) g++; if (s.b === id) g++; } return g; }

export function limparSoltos(m) {
  const deg = {};
  for (const s of Object.values(m.segs)) { deg[s.a] = 1; deg[s.b] = 1; }
  for (const c of Object.values(m.centrais || {})) deg[c.node] = 1;
  if (!Object.keys(m.segs).length && !Object.keys(m.centrais || {}).length) return;
  for (const id of Object.keys(m.nodes)) if (!deg[id]) delete m.nodes[id];
}

// peças geradas neste ponto: trocar modelo, remover ou incluir peças (te 20x1/2x20, niple etc.)
function BuscaPeca({ catalogo, onPick, placeholder = 'Buscar por código ou descrição (ex.: niple 1/2)' }) {
  const [q, setQ] = useState('');
  const sa = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termos = sa(q.trim()).split(/\s+/).filter(Boolean);
  const res = termos.length ? catalogo.filter((c) => { const t = sa(c.cod + ' ' + c.desc); return termos.every((w) => t.includes(w)); }).slice(0, 30) : [];
  return (
    <div className="busca-peca">
      <input value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} />
      {res.length > 0 && <div className="busca-res">{res.map((c) => <button key={c.cod} onClick={() => { onPick(c); setQ(''); }}><b>{c.cod}</b><span>{c.desc}</span>{c.est != null && <small className={Number(c.est) > 0 ? 'est-ok' : 'est-zero'}>estoque: {c.est}</small>}</button>)}</div>}
    </div>
  );
}

function PecasDoNo({ id, n, model, dados, catalogo, set, update }) {
  const [kits, setKits] = useState(() => { try { return JSON.parse(localStorage.getItem('iso_kits') || '[]'); } catch { return []; } });
  const salvarKits = (k) => { setKits(k); try { localStorage.setItem('iso_kits', JSON.stringify(k)); } catch { /* */ } };
  const [aberto, setAberto] = useState(false);
  const [trocando, setTrocando] = useState(null);
  const porNo = useMemo(() => (aberto ? gerarLista(model, dados).porNo || {} : {}), [aberto, model, dados]);
  const auto = porNo[id] || [];
  const iguais = (k) => Object.keys(porNo).filter((o) => o !== id && porNo[o].some((p) => p.k === k));
  const aplicarTodos = (k, cod) => update((m) => { for (const o of [id, ...iguais(k)]) { const nn = m.nodes[o]; if (!nn) continue; nn.trocas = { ...(nn.trocas || {}) }; if (cod) nn.trocas[k] = cod; else delete nn.trocas[k]; } });
  const trocas = n.trocas || {}, pecas = n.pecas || [];
  const desc = (cod) => catalogo.find((c) => c.cod === cod)?.desc || '';
  const qtdAlt = Object.keys(trocas).length + pecas.length;
  return (
    <div className="pecas-no">
      <button className="full" onClick={() => setAberto(!aberto)}>🔧 Peças desta conexão {qtdAlt ? `(${qtdAlt} alteração${qtdAlt > 1 ? 'ões' : ''})` : ''} {aberto ? '▲' : '▼'}</button>
      {aberto && (
        <div className="pecas-no-corpo">
          {auto.length === 0 && pecas.length === 0 && <p className="muted small">Nenhuma peça automática neste ponto.</p>}
          {auto.map((p) => {
            const t = trocas[p.k];
            return (
              <div key={p.k} className={'peca-linha' + (t === '-' ? ' removida' : '')}>
                <div><b>{t && t !== '-' ? t : p.cod || '—'}</b> {t && t !== '-' ? desc(t) : p.desc} <span className="muted">× {p.qtd}</span>
                  {t && t !== '-' && <div className="muted small">no lugar de {p.cod} {p.desc}</div>}</div>
                <div className="peca-acoes">
                  <button onClick={() => setTrocando(trocando === p.k ? null : p.k)}>Trocar</button>
                  {t ? <button onClick={() => { const x = { ...trocas }; delete x[p.k]; set({ trocas: x }); }}>Desfazer</button>
                    : <button onClick={() => set({ trocas: { ...trocas, [p.k]: '-' } })}>Remover</button>}
                </div>
                {t && iguais(p.k).length > 0 && <button className="todos" onClick={() => aplicarTodos(p.k, t)}>⇉ Aplicar em todas as {iguais(p.k).length + 1} conexões iguais ({p.cod || p.desc})</button>}
                {trocando === p.k && <BuscaPeca catalogo={catalogo} placeholder="Escolha a peça (ex.: te 20 1/2 femea)" onPick={(c) => { set({ trocas: { ...trocas, [p.k]: c.cod } }); setTrocando(null); }} />}
              </div>
            );
          })}
          {pecas.map((pc, i) => (
            <div key={i} className="peca-linha extra">
              <div><b>{pc.cod}</b> {desc(pc.cod)}</div>
              <div className="peca-acoes">
                <input className="qtd" inputMode="numeric" value={pc.qtd} onChange={(e) => { const x = [...pecas]; x[i] = { ...pc, qtd: Number(e.target.value) || 0 }; set({ pecas: x }); }} />
                <button onClick={() => set({ pecas: pecas.filter((_, j) => j !== i) })}>✕</button>
              </div>
            </div>
          ))}
          <div className="muted small" style={{ marginTop: 6 }}>＋ Incluir peça neste ponto (niple, bucha, adaptador…)</div>
          <BuscaPeca catalogo={catalogo} onPick={(c) => set({ pecas: [...pecas, { cod: c.cod, qtd: 1 }] })} />
          <div className="kits">
            <div className="muted small">⭐ Kits favoritos</div>
            {kits.length === 0 && <div className="muted small">Inclua peças acima e toque em "Salvar como kit" para reutilizar em outros pontos.</div>}
            {kits.map((k, i) => (
              <div key={i} className="kit">
                <button className="kit-usar" onClick={() => set({ pecas: [...pecas, ...k.pecas.map((x) => ({ ...x }))] })}>＋ {k.nome} <span className="muted small">({k.pecas.length} peça{k.pecas.length > 1 ? 's' : ''})</span></button>
                <button onClick={() => confirm(`Excluir o kit "${k.nome}"?`) && salvarKits(kits.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            {pecas.length > 0 && <button onClick={() => { const nome = prompt('Nome do kit (ex.: Tê fêmea + niple + válvula)'); if (nome) salvarKits([...kits, { nome, pecas: pecas.map((x) => ({ cod: x.cod, qtd: x.qtd })) }]); }}>💾 Salvar peças incluídas como kit</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// confirmação da conexão gerada automaticamente (cotovelo, tê, luva, redução…)
const sa2 = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
function alternativas(catalogo, desc) {
  const D = sa2(desc);
  const tipo = ['COTOVELO', 'CURVA', 'TE', 'LUVA', 'UNIAO', 'BUCHA', 'REDUCAO', 'CONECTOR', 'NIPLE', 'CRUZETA'].find((t) => new RegExp('^' + t + '\\b').test(D) || D.includes(t + ' '));
  const fam = ['MULTI', 'COBRE', 'PEAD', 'SOLDA'].find((f) => D.includes(f));
  const mm = (D.match(/(\d+)\s*MM/) || [])[1];
  const pol = (D.match(/(\d+\s\d\/\d|\d\/\d|\d)"/) || [])[1];
  if (!tipo) return [];
  return catalogo.filter((c) => {
    const t = sa2(c.desc);
    if (!(t.startsWith(tipo + ' ') || t.includes(' ' + tipo + ' '))) return false;
    if (fam && !t.includes(fam)) return false;
    if (mm && (t.match(/(\d+)\s*MM/) || [])[1] !== mm) return false;
    if (!mm && pol && !t.includes(pol + '"')) return false;
    return true;
  }).slice(0, 25);
}

function ConfirmarConexao({ id, model, dados, catalogo, onApply, onClose }) {
  const itens = useMemo(() => (gerarLista(model, dados).porNo?.[id] || []), [model, dados, id]);
  const n = model.nodes[id];
  const [esc, setEsc] = useState(() => Object.fromEntries(itens.map((p) => [p.k, n.trocas?.[p.k] || p.cod])));
  const [busca, setBusca] = useState(null);
  useEffect(() => { if (!itens.length) onClose(); }, [itens.length]); // eslint-disable-line
  if (!itens.length) return null;
  const desc = (cod) => catalogo.find((c) => c.cod === cod)?.desc || '';
  const est = (cod) => { const e = catalogo.find((c) => c.cod === cod)?.est; return e == null ? null : Number(e); };
  return (
    <div className="mp-fundo" onClick={onClose}>
      <div className="mp" onClick={(e) => e.stopPropagation()}>
        <div className="mp-cab"><b>Confirmar conexão</b><span className="muted small">O app sugeriu a peça abaixo. Se for essa, toque em Confirmar; senão escolha outra.</span></div>
        <div className="mp-corpo">
          {itens.map((p) => {
            const alts = [{ cod: p.cod, desc: p.desc, sug: true }, ...alternativas(catalogo, p.desc).filter((c) => c.cod !== p.cod)];
            return (
              <div key={p.k} className="mp-bloco">
                <div className="mp-tit">{p.desc || p.k} × {p.qtd}</div>
                <div className="mp-ops">
                  {alts.map((c) => (
                    <button key={c.cod} className={esc[p.k] === c.cod ? 'on' : ''} onClick={() => setEsc({ ...esc, [p.k]: c.cod })}>
                      <b>{c.cod}</b> {c.desc || desc(c.cod)}{c.sug && <span className="mp-sug">sugerida</span>}{est(c.cod) === 0 && <span className="mp-zero">estoque 0</span>}
                    </button>
                  ))}
                  {esc[p.k] && !alts.some((c) => c.cod === esc[p.k]) && <button className="on"><b>{esc[p.k]}</b> {desc(esc[p.k])}</button>}
                </div>
                {(() => { const cc = conectorComplementar(desc(esc[p.k]) || p.desc); return cc ? <div className="mp-te">Essa conexão tem rosca: entra junto o <b>{cc}</b> {desc(cc)} para o tubo encaixar.</div> : null; })()}
                {busca === p.k ? <BuscaPeca catalogo={catalogo} placeholder="Buscar outra peça (ex.: te rosca central femea 20)" onPick={(c) => { setEsc({ ...esc, [p.k]: c.cod }); setBusca(null); }} />
                  : <button className="link-btn" onClick={() => setBusca(p.k)}>🔎 Procurar outra peça no catálogo</button>}
              </div>
            );
          })}
        </div>
        <div className="mp-pe">
          <button onClick={onClose}>Manter sugestão</button>
          <button className="primary" onClick={() => onApply(Object.fromEntries(itens.map((p) => [p.k, esc[p.k] === p.cod ? '' : esc[p.k]])))}>✓ Confirmar</button>
        </div>
      </div>
    </div>
  );
}

// avisos da montagem (peças que faltam para ligar tubo e conexão, diâmetros trocados, pontas abertas)
function AvisosRede({ model, dados }) {
  const [aberto, setAberto] = useState(false);
  const avisos = useMemo(() => gerarLista(model, dados).avisos.filter((a) => !/^Estoque/.test(a)), [model, dados]);
  if (!avisos.length) return null;
  return (
    <div className={'avisos-rede' + (aberto ? ' aberto' : '')}>
      <button onClick={() => setAberto(!aberto)}>⚠ {avisos.length} aviso{avisos.length > 1 ? 's' : ''} da montagem {aberto ? '▲' : '▼'}</button>
      {aberto && <div className="avisos-lista">{avisos.map((a, i) => <div key={i}>{a}</div>)}</div>}
    </div>
  );
}

// conector que acompanha uma conexão com rosca (para o tubo encaixar)
export function conectorComplementar(desc) {
  const t = String(desc || '');
  if (!/MULTI/i.test(t) || !/(ROSCA CENTRAL|COTOVELO.*ROSCA|TE.*ROSCA)/i.test(t)) return null;
  const mm = (t.match(/(\d+)\s*MM/i) || [])[1], rosca = ((t.match(/X\s*(\d+(?:\s\d)?\/\d|\d)"/i) || [])[1] || '') + '"';
  return ((/F[ÊE]MEA/i.test(t) ? MC_MACHO : MC_FEMEA)[mm] || {})[rosca] || null;
}

function PainelMedidor({ id, n, model, dados, catalogo, set }) {
  const info = infoMedidores(model, dados)[id] || {};
  const desc = (c) => catalogo.find((x) => x.cod === c)?.desc || '';
  const regs = [...REG_PONTO.map(([, c]) => c), 'PI2650', 'PI2560'];
  const pct = info.auto ? Math.round((info.m3h / (MEDIDORES.find((m) => m[2] === info.medidor)?.[1] || info.auto[1])) * 100) : 0;
  return (
    <div className="ponto-opcoes">
      <div className="mp-te">Quadro de medição · vazão dos equipamentos depois daqui: <b>{(info.kgh || 0).toFixed(2).replace('.', ',')} kg/h</b> = <b>{(info.m3h || 0).toFixed(2).replace('.', ',')} m³/h</b> (÷ {String(KG_M3).replace('.', ',')}) · chega {info.pIn || '—'}</div>
      <label className="full">Medidor
        <select value={n.medCod || ''} onChange={(e) => set({ medCod: e.target.value })}>
          <option value="">Automático: {info.auto?.[0]} ({info.auto?.[2]})</option>
          {MEDIDORES.map(([g, max, c]) => <option key={c} value={c}>{g} · até {String(max).replace('.', ',')} m³/h · {c}</option>)}
        </select>
      </label>
      {pct > 80 && <div className="mp-te">⚠ O medidor ficaria com {pct}% da capacidade (a norma pede trabalhar entre 20% e 80%).</div>}
      {pct > 0 && pct < 20 && <div className="mp-te">⚠ Medidor superdimensionado: só {pct}% da capacidade (ideal entre 20% e 80%).</div>}
      <label className="full">Regulador antes do medidor
        <select value={n.medReg || ''} onChange={(e) => set({ medReg: e.target.value })}>
          <option value="">Automático{info.reg && !n.medReg ? `: ${info.reg}` : ''}</option>
          <option value="-">Sem regulador</option>
          {regs.map((c) => <option key={c} value={c}>{c} · {desc(c)}</option>)}
        </select>
      </label>
      <div className="mp-seg">
        <button className={n.medLig !== 'flex' ? 'on' : ''} onClick={() => set({ medLig: 'cobre' })}>Cobre 3/8 + porca SAE</button>
        <button className={n.medLig === 'flex' ? 'on' : ''} onClick={() => set({ medLig: 'flex' })}>Flexível 3/8</button>
      </div>
      {n.medLig !== 'flex' && <label className="full">Tubo de cobre 3/8 (m)<input inputMode="decimal" value={n.medCobre ?? 1} onChange={(e) => set({ medCobre: Number(e.target.value.replace(',', '.')) || 0 })} /></label>}
      <div className="muted small">Entram: válvula PI2091, {info.reg ? `regulador ${info.reg}, ` : ''}2 niples 1/2" NPT × 3/8" SAE, 2 adaptadores 3/4" BSP × 3/8" SAE, {n.medLig === 'flex' ? '2 flexíveis 3/8"' : 'cobre 3/8" com 4 porcas SAE'} e o medidor.</div>
    </div>
  );
}
