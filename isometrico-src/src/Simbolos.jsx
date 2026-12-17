import React from 'react';
import { C30 } from './geometry.js';

// Peças desenhadas em 3D no mesmo ângulo isométrico da folha.
// Tudo é montado com caixas alinhadas aos eixos do mundo, então a peça "gira" junto com o tubo.

export const CORES = {
  latao: ['#e9c86e', '#c99a2e', '#a07419'],
  ferro: ['#a3abb4', '#737c86', '#535b64'],
  cobre: ['#f2a77a', '#c8703d', '#9a5027'],
  pead: ['#7a7a7a', '#454545', '#2b2b2b'],
  vermelho: ['#ff6b6b', '#e30613', '#a3000b'],
  azul: ['#86b6ff', '#2f6fd6', '#1c4a96'],
  cinza: ['#dfe3e7', '#b4bbc2', '#8c949c'],
  visor: ['#eef7ee', '#eef7ee', '#eef7ee'],
};

export function corConexao(familia) {
  if (familia === 'cobre') return CORES.cobre;
  if (familia === 'pead') return CORES.pead;
  if (familia === 'multicamada') return CORES.latao;
  return CORES.ferro;
}

const pj = (x, y, z) => [(x - y) * C30, (x + y) * 0.5 - z];

// caixa centrada em (cx,cy) da tela; o = deslocamento do centro e h = meia-medida (unidades u)
export function caixa(key, cx, cy, u, o, h, cor) {
  const [ox, oy, oz] = o, [hx, hy, hz] = h;
  const x0 = ox - hx, x1 = ox + hx, y0 = oy - hy, y1 = oy + hy, z0 = oz - hz, z1 = oz + hz;
  const P = (x, y, z) => { const [a, b] = pj(x, y, z); return `${(cx + a * u).toFixed(1)},${(cy + b * u).toFixed(1)}`; };
  const st = { stroke: '#2f2f2f', strokeWidth: 0.6, strokeLinejoin: 'round' };
  return (
    <g key={key}>
      <polygon points={[P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)].join(' ')} fill={cor[2]} {...st} />
      <polygon points={[P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)].join(' ')} fill={cor[1]} {...st} />
      <polygon points={[P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)].join(' ')} fill={cor[0]} {...st} />
    </g>
  );
}

// vetor de eixo -> índice
const eixo = (d) => [0, 1, 2].reduce((b, i) => (Math.abs(d[i]) > Math.abs(d[b]) ? i : b), 0);
const ext = (i, along, across) => [0, 1, 2].map((k) => (k === i ? along : across));
const off = (d, t) => d.map((v) => v * t);
const somar = (a, b) => a.map((v, i) => v + b[i]);

// Conexão simples (cotovelo, tê, luva) — bloco no nó
export function Conexao({ id, cx, cy, u, cor, grande }) {
  const h = grande ? 1.65 : 1.45;
  return caixa('cx' + id, cx, cy, u, [0, 0, 0], [h, h, h], cor);
}

// Válvula esférica ao longo do eixo do tubo (d = direção unitária do tubo)
export function Valvula({ id, cx, cy, u, d, centro = [0, 0, 0] }) {
  const i = eixo(d);
  const out = [];
  out.push(caixa(id + 'n1', cx, cy, u, somar(centro, off(ext(i, 1, 0), -2.1)), ext(i, 0.45, 1.25), CORES.latao));
  out.push(caixa(id + 'c', cx, cy, u, centro, ext(i, 1.7, 1.55), CORES.latao));
  out.push(caixa(id + 'n2', cx, cy, u, somar(centro, off(ext(i, 1, 0), 2.1)), ext(i, 0.45, 1.25), CORES.latao));
  // haste + alavanca vermelha (sempre por cima; se o tubo for vertical a alavanca fica de lado)
  const haste = i === 2 ? [0, -1, 0] : [0, 0, 1];
  const alav = i === 0 ? [0, 1, 0] : [1, 0, 0];
  const hasteC = somar(centro, off(haste, 2.0));
  out.push(caixa(id + 'h', cx, cy, u, hasteC, haste.map((v) => (v ? 0.45 : 0.4)), CORES.ferro));
  const alavC = somar(somar(centro, off(haste, 2.6)), off(alav, -2.2));
  out.push(caixa(id + 'a', cx, cy, u, alavC, [0, 1, 2].map((k) => (alav[k] ? 2.8 : haste[k] ? 0.3 : 0.55)), CORES.vermelho));
  return <g>{out}</g>;
}

// Plugue (bujão) na ponta
export function Plugue({ id, cx, cy, u, d, centro }) {
  const i = eixo(d);
  return (
    <g>
      {caixa(id + 'p1', cx, cy, u, centro, ext(i, 0.5, 1.15), CORES.ferro)}
      {caixa(id + 'p2', cx, cy, u, somar(centro, off(d, 0.85)), ext(i, 0.35, 0.65), CORES.ferro)}
    </g>
  );
}

export function Regulador({ id, cx, cy, u }) {
  return (
    <g>
      {caixa(id + 'r1', cx, cy, u, [0, 0, -0.4], [1.8, 1.8, 1.4], CORES.ferro)}
      {caixa(id + 'r2', cx, cy, u, [0, 0, 1.45], [2.5, 2.5, 0.45], CORES.azul)}
      {caixa(id + 'r3', cx, cy, u, [0, 0, 2.4], [2.0, 2.0, 0.5], CORES.azul)}
      {caixa(id + 'r4', cx, cy, u, [0, 0, 3.25], [1.1, 1.1, 0.35], CORES.azul)}
      {caixa(id + 'r5', cx, cy, u, [0, 0, 3.95], [0.35, 0.35, 0.35], CORES.ferro)}
    </g>
  );
}

export function Medidor({ id, cx, cy, u }) {
  return (
    <g>
      {caixa(id + 'm1', cx, cy, u, [0, 0, 0.6], [2.2, 1.9, 2.6], CORES.cinza)}
      {caixa(id + 'm2', cx, cy, u, [2.25, 0, 1.2], [0.05, 1.2, 0.6], CORES.visor)}
    </g>
  );
}

export function Abrigo({ id, cx, cy, u }) {
  return (
    <g>
      {caixa(id + 'b1', cx, cy, u, [0, 0, 1.2], [2.6, 2.6, 3.2], CORES.cinza)}
      {caixa(id + 'b2', cx, cy, u, [2.65, 0, 1.6], [0.05, 1.8, 2.2], ['#f5f6f7', '#f5f6f7', '#e9ecef'])}
    </g>
  );
}

// Tampão (cap) na ponta
export function Tampao({ id, cx, cy, u, d, cor }) {
  const i = eixo(d);
  return caixa(id + 't', cx, cy, u, off(d, 0.9), ext(i, 0.8, 1.35), cor);
}

export function Suporte({ id, cx, cy, u, d }) {
  // abraçadeira: anel fino + pé até a parede (para baixo)
  const i = eixo(d);
  if (i === 2) return caixa(id + 's', cx, cy, u, [0, -1.6, 0], [0.9, 0.35, 0.5], CORES.cinza);
  return (
    <g>
      {caixa(id + 's1', cx, cy, u, [0, 0, 0], ext(i, 0.25, 1.05), CORES.cinza)}
      {caixa(id + 's2', cx, cy, u, [0, 0, -1.9], [0.3, 0.3, 1.0], CORES.cinza)}
    </g>
  );
}
