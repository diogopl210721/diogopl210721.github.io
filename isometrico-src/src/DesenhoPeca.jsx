import React, { useState } from 'react';

// Desenho de qualquer peça do catálogo, gerado pela descrição:
// forma (cotovelo, tê, luva, conector, niple, válvula, P13, tampão, flexível, regulador…)
// e o tipo de cada ponta (tubo p/ prensar, rosca macho, rosca fêmea, bolsa p/ solda, eletrofusão).
const sa = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function analisarPeca(desc) {
  const t = sa(desc);
  const mat = /multi|pex/.test(t) ? 'multi' : /cobre|bronze/.test(t) ? 'cobre' : /pead|eletro|pe100|\bpe\b|\bef\b/.test(t) ? 'pead' : /p ?-?13|valv|\bval\b|registro|regulador|latao|medidor/.test(t) ? 'latao' : 'aco';
  const mm = (t.match(/(\d+)\s*mm/) || [])[1];
  const pol = (t.match(/(\d+\s*\d?\/?\d*)\s*("|''|pol)/) || [])[1];
  let forma = 'reta';
  if (/^(tampao|plug|bujao|cap\b|tampa)/.test(t) || (/tampao|plug|bujao|\bcap\b/.test(t) && !/valv/.test(t))) forma = 'tampao';
  else if (/p ?-?13/.test(t) && /valv/.test(t)) forma = 'p13';
  else if (/regulador/.test(t)) forma = 'regulador';
  else if (/flexiv|mangueira|pig ?tail/.test(t)) forma = 'flexivel';
  else if (/valv|registro|\bval\b/.test(t)) forma = 'valvula';
  else if (/cotovelo|curva|joelho/.test(t)) forma = 'cotovelo';
  else if (/(^|\s)te(\s|$)/.test(t)) forma = 'te';
  else if (/bucha|reduc|redu/.test(t)) forma = 'reducao';
  else if (/niple|nipel/.test(t)) forma = 'niple';
  const macho = /rosca macho|macho|\brm\b/.test(t), femea = /rosca f(e|ê)mea|f(e|ê)mea|\brf\b/.test(t);
  const base = mat === 'multi' ? 'press' : mat === 'cobre' ? 'solda' : mat === 'pead' ? 'eletro' : 'femea';
  const rosca = macho ? 'macho' : femea ? 'femea' : null;
  let A = base, B = base, C = null;
  if (forma === 'niple') { A = B = 'macho'; }
  else if (forma === 'tampao') { A = /\bcap\b|tampao/.test(t) && mat === 'aco' && !/plug|bujao/.test(t) ? 'femea' : mat === 'aco' || /plug|bujao/.test(t) ? 'macho' : base; }
  else if (forma === 'p13') { A = 'macho'; B = 'p13'; }
  else if (forma === 'flexivel') { A = B = 'porca'; }
  else if (forma === 'regulador' || forma === 'valvula') { A = B = macho ? 'macho' : 'femea'; }
  else if (forma === 'reducao') { A = 'macho'; B = 'femea'; }
  else if (forma === 'te') { if (/central/.test(t) && rosca) C = rosca; else if (rosca && mat !== 'aco') C = rosca; else C = base; }
  else if (rosca && mat !== 'aco') B = rosca; // conector/cotovelo/luva de tubo com uma ponta de rosca
  else if (mat === 'aco' && macho && forma !== 'reta') B = 'macho';
  if (forma === 'reta' && /conector|adaptador|terminal/.test(t) && !rosca && mat !== 'aco') B = 'macho';
  if (mat === 'cobre' && /bolsa/.test(t)) A = 'solda';
  return { forma, mat, A, B, C, mm, pol: pol ? pol.trim() + '"' : null };
}

const COR = { aco: ['#b7bec5', '#6b7280'], latao: ['#e0b64a', '#8a6414'], multi: ['#e0b64a', '#8a6414'], cobre: ['#d0844a', '#7c3f12'], pead: ['#2b2b2b', '#000'] };
const NOME_PONTA = (tp, info) => ({ press: `tubo ${info.mm || ''} mm (prensar)`, macho: `rosca macho ${info.pol || ''}`, femea: `rosca fêmea ${info.pol || ''}`, solda: `bolsa p/ solda ${info.mm || ''} mm`, eletro: `eletrofusão ${info.mm || ''} mm`, porca: 'porca giratória', p13: 'saída P13 (regulador)' }[tp] || tp);

// uma ponta desenhada no ponto (x,y) apontando para (dx,dy); w = meia-largura do corpo
function Ponta({ x, y, dx, dy, tp, w, cor }) {
  const nx = -dy, ny = dx, L = 11;
  const q = (a, b) => [x + dx * a + nx * b, y + dy * a + ny * b];
  const poly = (pts, fill, st = cor[1]) => <polygon points={pts.map((p) => p.join(',')).join(' ')} fill={fill} stroke={st} strokeWidth="1" strokeLinejoin="round" />;
  if (tp === 'macho') {
    const r = w * 0.72;
    return <g>{poly([q(0, -r), q(L, -r), q(L, r), q(0, r)], cor[0])}{[2.5, 5, 7.5, 10].map((a) => <line key={a} x1={q(a, -r)[0]} y1={q(a, -r)[1]} x2={q(a + 1.6, r)[0]} y2={q(a + 1.6, r)[1]} stroke={cor[1]} strokeWidth="0.9" />)}</g>;
  }
  if (tp === 'femea') {
    const r = w * 1.22;
    return <g>{poly([q(0, -r), q(L * 0.85, -r), q(L * 0.85, r), q(0, r)], cor[0])}{poly([q(L * 0.85 - 0.2, -w * 0.62), q(L * 0.85, -w * 0.62), q(L * 0.85, w * 0.62), q(L * 0.85 - 0.2, w * 0.62)], '#333', '#333')}{[2, 4.5, 7].map((a) => <line key={a} x1={q(a, -r * 0.55)[0]} y1={q(a, -r * 0.55)[1]} x2={q(a + 1.2, r * 0.55)[0]} y2={q(a + 1.2, r * 0.55)[1]} stroke={cor[1]} strokeWidth="0.7" strokeDasharray="1.4 1" />)}</g>;
  }
  if (tp === 'press') {
    const r = w * 1.15;
    return <g>{poly([q(0, -w), q(3, -w), q(3, w), q(0, w)], cor[0])}{poly([q(3, -r), q(L, -r), q(L, r), q(3, r)], '#dfe3e7', '#6b7280')}<line x1={q(5.5, -r)[0]} y1={q(5.5, -r)[1]} x2={q(5.5, r)[0]} y2={q(5.5, r)[1]} stroke="#9aa1a8" strokeWidth="0.8" /><line x1={q(8.5, -r)[0]} y1={q(8.5, -r)[1]} x2={q(8.5, r)[0]} y2={q(8.5, r)[1]} stroke="#9aa1a8" strokeWidth="0.8" /></g>;
  }
  if (tp === 'solda' || tp === 'eletro') {
    const r = w * 1.12;
    return <g>{poly([q(0, -r), q(L, -r), q(L, r), q(0, r)], cor[0])}{tp === 'eletro' && <circle cx={q(L * 0.5, -r - 2)[0]} cy={q(L * 0.5, -r - 2)[1]} r="1.8" fill="#e30613" />}</g>;
  }
  if (tp === 'porca') {
    const r = w * 1.25;
    return <g>{poly([q(0, -r), q(L * 0.8, -r), q(L * 0.8, r), q(0, r)], '#c9ced3', '#555')}<line x1={q(L * 0.4, -r)[0]} y1={q(L * 0.4, -r)[1]} x2={q(L * 0.4, r)[0]} y2={q(L * 0.4, r)[1]} stroke="#555" strokeWidth="0.8" /></g>;
  }
  if (tp === 'p13') {
    const r = w * 1.3;
    return <g>{poly([q(0, -r), q(L * 0.7, -r * 1.1), q(L * 0.7, r * 1.1), q(0, r)], cor[0])}<circle cx={q(L * 0.7, 0)[0]} cy={q(L * 0.7, 0)[1]} r={w * 0.55} fill="#333" /></g>;
  }
  return null;
}

export function SvgPeca({ desc, tam = 44, rotulos = false }) {
  const info = analisarPeca(desc), cor = COR[info.mat], w = 6;
  const vb = rotulos ? '-70 -46 200 112' : '-8 -30 76 72';
  const corpo = (pts) => <polygon points={pts.map((p) => p.join(',')).join(' ')} fill={cor[0]} stroke={cor[1]} strokeWidth="1.1" strokeLinejoin="round" />;
  const els = [], txt = [];
  const rot = (x, y, tp, anc = 'middle') => rotulos && tp && txt.push(<text key={x + ',' + y + tp} x={x} y={y} textAnchor={anc} fontSize="7.5" fontFamily="Arial" fontWeight="700" fill="#0f2747">{NOME_PONTA(tp, info)}</text>);
  const { forma, A, B, C } = info;
  if (forma === 'cotovelo') {
    els.push(corpo([[14, -w], [40, -w], [40, 22], [28, 22], [28, w], [14, w]]));
    els.push(<Ponta key="a" x={14} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={34} y={22} dx={0} dy={1} tp={B} w={w} cor={cor} />);
    rot(-2, -12, A, 'middle'); rot(34, 46, B);
  } else if (forma === 'te') {
    els.push(corpo([[12, -w], [48, -w], [48, w], [36, w], [36, w], [24, w], [12, w]]), corpo([[24, -w], [24, -20], [36, -20], [36, -w]]));
    els.push(<Ponta key="a" x={12} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={48} y={0} dx={1} dy={0} tp={B} w={w} cor={cor} />, <Ponta key="c" x={30} y={-20} dx={0} dy={-1} tp={C} w={w} cor={cor} />);
    rot(6, 20, A, 'end'); rot(54, 20, B, 'start'); rot(30, -38, C);
  } else if (forma === 'tampao') {
    els.push(corpo([[22, -w * 1.4], [40, -w * 1.4], [40, w * 1.4], [22, w * 1.4]]), corpo([[40, -w], [46, -w * 0.6], [46, w * 0.6], [40, w]]));
    els.push(<Ponta key="a" x={22} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />);
    rot(10, 22, A, 'end');
  } else if (forma === 'valvula' || forma === 'p13') {
    els.push(corpo([[14, -w * 1.3], [46, -w * 1.3], [46, w * 1.3], [14, w * 1.3]]), corpo([[26, -w * 1.3], [26, -16], [34, -16], [34, -w * 1.3]]));
    els.push(<rect key="al" x={20} y={-22} width={30} height={6} rx={3} fill={forma === 'p13' ? '#222' : '#e30613'} stroke="#111" strokeWidth="0.8" />);
    els.push(<Ponta key="a" x={14} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={46} y={0} dx={1} dy={0} tp={B} w={w} cor={cor} />);
    rot(8, 22, A, 'end'); rot(52, 22, B, 'start');
  } else if (forma === 'regulador') {
    els.push(<ellipse key="d" cx={30} cy={-8} rx={20} ry={11} fill="#d9733a" stroke="#7a3a12" strokeWidth="1.1" />, corpo([[16, -w], [44, -w], [44, w], [16, w]]));
    els.push(<Ponta key="a" x={16} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={44} y={0} dx={1} dy={0} tp={B} w={w} cor={cor} />);
    rot(10, 22, A, 'end'); rot(50, 22, B, 'start');
  } else if (forma === 'flexivel') {
    els.push(<path key="f" d="M 12 0 C 22 -18, 38 18, 48 0" fill="none" stroke="#7b8590" strokeWidth={w * 1.4} strokeLinecap="round" />, <path key="f2" d="M 12 0 C 22 -18, 38 18, 48 0" fill="none" stroke="#b9c0c7" strokeWidth={w * 0.6} strokeDasharray="2 2" />);
    els.push(<Ponta key="a" x={12} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={48} y={0} dx={1} dy={0} tp={B} w={w} cor={cor} />);
    rot(8, 22, A, 'end'); rot(52, 22, B, 'start');
  } else {
    const wB = forma === 'reducao' ? w * 0.75 : w;
    els.push(corpo([[14, -w * (forma === 'niple' ? 1 : 1.15)], [46, -wB * (forma === 'niple' ? 1 : 1.15)], [46, wB * (forma === 'niple' ? 1 : 1.15)], [14, w * (forma === 'niple' ? 1 : 1.15)]]));
    if (forma === 'niple' || /hex/.test('')) els.push(<rect key="hx" x={25} y={-w * 1.5} width={10} height={w * 3} fill={cor[0]} stroke={cor[1]} strokeWidth="1" />);
    els.push(<Ponta key="a" x={14} y={0} dx={-1} dy={0} tp={A} w={w} cor={cor} />, <Ponta key="b" x={46} y={0} dx={1} dy={0} tp={B} w={wB} cor={cor} />);
    rot(8, 22, A, 'end'); rot(52, 22, B, 'start');
  }
  return <svg viewBox={vb} width={rotulos ? '100%' : tam} height={rotulos ? undefined : tam} style={{ display: 'block', flex: 'none' }} aria-hidden={!rotulos}>{els}{txt}</svg>;
}

// miniatura clicável: abre o detalhe com o nome de cada ponta
export function DesenhoPeca({ desc, cod, tam = 40 }) {
  const [ab, setAb] = useState(false);
  return (
    <>
      <span className="dp-mini" role="button" title="Ver detalhe da peça" onClick={(e) => { e.stopPropagation(); setAb(true); }}><SvgPeca desc={desc} tam={tam} /></span>
      {ab && (
        <div className="dp-fundo" onClick={(e) => { e.stopPropagation(); setAb(false); }}>
          <div className="dp-card" onClick={(e) => e.stopPropagation()}>
            <b>{desc}</b><small>{cod}</small>
            <SvgPeca desc={desc} rotulos />
            <span className="muted small">Desenho ilustrativo gerado pela descrição do catálogo.</span>
            <button onClick={() => setAb(false)}>Fechar</button>
          </div>
        </div>
      )}
    </>
  );
}
