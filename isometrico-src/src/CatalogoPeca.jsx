import { DesenhoPeca } from './DesenhoPeca.jsx';
// Busca didática no catálogo inteiro: acha qualquer peça, mostra o que serve no tubo e insere no desenho + lista.
import React, { useMemo, useState } from 'react';

const sa = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// todas as bitolas em polegadas citadas no nome (1 1/2" vira "1-1/2"; 1/2" fica "1/2"; 1" fica "1")
export const bitolasDe = (t) => {
  const x = sa(t).replace(/''|”|″/g, '"'), out = [];
  const re = /(?<![a-z\d])([1-4])\s+(\d)\s*\/\s*(\d+)|(?<![a-z\d])(\d+)\s*\/\s*(\d+)|(?<![a-z\d])(\d+(?:[.,]\d+)?)\s*"/g; let m;
  while ((m = re.exec(x))) out.push(m[1] ? `${m[1]}-${m[2]}/${m[3]}` : m[4] ? `${m[4]}/${m[5]}` : m[6]);
  return out.filter((v) => !/^13$/.test(v));
};
export const bitolaDe = (t) => bitolasDe(t)[0] || '';

// formato de desenho adivinhado pelo nome da peça
export function formaDe(desc) {
  const t = sa(desc);
  if (/^(tampao|plug|bujao|cap\b|tampa)/.test(t)) return 'tampao';
  if (/valv/.test(t) && /p ?-?13/.test(t)) return 'p13';
  if (/regulador/.test(t)) return 'regulador';
  if (/medidor/.test(t)) return 'medidor';
  if (/flexiv|mangueira|pig ?tail/.test(t)) return 'flexivel';
  if (/tampao|plug|bujao|\bcap\b|tampa/.test(t)) return 'tampao';
  if (/valv|registro|\bval\b/.test(t)) return 'valvula';
  if (/cotovelo|curva|joelho/.test(t)) return 'cotovelo';
  if (/(^|\s)(te|tê)(\s|$)/.test(t)) return 'te';
  if (/luva|niple|nipel|adaptador|conector|bucha|uniao|reducao|redu/.test(t)) return 'conexao';
  return 'peca';
}
export const FORMAS = { p13: '🟡 Válvula P13', regulador: '🔵 Regulador', medidor: '⏱ Medidor', flexivel: '➰ Flexível', tampao: '⛔ Tampão / plugue', valvula: '🔧 Válvula', cotovelo: '↪ Cotovelo', te: '⊤ Tê', conexao: '🔩 Conexão / adaptador', peca: '📦 Peça' };

export default function CatalogoPeca({ catalogo, rosca, onPick, onFechar, onCategorias, doTubo, titulo }) {
  const [q, setQ] = useState('');
  const [so, setSo] = useState(true);
  const b = bitolaDe(rosca);
  const res = useMemo(() => {
    const termos = sa(q).split(/\s+/).filter(Boolean);
    const lst = (catalogo || []).filter((c) => { const t = sa(c.desc + ' ' + c.cod); return termos.every((w) => t.includes(w)); });
    const nota = (c) => { const bs = bitolasDe(c.desc); if (!b || !bs.length) return 1; if (bs.length === 1 && bs[0] === b) return 0; if (bs.includes(b)) return 2; return 9; };
    if (doTubo) {
      const set = new Set(doTubo.map((c) => c.cod));
      const comp = (termos.length ? lst.filter((c) => set.has(c.cod)) : doTubo);
      return { comp: comp.slice(0, 80), outras: lst.filter((c) => !set.has(c.cod)).slice(0, 30), total: termos.length ? lst.length : doTubo.length };
    }
    const comp = lst.filter((c) => nota(c) < 9).sort((x, y) => nota(x) - nota(y)), outras = lst.filter((c) => nota(c) >= 9);
    return { comp: comp.slice(0, termos.length ? 60 : 0), outras: outras.slice(0, 30), total: lst.length };
  }, [q, catalogo, b, doTubo]);
  const SUG = ['válvula P13', 'cotovelo', 'luva', 'niple', 'tampão', 'regulador', 'adaptador', 'flexível'];
  const Item = ({ c }) => (
    <button className="cat-item" onClick={() => onPick(c, formaDe(c.desc))}>
      <DesenhoPeca desc={c.desc} cod={c.cod} tam={34} />
      <span className="cat-txt"><b>{c.desc}</b><small>{c.cod}</small></span>
      <span className="cat-add">＋</span>
    </button>
  );
  return (
    <div className="cat-busca">
      <div className="cat-cab"><b>{titulo || 'Procurar qualquer peça'}</b>{onFechar && <button className="link-btn" onClick={onFechar}>← voltar</button>}</div>
      <input autoFocus={!doTubo} className="cat-input" placeholder={doTubo ? 'Filtrar: cotovelo, luva, P13, código PI…' : 'Ex.: válvula P13, cotovelo 1/2, PI2470…'} value={q} onChange={(e) => setQ(e.target.value)} />
      {!doTubo && !q && <div className="cat-sug">{SUG.map((s) => <button key={s} onClick={() => setQ(s)}>{s}</button>)}</div>}
      {doTubo ? <>
        <div className="cat-grupo"><span className="cat-gt">✓ Peças deste tubo</span>{res.comp.map((c) => <Item key={c.cod} c={c} />)}{!res.comp.length && <span className="muted small">Nenhuma peça deste tubo com esse nome.</span>}</div>
        {q && (so ? (res.outras.length > 0 && <button className="link-btn" onClick={() => setSo(false)}>Ver {res.outras.length} de outros materiais/bitolas</button>)
          : <div className="cat-grupo"><span className="cat-gt outras">Outros materiais/bitolas (confira se precisa de adaptador)</span>{res.outras.map((c) => <Item key={c.cod} c={c} />)}</div>)}
      </> : q && <>
        {b && <label className="check cat-filtro"><input type="checkbox" checked={so} onChange={(e) => setSo(e.target.checked)} /> Mostrar só o que serve neste tubo (rosca {rosca})</label>}
        {res.comp.length > 0 && <div className="cat-grupo"><span className="cat-gt">✓ Serve neste tubo</span>{res.comp.map((c) => <Item key={c.cod} c={c} />)}</div>}
        {(!so || !b) && res.outras.length > 0 && <div className="cat-grupo"><span className="cat-gt outras">Outras bitolas (confira se precisa de adaptador)</span>{res.outras.map((c) => <Item key={c.cod} c={c} />)}</div>}
        {so && b && res.outras.length > 0 && <button className="link-btn" onClick={() => setSo(false)}>Ver também {res.outras.length} de outras bitolas</button>}
        {!res.total && <p className="muted small">Nada encontrado. Tente uma palavra só (ex.: “cotovelo”) ou o código PI.</p>}
      </>}
      {onCategorias && <button className="link-btn" onClick={onCategorias}>Ou escolher por categoria (regulador, medidor, central…)</button>}
    </div>
  );
}
