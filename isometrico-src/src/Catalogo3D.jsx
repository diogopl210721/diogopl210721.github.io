import React from 'react';
import { DefsPecas, Tubo, Cotovelo, Te, Luva, Plugue, Valvula, Flexivel, Anel, pj, APARELHOS, EQUIPAMENTOS } from './Pecas3D.jsx';

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];

function Celula({ x, y, titulo, children }) {
  return (
    <g>
      <rect x={x} y={y} width="230" height="200" rx="10" fill="#fff" stroke="#d7dde5" />
      <g transform={`translate(${x + 115} ${y + 95})`}>{children}</g>
      <text x={x + 115} y={y + 186} textAnchor="middle" fontSize="13" fontFamily="Arial" fill="#1b2430" fontWeight="700">{titulo}</text>
    </g>
  );
}

export default function Catalogo3D() {
  const r = 5, L = 60;
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const P = (d, k) => mul(pj(d), k);
  const cel = [];
  const tubo = (d, a, b, mat = 'amarelo') => <Tubo a={P(d, a)} b={P(d, b)} r={r} mat={mat} />;
  cel.push(['Cotovelo 90° (rosca)', <g>{tubo(X, -L, -10)}{tubo(Z, 10, L)}<Cotovelo p={[0, 0]} d1={[-1, 0, 0]} d2={Z} r={r} mat="ferro" /></g>]);
  cel.push(['Curva longa (solda)', <g>{tubo(X, -L, -18)}{tubo(Z, 18, L)}<Cotovelo p={[0, 0]} d1={[-1, 0, 0]} d2={Z} r={r} mat="ferro" raio={4} bolsa={false} /></g>]);
  cel.push(['Tê de derivação', <g>{tubo(X, -L, L)}{tubo(Y, 10, L * 0.8)}<Te p={[0, 0]} dm={X} db={Y} r={r} mat="ferro" /></g>]);
  cel.push(['Conexões multicamada', <g>{tubo(Y, -L, -10)}{tubo(X, 10, L)}<Cotovelo p={[0, 0]} d1={[0, -1, 0]} d2={X} r={r} mat="latao" /></g>]);
  cel.push(['Válvula esférica (alavanca)', <g>{tubo(X, -L, L)}<Valvula p={[0, 0]} d={X} r={r} /></g>]);
  cel.push(['Válvula esférica (borboleta)', <g>{tubo(X, -L, L)}<Valvula p={[0, 0]} d={X} r={r} tipo="borboleta" /></g>]);
  cel.push(['União', <g>{tubo(X, -L, L)}<Luva p={[0, 0]} d={X} r={r} mat="ferro" uniao /></g>]);
  cel.push(['Plugue / bujão', <g>{tubo(X, -L, 0)}<Plugue p={[0, 0]} d={X} r={r} /></g>]);
  cel.push(['Flexível', <g>{tubo(Z, 20, L)}<Anel p={P(Z, 20)} d={Z} r={r * 1.4} mat="latao" larg={r} /><Flexivel a={P(Z, 18)} b={[55, 40]} r={r * 0.75} /></g>]);
  for (const [k, v] of Object.entries(EQUIPAMENTOS)) cel.push([v.nome, <g transform="translate(-20 0)">{tubo(X, -L * 0.9, 0)}<v.C p={[0, 0]} s={8} d={X} /></g>]);
  for (const [k, v] of Object.entries(APARELHOS)) cel.push([v.nome, <g transform="translate(-45 -45)"><v.C p={[0, 0]} s={9} /></g>]);
  const cols = 4, w = 250, h = 220;
  const rows = Math.ceil(cel.length / cols);
  return (
    <div style={{ padding: 16, background: '#eef1f5', minHeight: '100vh' }}>
      <svg width={cols * w + 20} height={rows * h + 20} viewBox={`0 0 ${cols * w + 20} ${rows * h + 20}`} style={{ maxWidth: '100%', height: 'auto' }}>
        <DefsPecas />
        {cel.map(([t, el], i) => <Celula key={i} x={10 + (i % cols) * w} y={10 + Math.floor(i / cols) * h} titulo={t}>{el}</Celula>)}
      </svg>
    </div>
  );
}
