import React, { useLayoutEffect, useRef, useState } from 'react';
import { Tubo, Valvula, Plugue, Cotovelo, Te, Flexivel, Anel, pj, APARELHOS, EQUIPAMENTOS } from './Pecas3D.jsx';
import { FAMILIAS, NOME_CURTO, diamLabel } from './rules.js';

// Itens que podem ser colocados num ponto da rede
export const ITENS = [
  { id: 'ponto', grupo: 'Consumo', nome: 'Ponto (válvula + plugue)', patch: { tipo: 'ponto', aparelho: '', flex: false }, fim: true },
  { id: 'ponto_p13', grupo: 'Consumo', nome: 'Válvula P13 (com ou sem cotovelo)', patch: { tipo: 'ponto', aparelho: '', flex: false, valvTipo: 'p13', valvCod: '' }, fim: true },
  { id: 'ponto_flex', grupo: 'Consumo', nome: 'Válvula + flexível (sem equipamento)', patch: { tipo: 'ponto', aparelho: '', flex: true }, fim: true, flexItem: true },
  ...Object.entries(APARELHOS).map(([k, a]) => ({ id: 'ap_' + k, grupo: 'Consumo', nome: a.nome, patch: { tipo: 'ponto', aparelho: k, flex: true }, fim: true, ap: k })),
  { id: 'v_alav', grupo: 'Válvulas', nome: 'Válvula esférica (alavanca)', patch: { tipo: 'valvula', valvula: 'alavanca' } },
  { id: 'v_borb', grupo: 'Válvulas', nome: 'Válvula esférica (borboleta)', patch: { tipo: 'valvula', valvula: 'borboleta' } },
  ...Object.entries(EQUIPAMENTOS).map(([k, e]) => ({ id: 'eq_' + k, grupo: 'Equipamentos', nome: e.nome, patch: { tipo: 'equipamento', equip: k }, eq: k, fim: ['cilindro', 'tanque', 'abrigo', 'tomada'].includes(k) })),
  { id: 'tampao', grupo: 'Acabamento', nome: 'Tampão / plugue', patch: { tipo: 'tampao' }, fim: true },
  { id: 'interliga', grupo: 'Rede', nome: 'Interligação na rede existente', patch: { tipo: 'interliga' } },
  { id: 'nada', grupo: 'Rede', nome: 'Nenhuma peça (só a conexão)', patch: { tipo: 'livre', aparelho: '' } },
];

export function itemDoNo(n) {
  if (!n) return null;
  if (n.tipo === 'ponto') return ITENS.find((i) => i.id === (n.aparelho ? 'ap_' + n.aparelho : n.flex ? 'ponto_flex' : n.valvTipo === 'p13' ? 'ponto_p13' : 'ponto'));
  if (n.tipo === 'valvula') return ITENS.find((i) => i.id === (n.valvula === 'borboleta' ? 'v_borb' : 'v_alav'));
  if (n.tipo === 'equipamento') return ITENS.find((i) => i.id === 'eq_' + (n.equip || 'regulador'));
  return ITENS.find((i) => i.id === n.tipo) || ITENS.find((i) => i.id === 'nada');
}

export function Miniatura({ item }) {
  const r = 3.2, X = pj([1, 0, 0]);
  const a = [-X[0] * 22, -X[1] * 22], b = [X[0] * 22, X[1] * 22];
  let el = null;
  if (item.ap) { const A = APARELHOS[item.ap]; el = <A.C p={[0, 0]} s={5.4} />; }
  else if (item.flexItem) el = <g><Valvula p={[0, 0]} d={[1, 0, 0]} r={6} /><Flexivel a={[14, 8]} b={[40, 40]} r={4.5} /></g>;
  else if (item.eq) { const E = EQUIPAMENTOS[item.eq]; el = <g transform={item.eq === 'cilindro' || item.eq === 'tanque' ? 'translate(-16 -20)' : 'translate(0 2)'}>{!['cilindro', 'tanque'].includes(item.eq) && <Tubo a={a} b={b} r={r} mat="amarelo" />}<E.C p={[0, 0]} s={item.eq === 'tanque' ? 4.2 : 5} d={[1, 0, 0]} /></g>; }
  else if (item.id === 'ponto_p13') el = <g><Tubo a={[0, -24]} b={[0, -10]} r={r} mat="amarelo" /><Valvula p={[0, 0]} d={[0, 0, -1]} r={r} tipo="p13" /></g>;
  else if (item.id === 'ponto') el = <g><Tubo a={[0, -24]} b={[0, -8]} r={r} mat="amarelo" /><Valvula p={[0, 0]} d={[0, 0, -1]} r={r} /><Plugue p={[0, 11]} d={[0, 0, -1]} r={r} /><circle cx="0" cy="22" r="3.4" fill="#e30613" /></g>;
  else if (item.id === 'v_alav' || item.id === 'v_borb') el = <g><Tubo a={a} b={b} r={r} mat="amarelo" /><Valvula p={[0, 0]} d={[1, 0, 0]} r={r} tipo={item.id === 'v_borb' ? 'borboleta' : 'alavanca'} /></g>;
  else if (item.id === 'tampao') el = <g><Tubo a={a} b={[0, 0]} r={r} mat="amarelo" /><Plugue p={[0, 0]} d={[1, 0, 0]} r={r} /></g>;
  else if (item.id === 'interliga') el = <g><Tubo a={[0, -26]} b={[0, 26]} r={r} mat="verde" pontas="butt" /><Tubo a={[0, 0]} b={[-X[0] * 24, X[1] * 24]} r={r} mat="amarelo" /><Te p={[0, 0]} dm={[0, 0, 1]} db={[0, 1, 0]} r={r} mat="ferro" /><ellipse cx="0" cy="0" rx="12" ry="9" fill="none" stroke="#e30613" strokeWidth="1.5" /></g>;
  else el = <g><Tubo a={a} b={[0, 0]} r={r} mat="amarelo" /><Tubo a={[0, 0]} b={[0, -22]} r={r} mat="amarelo" /><Cotovelo p={[0, 0]} d1={[-1, 0, 0]} d2={[0, 0, 1]} r={r} mat="ferro" /></g>;
  const g = useRef(null);
  const [vb, setVb] = useState('-40 -34 80 68');
  useLayoutEffect(() => {
    try { const b = g.current.getBBox(); const pad = 3, w = Math.max(b.width, b.height * 80 / 68) + pad * 2, h = w * 68 / 80; setVb(`${b.x + b.width / 2 - w / 2} ${b.y + b.height / 2 - h / 2} ${w} ${h}`); } catch { /* sem layout */ }
  }, [item.id]);
  return <svg viewBox={vb} width="72" height="62"><g ref={g}>{el}</g></svg>;
}

export default function MenuPecas({ onPick: pick, onClose, fim, atual }) {
  const [fogao, setFogao] = useState(null);
  const onPick = (it) => (it.ap === 'fogao_ind' ? setFogao({ it, bocas: 4, dupla: false }) : pick(it));
  const grupos = {};
  for (const it of ITENS) {
    if (!fim && it.fim) continue;
    (grupos[it.grupo] = grupos[it.grupo] || []).push(it);
  }
  return (
    <div className="menu-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="menu-pecas">
        <div className="menu-head"><b>{fim ? 'O que vai no fim do trecho?' : 'O que vai neste ponto?'}</b><button className="x" onClick={onClose}>✕</button></div>
        {fogao && (
          <div className="menu-corpo fogao-escolha">
            <div className="menu-grupo">Fogão industrial — quantas bocas?</div>
            <div className="bocas">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((b) => <button key={b} className={fogao.bocas === b ? 'on' : ''} onClick={() => setFogao({ ...fogao, bocas: b })}>{b}</button>)}</div>
            <div className="menu-grupo">Tipo de queimador</div>
            <div className="bocas">{[[false, 'Simples (0,4 kg/h por boca)'], [true, 'Dupla (0,6 kg/h por boca)']].map(([v, t]) => <button key={t} className={fogao.dupla === v ? 'on' : ''} onClick={() => setFogao({ ...fogao, dupla: v })}>{t}</button>)}</div>
            <p className="muted">Vazão: <b>{(fogao.bocas * (fogao.dupla ? 0.6 : 0.4)).toFixed(1).replace('.', ',')} kg/h</b></p>
            <button className="primary wide" onClick={() => pick({ ...fogao.it, patch: { ...fogao.it.patch, bocas: fogao.bocas, dupla: fogao.dupla } })}>Inserir fogão {fogao.bocas} boca{fogao.bocas > 1 ? 's' : ''} {fogao.dupla ? 'dupla' : 'simples'}</button>
          </div>
        )}
        <div className="menu-corpo" style={fogao ? { display: 'none' } : undefined}>
          {Object.entries(grupos).map(([g, itens]) => (
            <div key={g}>
              <div className="menu-grupo">{g}</div>
              <div className="menu-grid">
                {itens.map((it) => (
                  <button key={it.id} className={'menu-item' + (atual === it.id ? ' on' : '')} onClick={() => onPick(it)}>
                    <Miniatura item={it} />
                    <span>{it.nome}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// seletor único de material + diâmetro ("multicamada|20")
export function SeletorTubo({ value, onChange, className }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value)} title="Material e diâmetro do trecho">
      {Object.entries(FAMILIAS).map(([f, F]) => (
        <optgroup key={f} label={F.nome}>
          {Object.keys(F.diametros).map((d) => <option key={d} value={`${f}|${d}`}>{NOME_CURTO[f]} Ø {diamLabel(f, d)}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
