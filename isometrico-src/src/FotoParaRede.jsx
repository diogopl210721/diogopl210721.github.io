import React, { useEffect, useRef, useState } from 'react';
import { uid } from './geometry.js';
import { APARELHOS } from './Pecas3D.jsx';
import { supa } from './supa.js';
import { salvarLocal, lerLocal, apagarLocal } from './avalSalvar.js';

// Levantamento com fotos: o consultor risca o tubo nas fotos, marca pontos, passagens por parede e notas;
// a IA (ou o próprio app) monta o isométrico e faz perguntas para confirmar.
const DIRS = { dir: [1, 0, 0], esq: [-1, 0, 0], frente: [0, -1, 0], tras: [0, 1, 0], sobe: [0, 0, 1], desce: [0, 0, -1] };
const NOME_DIR = { dir: 'Direita →', esq: '← Esquerda', frente: '↙ Frente', tras: '↗ Fundo', sobe: '↑ Sobe', desce: '↓ Desce' };
const CORES = ['#e30613', '#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LARG = 1000;

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let im = 0, dm = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((b[1] - a[1]) * pts[i][0] - (b[0] - a[0]) * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L; if (d > dm) { dm = d; im = i; } }
  return dm > eps ? [...rdp(pts.slice(0, im + 1), eps).slice(0, -1), ...rdp(pts.slice(im), eps)] : [a, b];
}
function palpite(dx, dy) {
  const ang = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (ang > 60 && ang < 120) return 'sobe';
  if (ang < -60 && ang > -120) return 'desce';
  if (ang >= 25 && ang <= 60) return 'tras';
  if (ang <= -120 && ang >= -155) return 'frente';
  return Math.abs(ang) < 90 ? 'dir' : 'esq';
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// transforma os pontos do traço em trechos, mantendo direção/medida já informadas
function pecasDe(pts, antigas = []) {
  const s = rdp(pts, 24), out = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i];
    if (dist(a, b) < 14) continue;
    const velha = antigas.find((p) => dist(p.a, a) < 6 && dist(p.b, b) < 6);
    out.push(velha || { a, b, dir: palpite(b[0] - a[0], b[1] - a[1]), L: '' });
  }
  return out;
}

// numeração contínua: Foto.Trecho (1.1 1.2 1.3 | 2.4 2.5 | 3.6 …)
export function rotulos(fotos) {
  const m = {}, inv = {}; let n = 0;
  fotos.forEach((f, fi) => f.tracos.forEach((t, ti) => t.pecas.forEach((_, pi) => { n++; const r = `${fi + 1}.${n}`; m[`${fi}.${ti}.${pi}`] = r; inv[r] = [fi, ti, pi]; })));
  return { de: (fi, ti, pi) => m[`${fi}.${ti}.${pi}`] || '?', inv };
}
const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };

export default function FotoParaRede({ onClose, onAplicar, dados, levId, setLevId, temLev, fotoIni = 0 }) {
  const [fotos, setFotos] = useState([]); // { src, w, h, tracos:[{pts,pecas,ponto}], marcas:[{tipo:'passagem'|'nota', p, letra?, texto?}] }
  const [ativa, setAtiva] = useState(fotoIni);
  const [carregou, setCarregou] = useState(!levId);
  const idRef = useRef(levId);
  const [modo, setModo] = useState('tubo');
  const [etapa, setEtapa] = useState('desenhar'); // desenhar | perguntas
  const [perguntas, setPerguntas] = useState([]);
  const [ia, setIa] = useState(null);
  const cv = useRef(null), atual = useRef(null), imgs = useRef({});
  const F = fotos[ativa];
  const R = rotulos(fotos);

  // abre o levantamento salvo deste projeto (fotos + riscos)
  useEffect(() => {
    if (!levId) return;
    lerLocal('lev:' + levId).then((sv) => {
      const fs = sv?.fotos || [];
      let pend = fs.length; if (!pend) { setCarregou(true); return; }
      fs.forEach((f) => { const im = new Image(); im.onload = () => { imgs.current[f.key] = im; if (--pend === 0) { setFotos(fs); setAtiva(Math.min(fotoIni, fs.length - 1)); setCarregou(true); } }; im.onerror = () => { if (--pend === 0) setCarregou(true); }; im.src = f.src; });
    });
  }, []); // eslint-disable-line
  // salva sozinho a cada mudança (neste aparelho)
  useEffect(() => {
    if (!carregou || !fotos.length) return;
    const t = setTimeout(() => {
      if (!idRef.current) { idRef.current = uid(); setLevId?.(idRef.current); }
      salvarLocal('lev:' + idRef.current, { fotos, quando: Date.now() });
    }, 500);
    return () => clearTimeout(t);
  }, [fotos, carregou]); // eslint-disable-line

  const addFoto = (files) => {
    [...(files || [])].forEach((f) => {
      const r = new FileReader();
      r.onload = () => { const im0 = new Image(); im0.onload = () => {
        const h = Math.round((im0.height / im0.width) * LARG), c = document.createElement('canvas'); c.width = LARG; c.height = h; c.getContext('2d').drawImage(im0, 0, 0, LARG, h);
        const src = c.toDataURL('image/jpeg', 0.82), key = uid(), im = new Image();
        im.onload = () => { imgs.current[key] = im; setFotos((fs) => { const nf = [...fs, { key, src, w: LARG, h, tracos: [], marcas: [] }]; setAtiva(nf.length - 1); return nf; }); };
        im.src = src;
      }; im0.src = r.result; };
      r.readAsDataURL(f);
    });
  };
  const setF = (fn) => setFotos((fs) => fs.map((f, i) => (i === ativa ? fn(f) : f)));
  const letrasUsadas = fotos.flatMap((f) => f.marcas.filter((m) => m.tipo === 'passagem').map((m) => m.letra));

  const fotosRef = useRef(fotos); fotosRef.current = fotos;
  const fiDe = (f) => fotosRef.current.indexOf(f);
  const desenhar = (c, f, comAtual) => {
    if (!c || !f) return;
    const g = c.getContext('2d');
    g.drawImage(imgs.current[f.key], 0, 0, f.w, f.h);
    f.tracos.forEach((t, ti) => {
      const cor = CORES[ti % CORES.length];
      g.strokeStyle = cor; g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); t.pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
      t.pecas.forEach((pc, i) => {
        const mx = (pc.a[0] + pc.b[0]) / 2, my = (pc.a[1] + pc.b[1]) / 2;
        g.fillStyle = cor; g.beginPath(); g.arc(mx, my, 20, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 14px Arial'; g.textAlign = 'center'; g.fillText(rotulos(fotosRef.current).de(fiDe(f), ti, i), mx, my + 5);
      });
      if (t.ponto) { const p = t.pts[t.pts.length - 1]; g.fillStyle = '#facc15'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(p[0], p[1], 15, 0, 7); g.fill(); g.stroke(); g.font = '16px Arial'; g.fillText('🔥', p[0], p[1] + 6); }
    });
    for (const m of f.marcas) {
      if (m.tipo === 'passagem') { g.fillStyle = '#111'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(m.p[0], m.p[1], 18, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 17px Arial'; g.textAlign = 'center'; g.fillText(m.letra, m.p[0], m.p[1] + 6); }
      else { g.font = 'bold 15px Arial'; const w = g.measureText(m.texto).width + 16; g.fillStyle = '#fef08a'; g.strokeStyle = '#a16207'; g.lineWidth = 2; g.fillRect(m.p[0], m.p[1] - 24, w, 26); g.strokeRect(m.p[0], m.p[1] - 24, w, 26); g.fillStyle = '#111'; g.textAlign = 'left'; g.fillText(m.texto, m.p[0] + 8, m.p[1] - 6); }
    }
    if (comAtual && atual.current) { g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); atual.current.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
  };
  useEffect(() => { desenhar(cv.current, F, true); });

  const xy = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * F.w, ((e.clientY - r.top) / r.height) * F.h]; };
  const down = (e) => {
    if (!F) return;
    const p = xy(e);
    if (modo === 'ponto') {
      let best = -1, bd = 70;
      F.tracos.forEach((t, i) => { const d = dist(t.pts[t.pts.length - 1], p); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) setF((f) => ({ ...f, tracos: f.tracos.map((t, i) => (i === best ? { ...t, ponto: t.ponto ? null : { aparelho: 'fogao' } } : t)) }));
      return;
    }
    if (modo === 'apagar') {
      let bt = -1, bd = 34;
      F.tracos.forEach((t, i) => { for (let k = 1; k < t.pts.length; k++) { const d = distSeg(p, t.pts[k - 1], t.pts[k]); if (d < bd) { bd = d; bt = i; } } });
      let bm = -1; F.marcas.forEach((m, i) => { const d = dist(m.p, p); if (d < Math.min(bd, 40)) { bd = d; bm = i; } });
      if (bm >= 0) setF((f) => ({ ...f, marcas: f.marcas.filter((_, i) => i !== bm) }));
      else if (bt >= 0) setF((f) => ({ ...f, tracos: f.tracos.filter((_, i) => i !== bt) }));
      return;
    }
    if (modo === 'passagem') {
      const sugest = LETRAS.split('').find((l) => !F.marcas.some((m) => m.letra === l) && letrasUsadas.filter((x) => x === l).length === 1) || LETRAS.split('').find((l) => !letrasUsadas.includes(l));
      const letra = (prompt('Letra da passagem (use a MESMA letra na foto do outro lado da parede):', sugest) || '').trim().toUpperCase().slice(0, 2);
      if (letra) setF((f) => ({ ...f, marcas: [...f.marcas, { tipo: 'passagem', p, letra }] }));
      return;
    }
    if (modo === 'nota') {
      const texto = (prompt('Observação neste local (ex.: passa por cima da porta, sobe pelo forro, fogão de 6 bocas):') || '').trim();
      if (texto) setF((f) => ({ ...f, marcas: [...f.marcas, { tipo: 'nota', p, texto }] }));
      return;
    }
    e.target.setPointerCapture(e.pointerId);
    atual.current = [p];
  };
  const move = (e) => { if (!atual.current) return; atual.current.push(xy(e)); desenhar(cv.current, F, true); };
  const up = () => {
    const pts = atual.current; atual.current = null;
    if (!pts || pts.length < 2 || dist(pts[0], pts[pts.length - 1]) < 15) { desenhar(cv.current, F, false); return; }
    setF((f) => {
      const tracos = [...f.tracos];
      // continua o traço se começou no FIM de um traço existente (soltar o mouse não cria trecho novo)
      const ci = tracos.findIndex((t) => dist(t.pts[t.pts.length - 1], pts[0]) < 40);
      if (ci >= 0) { const t = tracos[ci]; const novo = [...t.pts, ...pts.slice(1)]; tracos[ci] = { ...t, pts: novo, pecas: pecasDe(novo, t.pecas) }; return { ...f, tracos }; }
      // ramal: começa colado em um vértice ou passagem
      let ini = pts[0];
      for (const t of tracos) for (const q of t.pts) if (dist(q, pts[0]) < 34) ini = q;
      for (const m of f.marcas) if (m.tipo === 'passagem' && dist(m.p, pts[0]) < 40) ini = m.p;
      const pp = [ini, ...pts.slice(1)];
      return { ...f, tracos: [...tracos, { pts: pp, pecas: pecasDe(pp), ponto: null }] };
    });
  };
  const setPeca = (fi, ti, pi, patch) => setFotos((fs) => fs.map((f, i) => (i !== fi ? f : { ...f, tracos: f.tracos.map((t, j) => (j !== ti ? t : { ...t, pecas: t.pecas.map((p, k) => (k === pi ? { ...p, ...patch } : p)) })) })));

  // perguntas locais (sem IA): medidas que faltam, equipamentos, passagens sem par
  const perguntasLocais = () => {
    const q = [];
    fotos.forEach((f, fi) => f.tracos.forEach((t, ti) => {
      t.pecas.forEach((p, pi) => { if (!(Number(String(p.L).replace(',', '.')) > 0)) q.push({ id: `L${fi}.${ti}.${pi}`, texto: `Trecho ${R.de(fi, ti, pi)} (foto ${fi + 1}, ${NOME_DIR[p.dir]}): qual o comprimento em metros?`, tipo: 'numero', alvo: { fi, ti, pi, campo: 'L' } }); });
      if (t.ponto) q.push({ id: `A${fi}.${ti}`, texto: `Foto ${fi + 1}, traço ${ti + 1}: qual equipamento fica no fim?`, tipo: 'aparelho', alvo: { fi, ti, campo: 'aparelho' }, valor: t.ponto.aparelho });
    }));
    const cont = {};
    fotos.forEach((f) => f.marcas.forEach((m) => { if (m.tipo === 'passagem') cont[m.letra] = (cont[m.letra] || 0) + 1; }));
    Object.entries(cont).filter(([, n]) => n === 1).forEach(([l]) => q.push({ id: 'P' + l, texto: `A passagem ${l} aparece em uma só foto. Marque a mesma letra na foto do outro lado da parede (ou ignore se a rede termina ali).`, tipo: 'info' }));
    return q;
  };

  const montarComIA = async () => {
    setIa({ carregando: true });
    try {
      const imagens = [];
      for (const f of fotos) { const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; desenhar(c, f, false); imagens.push(c.toDataURL('image/jpeg', 0.75).split(',')[1]); }
      const levantamento = fotos.map((f, fi) => ({
        foto: fi + 1,
        tracos: f.tracos.map((t, ti) => ({ traco: ti + 1, trechos: t.pecas.map((p, pi) => ({ id: R.de(fi, ti, pi), direcao_palpite: p.dir, comprimento_m: Number(String(p.L).replace(',', '.')) || null })), ponto_no_fim: t.ponto?.aparelho || null })),
        passagens: f.marcas.filter((m) => m.tipo === 'passagem').map((m) => m.letra),
        notas: f.marcas.filter((m) => m.tipo === 'nota').map((m) => m.texto),
      }));
      const { data, error } = await supa.functions.invoke('iso-ia', { body: { acao: 'montar', imagens, levantamento } });
      if (error) throw new Error(error.message);
      if (data?.erro) throw new Error(data.erro);
      // aplica as correções da IA
      for (const r of data.trechos || []) {
        const alvo = R.inv[String(r.id).trim()]; if (!alvo) continue;
        const [fi, ti, pi] = alvo;
        const p = fotos[fi]?.tracos[ti]?.pecas[pi]; if (!p) continue;
        setPeca(fi, ti, pi, { ...(DIRS[r.direcao] ? { dir: r.direcao } : {}), ...(r.comprimento_m && !(Number(String(p.L).replace(',', '.')) > 0) ? { L: String(r.comprimento_m).replace('.', ','), estimado: true } : {}) });
      }
      for (const r of data.pontos || []) {
        const m = String(r.traco).match(/(\d+)-(\d+)/); if (!m || !APARELHOS[r.aparelho]) continue;
        setFotos((fs) => fs.map((f, i) => (i !== m[1] - 1 ? f : { ...f, tracos: f.tracos.map((t, j) => (j !== m[2] - 1 ? t : { ...t, ponto: { aparelho: r.aparelho } })) })));
      }
      const qIA = (data.perguntas || []).map((q, i) => ({ id: 'ia' + i, texto: q.pergunta, tipo: q.opcoes?.length ? 'opcao' : 'texto', opcoes: q.opcoes, ref: q.trecho }));
      setIa({ obs: data.resumo });
      setPerguntas([...qIA, ...perguntasLocais()]);
      setEtapa('perguntas');
    } catch (e) {
      setIa({ erro: /not found|404|Failed to send|chave/i.test(e.message) ? 'A IA ainda não está ativada no servidor. Vou fazer as perguntas básicas para você conferir.' : e.message });
      setPerguntas(perguntasLocais()); setEtapa('perguntas');
    }
  };

  // responde perguntas de opção da IA que citam um trecho com direção
  const responder = (q, v) => {
    setPerguntas((qs) => qs.map((x) => (x.id === q.id ? { ...x, resposta: v } : x)));
    if (q.alvo?.campo === 'L') setPeca(q.alvo.fi, q.alvo.ti, q.alvo.pi, { L: v, estimado: false });
    if (q.alvo?.campo === 'aparelho') setFotos((fs) => fs.map((f, i) => (i !== q.alvo.fi ? f : { ...f, tracos: f.tracos.map((t, j) => (j !== q.alvo.ti ? t : { ...t, ponto: { aparelho: v } })) })));
    const al = R.inv[String(q.ref || '').trim()], m = al ? [0, al[0] + 1, al[1] + 1, al[2] + 1] : null;
    const dirTxt = Object.entries(NOME_DIR).find(([k, n]) => String(v).toLowerCase().includes(k) || String(v).toLowerCase().includes(n.replace(/[^a-zçã ]/gi, '').trim().toLowerCase()));
    if (m && dirTxt) setPeca(m[1] - 1, m[2] - 1, m[3] - 1, { dir: dirTxt[0] });
  };

  const criar = () => {
    const nodes = {}, segs = {}, vert = []; // { f, foto:[x,y], id, p }
    const chave = {}; // letra da passagem -> nó
    const perto = (fi, q) => vert.find((v) => v.f === fi && dist(v.foto, q) < 3);
    const passagemEm = (fi, q) => fotos[fi].marcas.find((m) => m.tipo === 'passagem' && dist(m.p, q) < 40);
    let ultimo = null;
    const notas = [];
    fotos.forEach((f, fi) => {
      f.tracos.forEach((t, ti) => {
        if (!t.pecas.length) return;
        const ini = t.pecas[0].a;
        let cur = perto(fi, ini);
        const pas = passagemEm(fi, ini);
        if (!cur && pas && chave[pas.letra]) cur = { ...chave[pas.letra], f: fi, foto: ini };
        if (!cur) {
          const id = uid(); const p = ultimo ? [...ultimo.p] : [0, 0, 0];
          if (ultimo && !pas) { cur = { ...ultimo, f: fi, foto: ini }; } else { nodes[id] = { p, tipo: 'livre', nota: '' }; cur = { f: fi, foto: ini, id, p }; }
        }
        vert.push(cur);
        if (pas && !chave[pas.letra]) chave[pas.letra] = cur;
        t.pecas.forEach((pc, i) => {
          const L = Number(String(pc.L).replace(',', '.')) || 1, d = DIRS[pc.dir];
          const p = cur.p.map((v, k) => Math.round((v + d[k] * L) * 100) / 100);
          const fim = i === t.pecas.length - 1;
          const pasF = passagemEm(fi, pc.b);
          let id;
          if (pasF && chave[pasF.letra]) id = chave[pasF.letra].id;
          else { id = uid(); nodes[id] = { p, tipo: fim && t.ponto ? 'ponto' : 'livre', nota: '', ...(fim && t.ponto ? { aparelho: t.ponto.aparelho, flex: true } : {}) }; }
          const sid = uid(); segs[sid] = { id: sid, a: cur.id, b: id, d: dados.diametro, f: dados.familia, lev: 1, foto: R.de(fi, ti, i) };
          cur = { f: fi, foto: pc.b, id, p };
          vert.push(cur);
          if (pasF && !chave[pasF.letra]) chave[pasF.letra] = cur;
        });
        ultimo = cur;
      });
      // notas viram observação (com seta) no nó mais próximo daquela foto
      for (const m of f.marcas.filter((x) => x.tipo === 'nota')) {
        const v = vert.filter((x) => x.f === fi).sort((a, b) => dist(a.foto, m.p) - dist(b.foto, m.p))[0];
        if (v && nodes[v.id]) nodes[v.id].nota = [nodes[v.id].nota, m.texto].filter(Boolean).join(' · ');
        else notas.push(m.texto);
      }
    });
    for (const n of Object.values(nodes)) n.lev = 1;
    if (temLev && !confirm('Refazer o isométrico das fotos? A parte que veio das fotos será trocada pela nova.')) return;
    onAplicar({ nodes, segs });
    setEtapa('fim');
  };

  // salvar as fotos (com os riscos) na galeria: no celular abre "Salvar imagem"
  const paraGaleria = async () => {
    const arqs = [];
    for (let i = 0; i < fotos.length; i++) { const c = document.createElement('canvas'); c.width = fotos[i].w; c.height = fotos[i].h; desenhar(c, fotos[i], false); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9)); arqs.push(new File([b], `levantamento-foto-${i + 1}.jpg`, { type: 'image/jpeg' })); }
    try { if (navigator.canShare?.({ files: arqs })) { await navigator.share({ files: arqs, title: 'Levantamento com fotos' }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    arqs.forEach((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
  };
  const apagarFotos = async () => {
    if (!confirm('Apagar as fotos e os riscos deste projeto? O isométrico continua.')) return;
    if (idRef.current) await apagarLocal('lev:' + idRef.current);
    setLevId?.(null); onClose();
  };

  const totalPecas = fotos.reduce((a, f) => a + f.tracos.reduce((b, t) => b + t.pecas.length, 0), 0);
  const faltam = fotos.flatMap((f) => f.tracos.flatMap((t) => t.pecas)).filter((p) => !(Number(String(p.L).replace(',', '.')) > 0)).length;

  return (
    <div className="mp-fundo" onClick={onClose}>
      <div className="mp foto-mp" onClick={(e) => e.stopPropagation()}>
        <div className="mp-cab"><b>📷 Levantamento com fotos</b><span className="muted small">{etapa === 'desenhar' ? 'Adicione as fotos do caminho do gás, risque o tubo, marque pontos, passagens por parede e observações. Os trechos são numerados Foto.Trecho (1.1, 1.2 … 2.3 …).' : etapa === 'fim' ? '' : 'Confira as perguntas e toque em Criar isométrico.'}</span></div>
        <div className="mp-corpo">
          {etapa === 'fim' && (
            <div className="foto-fim">
              <b>✓ Isométrico criado a partir das fotos.</b>
              <span>Os números do desenho são os mesmos das fotos ({fotos.length ? `1.1 até ${Object.keys(R.inv).pop()}` : ''}). Toque num trecho no desenho para ver de qual foto ele veio.</span>
              <b>E as fotos?</b>
              <button className="primary" onClick={onClose}>📁 Guardar no projeto (para conferir e mudar depois)</button>
              <button onClick={paraGaleria}>📲 Salvar na galeria do celular</button>
              <button className="danger" onClick={apagarFotos}>🗑 Apagar as fotos</button>
            </div>
          )}
          {etapa === 'desenhar' && levId && !carregou && <p className="muted">Abrindo as fotos salvas…</p>}
          {etapa === 'desenhar' && (
            <>
              {temLev && fotos.length > 0 && <div className="foto-aviso">📁 Fotos salvas deste projeto. Para mudar: 🧽 Apagar o risco, risque de novo e toque em <b>Montar isométrico</b> para refazer.</div>}
              <div className="foto-abas">
                {fotos.map((f, i) => <button key={i} className={i === ativa ? 'on' : ''} onClick={() => setAtiva(i)}>Foto {i + 1}<small>{f.tracos.length} traço{f.tracos.length !== 1 ? 's' : ''}</small></button>)}
                <label className="foto-add">＋ Foto<input type="file" accept="image/*" multiple onChange={(e) => { addFoto(e.target.files); e.target.value = ''; }} /></label>
              </div>
              {!F ? (
                <label className="foto-escolher">📷 Tirar foto ou escolher da galeria (pode escolher várias)<input type="file" accept="image/*" multiple onChange={(e) => addFoto(e.target.files)} /></label>
              ) : (
                <>
                  <div className="foto-ferr">
                    {[['tubo', '✏️ Tubo'], ['ponto', '🔥 Ponto'], ['passagem', '🕳 Passa pela parede'], ['nota', '📝 Observação'], ['apagar', '🧽 Apagar']].map(([k, t]) => <button key={k} className={modo === k ? 'on' : ''} onClick={() => setModo(k)}>{t}</button>)}
                    <button onClick={() => setF((f) => ({ ...f, tracos: f.tracos.slice(0, -1) }))} disabled={!F.tracos.length}>↶ Traço</button>
                    <button onClick={() => setF((f) => ({ ...f, marcas: f.marcas.slice(0, -1) }))} disabled={!F.marcas.length}>↶ Marca</button>
                  </div>
                  <div className="foto-palco"><canvas ref={cv} width={F.w} height={F.h} className="foto-cv" onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ touchAction: 'none' }} /></div>
                  <p className="muted small">{{ tubo: 'Risque seguindo o tubo. Pode soltar e continuar: começando no fim do risco, ele continua o mesmo traço. Para ramal, comece em cima de um ponto já riscado.', ponto: 'Toque no fim de um traço para marcar o equipamento.', passagem: 'Toque onde o tubo atravessa a parede/laje. Use a MESMA letra na foto do outro ambiente para ligar as fotos.', nota: 'Toque e escreva o que a IA precisa saber (ex.: "sobe pelo forro", "fogão de 6 bocas").', apagar: 'Toque em cima do risco (ou da marca) que quer apagar. Depois risque de novo e toque em Montar.' }[modo]}</p>
                  {F.tracos.map((t, ti) => (
                    <div key={ti} className="foto-traco" style={{ borderLeftColor: CORES[ti % CORES.length] }}>
                      {t.pecas.map((p, pi) => (
                        <div key={pi} className="foto-peca">
                          <b style={{ color: CORES[ti % CORES.length] }}>{R.de(ativa, ti, pi)}</b>
                          <select value={p.dir} onChange={(e) => setPeca(ativa, ti, pi, { dir: e.target.value })}>{Object.entries(NOME_DIR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                          <input inputMode="decimal" placeholder="metros" value={p.L} onChange={(e) => setPeca(ativa, ti, pi, { L: e.target.value, estimado: false })} className={p.estimado ? 'estimado' : ''} />
                          <span className="muted small">m{p.estimado ? ' (estimado)' : ''}</span>
                        </div>
                      ))}
                      <button className="link-btn foto-tirar" onClick={() => setF((f) => ({ ...f, tracos: f.tracos.filter((_, i) => i !== ti) }))}>✕ Apagar este risco</button>
                      {t.ponto && <div className="foto-peca">🔥 <select value={t.ponto.aparelho} onChange={(e) => setF((f) => ({ ...f, tracos: f.tracos.map((x, i) => (i === ti ? { ...x, ponto: { aparelho: e.target.value } } : x)) }))}>{Object.entries(APARELHOS).map(([k, a]) => <option key={k} value={k}>{a.nome}</option>)}</select></div>}
                    </div>
                  ))}
                </>
              )}
              {ia?.erro && <div className="mp-te">{ia.erro}</div>}
            </>
          )}
          {etapa === 'perguntas' && (
            <div className="perguntas">
              {ia?.obs && <div className="mp-te">🤖 {ia.obs}</div>}
              {!perguntas.length && <p>Nada a confirmar. Toque em <b>Criar isométrico</b>.</p>}
              {perguntas.map((q) => (
                <div key={q.id} className={'pergunta' + (q.resposta != null ? ' ok' : '')}>
                  <b>{q.texto}</b>
                  {q.tipo === 'numero' && <input inputMode="decimal" placeholder="metros" defaultValue={q.resposta || ''} onBlur={(e) => e.target.value && responder(q, e.target.value)} />}
                  {q.tipo === 'aparelho' && <select defaultValue={q.valor} onChange={(e) => responder(q, e.target.value)}>{Object.entries(APARELHOS).map(([k, a]) => <option key={k} value={k}>{a.nome}</option>)}</select>}
                  {q.tipo === 'opcao' && <div className="mp-seg">{q.opcoes.map((o) => <button key={o} className={q.resposta === o ? 'on' : ''} onClick={() => responder(q, o)}>{o}</button>)}</div>}
                  {q.tipo === 'texto' && <input placeholder="Sua resposta" onBlur={(e) => e.target.value && responder(q, e.target.value)} />}
                </div>
              ))}
              <button className="link-btn" onClick={() => setEtapa('desenhar')}>← Voltar às fotos</button>
            </div>
          )}
        </div>
        {etapa !== 'fim' && <div className="mp-pe">
          <button onClick={onClose}>{fotos.length ? 'Fechar (fica salvo)' : 'Cancelar'}</button>
          {etapa === 'desenhar'
            ? <button className="primary" disabled={!totalPecas || ia?.carregando} onClick={montarComIA}>{ia?.carregando ? '🤖 Montando…' : '🤖 Montar isométrico'}</button>
            : <button className="primary" onClick={criar}>{faltam ? `Criar isométrico (${faltam} sem medida = 1 m)` : '✓ Criar isométrico'}</button>}
        </div>}
      </div>
    </div>
  );
}
