import React from 'react';

// ---------------------------------------------------------------------------
// Peças ilustradas em isométrico (mesma projeção da folha).
// Tubos e conexões são desenhados como cilindros: corpo sombreado + elipses de
// bolsa/porca orientadas pelo eixo. Aparelhos são ilustrações fixas.
// ---------------------------------------------------------------------------

const C = Math.cos(Math.PI / 6);
export const MAT = {
  amarelo: ['#7d7000', '#d9c90f', '#f3e64a', '#fffbd2'],
  verde: ['#1e3008', '#3b5a12', '#5f8a2a', '#b9d68f'],
  latao: ['#6e4f0e', '#c3922a', '#e7c46a', '#fff1c7'],
  ferro: ['#2c3238', '#6f7881', '#a9b1b9', '#eef2f5'],
  preto: ['#0e0f10', '#33373b', '#5c6268', '#b8bec4'],
  cobre: ['#5c2a10', '#b8612f', '#e39463', '#ffd8bf'],
  inox: ['#4c535a', '#a3abb3', '#d4d9de', '#ffffff'],
  vermelho: ['#6a0007', '#cf1018', '#f2535a', '#ffd0d2'],
  azul: ['#0f2f66', '#2462c9', '#5f97ef', '#d6e6ff'],
  laranja: ['#6b3200', '#e0701a', '#f6a253', '#ffe2c4'],
  branco: ['#8f969c', '#e4e8eb', '#f5f7f8', '#ffffff'],
  grafite: ['#121416', '#2b2f33', '#474d53', '#8d959c'],
  // cores de tubulação por material (legenda)
  t_multicamada: ['#7d7000', '#e6d80c', '#f7ec4a', '#fffbd2'],
  t_cobre: ['#4f5a0c', '#b5bf2a', '#d3db5c', '#f2f6c6'],
  t_aco: ['#5a3d08', '#b8862a', '#d6a956', '#f4dfb2'],
  t_pead: ['#5e4300', '#c99a12', '#e0b63c', '#f6e2a6'],
};
export const COR_TUBO = { liquida: 'branco', multicamada: 't_multicamada', cobre: 't_cobre', aco_npt: 't_aco', aco_npt300: 't_aco', aco_solda: 't_aco', pead: 't_pead' };
export const NOME_COR = { branco: 'Rede líquida — branca (conexões laranja)', t_multicamada: 'Multicamada — amarelo', t_cobre: 'Cobre — amarelo esverdeado', t_aco: 'Aço — amarelo amarronzado', t_pead: 'PEAD — mostarda' };

// gradientes compartilhados (colocar uma vez dentro do <svg>)
export function DefsPecas() {
  return (
    <defs>
      {Object.entries(MAT).map(([k, m]) => (
        <React.Fragment key={k}>
          <linearGradient id={`gh-${k}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={m[1]} /><stop offset="0.28" stopColor={m[3]} /><stop offset="0.55" stopColor={m[2]} /><stop offset="1" stopColor={m[0]} />
          </linearGradient>
          <radialGradient id={`gr-${k}`} cx="0.35" cy="0.32" r="0.75">
            <stop offset="0" stopColor={m[3]} /><stop offset="0.45" stopColor={m[2]} /><stop offset="1" stopColor={m[0]} />
          </radialGradient>
          <linearGradient id={`gv-${k}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={m[3]} /><stop offset="0.5" stopColor={m[2]} /><stop offset="1" stopColor={m[1]} />
          </linearGradient>
        </React.Fragment>
      ))}
      <linearGradient id="g-vidro" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4a5560" /><stop offset="0.5" stopColor="#1c232a" /><stop offset="1" stopColor="#0b0f13" />
      </linearGradient>
      <radialGradient id="g-chama" cx="0.5" cy="0.8" r="0.8">
        <stop offset="0" stopColor="#ffffff" /><stop offset="0.35" stopColor="#7cc4ff" /><stop offset="1" stopColor="#1d5fd1" stopOpacity="0.2" />
      </radialGradient>
    </defs>
  );
}

// projeção isométrica de um vetor do mundo
export const pj = (v) => [(v[0] - v[1]) * C, (v[0] + v[1]) * 0.5 - v[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const f1 = (n) => n.toFixed(1);
const LUZ = [-0.42, -0.5]; // direção da luz na tela (de cima/esquerda)

// ângulo (graus) da direção de tela de um eixo do mundo
const angDe = (d) => { const s = pj(d); return (Math.atan2(s[1], s[0]) * 180) / Math.PI; };

// Elipse de seção (bolsa/porca) perpendicular ao eixo d, raio r
export function Anel({ p, d, r, mat, k, larg = 0 }) {
  const m = MAT[mat];
  const a = angDe(d) - 90;
  const W = 1.2247 * r, H = 0.7071 * r;
  const ax = pj(d), L = Math.hypot(...ax) || 1;
  const t = [ax[0] / L, ax[1] / L];
  const els = [];
  if (larg > 0) {
    // anel com espessura: corpo + face da frente
    const q1 = add(p, mul(t, -larg / 2)), q2 = add(p, mul(t, larg / 2));
    els.push(<line key="b" x1={f1(q1[0])} y1={f1(q1[1])} x2={f1(q2[0])} y2={f1(q2[1])} stroke={m[0]} strokeWidth={f1(2 * W + 1.2)} />);
    els.push(<line key="c" x1={f1(q1[0])} y1={f1(q1[1])} x2={f1(q2[0])} y2={f1(q2[1])} stroke={m[1]} strokeWidth={f1(2 * W - 0.4)} />);
    els.push(<line key="d" x1={f1(q1[0] + LUZ[0] * W * 0.55)} y1={f1(q1[1] + LUZ[1] * W * 0.55)} x2={f1(q2[0] + LUZ[0] * W * 0.55)} y2={f1(q2[1] + LUZ[1] * W * 0.55)} stroke={m[3]} strokeWidth={f1(W * 0.35)} opacity="0.85" />);
    const fr = d[0] + d[1] + d[2] >= 0 ? q2 : q1;
    els.push(<ellipse key="e" cx={f1(fr[0])} cy={f1(fr[1])} rx={f1(W)} ry={f1(H)} transform={`rotate(${f1(a)} ${f1(fr[0])} ${f1(fr[1])})`} fill={`url(#gr-${mat})`} stroke={m[0]} strokeWidth="0.7" />);
  } else {
    els.push(<ellipse key="e" cx={f1(p[0])} cy={f1(p[1])} rx={f1(W)} ry={f1(H)} transform={`rotate(${f1(a)} ${f1(p[0])} ${f1(p[1])})`} fill={`url(#gr-${mat})`} stroke={m[0]} strokeWidth="0.7" />);
  }
  return <g key={k}>{els}</g>;
}

// Tubo reto (cilindro) entre dois pontos de tela, raio r (unidade de tela)
export function Tubo({ a, b, r, mat, k, pontas = 'round', oculto }) {
  const m = MAT[mat];
  if (oculto) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, W = 1.2247 * r;
    const da = `${f1(Math.max(4, W * 2.2))} ${f1(Math.max(3, W * 1.4))}`;
    return (
      <g key={k}>
        <line x1={f1(a[0])} y1={f1(a[1])} x2={f1(b[0])} y2={f1(b[1])} stroke={m[2]} strokeOpacity="0.35" strokeWidth={f1(2 * W)} strokeDasharray={da} />
        <line x1={f1(a[0] + nx * W)} y1={f1(a[1] + ny * W)} x2={f1(b[0] + nx * W)} y2={f1(b[1] + ny * W)} stroke={m[0]} strokeWidth="1" strokeDasharray={da} />
        <line x1={f1(a[0] - nx * W)} y1={f1(a[1] - ny * W)} x2={f1(b[0] - nx * W)} y2={f1(b[1] - ny * W)} stroke={m[0]} strokeWidth="1" strokeDasharray={da} />
      </g>
    );
  }
  const W = 1.2247 * r;
  const lz = [LUZ[0] * W * 0.42, LUZ[1] * W * 0.42];
  const lh = [LUZ[0] * W * 0.62, LUZ[1] * W * 0.62];
  return (
    <g key={k}>
      <line x1={f1(a[0])} y1={f1(a[1])} x2={f1(b[0])} y2={f1(b[1])} stroke={m[0]} strokeWidth={f1(2 * W + 1.4)} strokeLinecap={pontas} />
      <line x1={f1(a[0])} y1={f1(a[1])} x2={f1(b[0])} y2={f1(b[1])} stroke={m[1]} strokeWidth={f1(2 * W - 0.2)} strokeLinecap={pontas} />
      <line x1={f1(a[0] + lz[0])} y1={f1(a[1] + lz[1])} x2={f1(b[0] + lz[0])} y2={f1(b[1] + lz[1])} stroke={m[2]} strokeWidth={f1(W * 0.95)} strokeLinecap={pontas} />
      <line x1={f1(a[0] + lh[0])} y1={f1(a[1] + lh[1])} x2={f1(b[0] + lh[0])} y2={f1(b[1] + lh[1])} stroke={m[3]} strokeWidth={f1(Math.max(0.8, W * 0.26))} strokeLinecap={pontas} opacity="0.9" />
    </g>
  );
}

// Tubo curvo (curva / cotovelo) — caminho quadrático com o mesmo sombreamento
function TuboCurvo({ a, c, b, r, mat }) {
  const m = MAT[mat];
  const W = 1.2247 * r;
  const d = (o) => `M${f1(a[0] + o[0])} ${f1(a[1] + o[1])}Q${f1(c[0] + o[0])} ${f1(c[1] + o[1])} ${f1(b[0] + o[0])} ${f1(b[1] + o[1])}`;
  const lz = [LUZ[0] * W * 0.42, LUZ[1] * W * 0.42], lh = [LUZ[0] * W * 0.62, LUZ[1] * W * 0.62];
  return (
    <g fill="none">
      <path d={d([0, 0])} stroke={m[0]} strokeWidth={f1(2 * W + 1.4)} />
      <path d={d([0, 0])} stroke={m[1]} strokeWidth={f1(2 * W - 0.2)} />
      <path d={d(lz)} stroke={m[2]} strokeWidth={f1(W * 0.95)} />
      <path d={d(lh)} stroke={m[3]} strokeWidth={f1(Math.max(0.8, W * 0.26))} opacity="0.9" />
    </g>
  );
}

const frente = (d) => d[0] + d[1] + d[2] >= 0;

// ------------------------------- CONEXÕES ----------------------------------

// Cotovelo 90° com bolsas (d1, d2 = direções de saída do nó, em coordenadas do mundo)
export function Cotovelo({ p, d1, d2, r, mat, raio = 2.2, bolsa = true }) {
  const R = r * raio;
  const s = add(p, mul(pj(d1), R)), e = add(p, mul(pj(d2), R));
  const rf = r * 1.32;
  return (
    <g>
      <TuboCurvo a={s} c={p} b={e} r={rf} mat={mat} />
      {bolsa && <Anel p={s} d={d1} r={rf * 1.12} mat={mat} larg={r * 1.2} />}
      {bolsa && <Anel p={e} d={d2} r={rf * 1.12} mat={mat} larg={r * 1.2} />}
    </g>
  );
}

// Tê: eixo principal (dm) e derivação (db)
export function Te({ p, dm, db, r, mat }) {
  const rf = r * 1.32, L = r * 2.6;
  const a = add(p, mul(pj(dm), -L)), b = add(p, mul(pj(dm), L)), c = add(p, mul(pj(db), L));
  const ramal = <g key="ramal"><Tubo a={p} b={c} r={rf} mat={mat} pontas="butt" /><Anel p={c} d={db} r={rf * 1.12} mat={mat} larg={r * 1.2} /></g>;
  const atras = !frente(db);
  return (
    <g>
      {atras && ramal}
      <Tubo a={a} b={b} r={rf} mat={mat} pontas="butt" />
      <Anel p={a} d={dm} r={rf * 1.12} mat={mat} larg={r * 1.2} />
      <Anel p={b} d={dm} r={rf * 1.12} mat={mat} larg={r * 1.2} />
      {!atras && ramal}
    </g>
  );
}

// Adaptador rosqueado (conector macho/fêmea, niple) saindo do ponto p na direção d
export function Adaptador({ p, d, r, L, femea = false, mat = 'latao' }) {
  const LL = L ?? r * 2.8;
  const q = pj(d), at = (k) => add(p, mul(q, k));
  const els = [];
  els.push(<Tubo key="b" a={at(0)} b={at(LL * 0.45)} r={r * 1.3} mat={mat} pontas="butt" />);
  els.push(<Anel key="bo" p={at(LL * 0.08)} d={d} r={r * 1.4} mat={mat} larg={r * 0.45} />);
  els.push(<Anel key="h" p={at(LL * 0.5)} d={d} r={r * 1.75} mat={mat} larg={r * 0.9} />);
  if (femea) {
    els.push(<Tubo key="f" a={at(LL * 0.55)} b={at(LL)} r={r * 1.45} mat={mat} pontas="butt" />);
    els.push(<Anel key="fb" p={at(LL)} d={d} r={r * 1.5} mat={mat} />);
  } else {
    els.push(<Tubo key="r" a={at(LL * 0.55)} b={at(LL)} r={r * 0.95} mat={mat} pontas="butt" />);
    for (let i = 0; i < 4; i++) els.push(<Anel key={'t' + i} p={at(LL * (0.62 + i * 0.1))} d={d} r={r * 1.0} mat="ferro" larg={r * 0.12} />);
  }
  return <g>{els}</g>;
}

// Luva / união (reto)
export function Luva({ p, d, r, mat, uniao }) {
  const L = r * (uniao ? 2.2 : 1.5);
  const a = add(p, mul(pj(d), -L)), b = add(p, mul(pj(d), L));
  return (
    <g>
      <Tubo a={a} b={b} r={r * 1.3} mat={mat} pontas="butt" />
      <Anel p={a} d={d} r={r * 1.4} mat={mat} larg={r * 0.8} />
      <Anel p={b} d={d} r={r * 1.4} mat={mat} larg={r * 0.8} />
      {uniao && <Anel p={p} d={d} r={r * 1.75} mat={mat} larg={r * 1.1} />}
    </g>
  );
}

// Plugue / bujão / tampão na ponta (d = para fora)
export function Plugue({ p, d, r, mat = 'ferro' }) {
  const a = add(p, mul(pj(d), r * 0.4)), b = add(p, mul(pj(d), r * 1.9));
  return (
    <g>
      <Anel p={add(p, mul(pj(d), r * 0.9))} d={d} r={r * 1.45} mat={mat} larg={r * 1.1} />
      <Tubo a={a} b={b} r={r * 0.8} mat={mat} pontas="butt" />
      <Anel p={b} d={d} r={r * 0.8} mat={mat} />
    </g>
  );
}

// Válvula esférica (alavanca ou borboleta) ao longo do eixo d, centrada em p
// Válvula P13: a rosca macho entra na conexão (cotovelo/luva) e o sextavado fica para fora, com a boca de saída
export const VALV_L = 2.6; // meio comprimento da válvula em raios do tubo (peça discreta, proporcional ao tubo)
export function ValvulaP13({ p, d, r }) {
  const L = r * VALV_L, at = (k) => add(p, mul(pj(d), k * L));
  const els = [];
  els.push(<Tubo key="corpo" a={at(-0.95)} b={at(0.4)} r={r * 1.22} mat="latao" pontas="butt" />);
  for (let i = 0; i < 6; i++) els.push(<Anel key={'f' + i} p={at(-0.85 + i * 0.2)} d={d} r={r * 1.34} mat="latao" larg={r * 0.22} />);
  els.push(<Anel key="sext" p={at(0.62)} d={d} r={r * 1.55} mat="latao" larg={r * 1.2} />);
  const bo = at(0.92), q = pj(d);
  els.push(<ellipse key="boca" cx={bo[0]} cy={bo[1]} rx={r * 0.95} ry={r * 0.62} transform={`rotate(${(Math.atan2(q[1], q[0]) * 180) / Math.PI + 90} ${bo[0]} ${bo[1]})`} fill="#3b2a10" stroke="#6e4f0e" strokeWidth="0.6" />);
  return <g>{els}</g>;
}
export function Valvula({ p, d, r, tipo = 'alavanca', punho = 'vermelho' }) {
  if (tipo === 'p13') return <ValvulaP13 p={p} d={d} r={r} />;
  const L = r * VALV_L;
  const a = add(p, mul(pj(d), -L)), b = add(p, mul(pj(d), L));
  const up = Math.abs(d[2]) > 0.5 ? [0, -1, 0] : [0, 0, 1];
  const lado = Math.abs(d[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0];
  const topo = add(p, mul(pj(up), r * 1.7));
  const W = 1.2247 * r;
  const els = [];
  els.push(<Tubo key="corpo" a={a} b={b} r={r * 1.12} mat="latao" pontas="butt" />);
  els.push(<Anel key="n1" p={add(p, mul(pj(d), -L * 0.8))} d={d} r={r * 1.32} mat="latao" larg={r * 0.9} />);
  els.push(<Anel key="n2" p={add(p, mul(pj(d), L * 0.8))} d={d} r={r * 1.32} mat="latao" larg={r * 0.9} />);
  els.push(<ellipse key="esf" cx={f1(p[0])} cy={f1(p[1])} rx={f1(W * 1.4)} ry={f1(W * 1.25)} fill="url(#gr-latao)" stroke={MAT.latao[0]} strokeWidth="0.8" />);
  els.push(<Tubo key="haste" a={p} b={topo} r={r * 0.42} mat="ferro" pontas="butt" />);
  els.push(<Anel key="porca" p={topo} d={up} r={r * 0.7} mat="ferro" larg={r * 0.45} />);
  if (tipo === 'borboleta') {
    const w1 = add(topo, mul(pj(lado), r * 2.4)), w2 = add(topo, mul(pj(lado), -r * 2.4));
    els.push(<g key="borb"><Tubo a={w2} b={w1} r={r * 0.75} mat="vermelho" /><ellipse cx={f1(w1[0])} cy={f1(w1[1])} rx={f1(W * 1.3)} ry={f1(W * 0.95)} fill="url(#gr-vermelho)" stroke={MAT.vermelho[0]} strokeWidth="0.6" /><ellipse cx={f1(w2[0])} cy={f1(w2[1])} rx={f1(W * 1.3)} ry={f1(W * 0.95)} fill="url(#gr-vermelho)" stroke={MAT.vermelho[0]} strokeWidth="0.6" /></g>);
  } else {
    // alavanca ao longo do tubo (posição aberta), com punho plástico vermelho
    const ext = d.map((v, i) => v * 0.85 + lado[i] * 0.15);
    const meio = add(topo, mul(pj(ext), r * 2.1)), fim = add(topo, mul(pj(ext), r * 4.6));
    els.push(<Tubo key="al" a={topo} b={meio} r={r * 0.36} mat="inox" pontas="round" />);
    els.push(<Tubo key="pu" a={meio} b={fim} r={r * 0.55} mat={punho} pontas="round" />);
  }
  return <g>{els}</g>;
}

// Flexível corrugado (inox) entre dois pontos de tela
export function Flexivel({ a, b, r }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const amp = Math.min(L * 0.18, r * 4);
  const p1 = [a[0] + dx * 0.33 + nx * amp, a[1] + dy * 0.33 + ny * amp];
  const p2 = [a[0] + dx * 0.66 - nx * amp, a[1] + dy * 0.66 - ny * amp];
  const d = `M${f1(a[0])} ${f1(a[1])}C${f1(p1[0])} ${f1(p1[1])} ${f1(p2[0])} ${f1(p2[1])} ${f1(b[0])} ${f1(b[1])}`;
  const W = 1.2247 * r;
  return (
    <g fill="none">
      <path d={d} stroke={MAT.inox[0]} strokeWidth={f1(2 * W + 1.4)} strokeLinecap="round" />
      <path d={d} stroke={MAT.inox[1]} strokeWidth={f1(2 * W)} strokeLinecap="round" />
      <path d={d} stroke={MAT.inox[3]} strokeWidth={f1(2 * W - 1)} strokeDasharray={`${f1(W * 0.35)} ${f1(W * 0.45)}`} />
      <path d={d} stroke={MAT.inox[0]} strokeWidth={f1(2 * W - 1)} strokeDasharray={`0.6 ${f1(W * 0.8 - 0.6 + 0.0001)}`} opacity="0.55" />
    </g>
  );
}

// ------------------------------- caixas iso --------------------------------

// caixa com origem no canto (x0,y0,z0) e tamanho (dx,dy,dz), escala s, posicionada em o (tela)
export function Caixa({ o, s, x0 = 0, y0 = 0, z0 = 0, dx, dy, dz, cores, k }) {
  const P = (x, y, z) => { const q = pj([x * s, y * s, z * s]); return `${f1(o[0] + q[0])},${f1(o[1] + q[1])}`; };
  const x1 = x0 + dx, y1 = y0 + dy, z1 = z0 + dz;
  const [top, esq, dir, linha = '#2a2a2a'] = cores;
  const st = { stroke: linha, strokeWidth: 0.7, strokeLinejoin: 'round' };
  return (
    <g key={k}>
      <polygon points={`${P(x1, y0, z0)} ${P(x1, y1, z0)} ${P(x1, y1, z1)} ${P(x1, y0, z1)}`} fill={dir} {...st} />
      <polygon points={`${P(x0, y1, z0)} ${P(x1, y1, z0)} ${P(x1, y1, z1)} ${P(x0, y1, z1)}`} fill={esq} {...st} />
      <polygon points={`${P(x0, y0, z1)} ${P(x1, y0, z1)} ${P(x1, y1, z1)} ${P(x0, y1, z1)}`} fill={top} {...st} />
    </g>
  );
}
// polígono numa face (lista de pontos do mundo)
const Face = ({ o, s, pts, ...rest }) => <polygon points={pts.map(([x, y, z]) => { const q = pj([x * s, y * s, z * s]); return `${f1(o[0] + q[0])},${f1(o[1] + q[1])}`; }).join(' ')} {...rest} />;
const Pt = (o, s, x, y, z) => { const q = pj([x * s, y * s, z * s]); return [o[0] + q[0], o[1] + q[1]]; };
// elipse num plano: 'z' (horizontal), 'x' (face +X), 'y' (face +Y)
const Elip = ({ c, r, plano, ...rest }) => {
  const W = 1.2247 * r, H = 0.7071 * r;
  const a = plano === 'z' ? 0 : plano === 'x' ? -60 : 60;
  return <ellipse cx={f1(c[0])} cy={f1(c[1])} rx={f1(W)} ry={f1(H)} transform={`rotate(${a} ${f1(c[0])} ${f1(c[1])})`} {...rest} />;
};
// cilindro vertical
function CilV({ c, r, h, mat, topo = true }) {
  const m = MAT[mat], W = 1.2247 * r, H = 0.7071 * r;
  const [x, y] = c; // centro da base
  const yt = y - h;
  return (
    <g>
      <path d={`M${f1(x - W)} ${f1(yt)}L${f1(x - W)} ${f1(y)}A${f1(W)} ${f1(H)} 0 0 0 ${f1(x + W)} ${f1(y)}L${f1(x + W)} ${f1(yt)}Z`} fill={`url(#gh-${mat})`} stroke={m[0]} strokeWidth="0.8" />
      {topo && <ellipse cx={f1(x)} cy={f1(yt)} rx={f1(W)} ry={f1(H)} fill={`url(#gv-${mat})`} stroke={m[0]} strokeWidth="0.8" />}
    </g>
  );
}

// ------------------------------- EQUIPAMENTOS ------------------------------
// Todos recebem p (tela) = ponto de conexão e s = escala (px por unidade)

// cor da tampa do regulador pelo modelo (catálogo Aliança): 5 kg cinza, 7 kg azul,
// 12/50 kg estágio único amarelo, 12/50 kg 2º estágio laranja, 20 kg estágio único verde, 20 kg 2º estágio azul
export function corRegulador(desc) {
  const t = String(desc || '').toLowerCase();
  const m = t.match(/7651([01])(?:\s*\/\s*0?(\d+))?/);
  if (m) { const sub = m[2] ? +m[2] : 0; if (m[1] === '1') return sub === 0 ? 'amarelo' : sub === 1 ? 'laranja' : sub === 4 ? 'verde' : sub === 5 ? 'azul' : sub === 2 || sub === 3 ? 'laranja' : 'laranja'; return sub === 0 ? 'amarelo' : 'laranja'; }
  const kg = (t.match(/(\d+(?:[.,]\d+)?)\s*kg\/h/) || [])[1];
  if (/7650?6\s*\/\s*0?(9|18|65|38|10|74|02)\b|506\s*\/\s*(18|65|38|02|09|10|74)\b/.test(t) || kg === '5') return 'inox';
  if (/506\s*\/\s*(03|27|77)\b/.test(t) || kg === '7') return 'azul';
  if (kg === '12') return 'laranja';
  if (kg === '2' || kg === '4') return 'inox';
  return 'laranja';
}
// regulador com borboleta: encaixa direto na válvula P13
export const temBorboleta = (desc) => /borb|7650?6\s*\/\s*0?(9|18|65|38|10|74)\b|506\s*\/\s*(18|65|38|09|10|74)\b/i.test(String(desc || ''));

export function Regulador({ p, s, d = [1, 0, 0], cor = 'laranja' }) {
  const r = s * 0.55;
  const a = add(p, mul(pj(d), -s * 1.6)), b = add(p, mul(pj(d), s * 1.6));
  const base = add(p, [0, s * 0.2]);
  return (
    <g>
      <Tubo a={a} b={b} r={r * 1.3} mat="ferro" pontas="butt" />
      <Anel p={a} d={d} r={r * 1.55} mat="ferro" larg={r * 1.2} />
      <Anel p={b} d={d} r={r * 1.55} mat="ferro" larg={r * 1.2} />
      <CilV c={add(base, [0, s * 0.4])} r={s * 0.75} h={s * 1.0} mat="ferro" />
      <CilV c={add(base, [0, -s * 0.55])} r={s * 1.9} h={s * 0.45} mat={cor} />
      <CilV c={add(base, [0, -s * 1.0])} r={s * 1.55} h={s * 0.55} mat={cor} topo={false} />
      <ellipse cx={f1(base[0])} cy={f1(base[1] - s * 1.55)} rx={f1(1.2247 * s * 1.55)} ry={f1(0.7071 * s * 1.55 + s * 0.35)} fill={`url(#gr-${cor})`} stroke={MAT[cor][0]} strokeWidth="0.8" />
      <CilV c={add(base, [0, -s * 2.0])} r={s * 0.35} h={s * 0.5} mat="ferro" />
    </g>
  );
}

export function Medidor({ p, s }) {
  const o = add(p, [0, s * 1.2]);
  return (
    <g>
      <CilV c={add(p, [-s * 1.0, -s * 2.4])} r={s * 0.4} h={s * 0.8} mat="ferro" />
      <CilV c={add(p, [s * 1.0, -s * 1.8])} r={s * 0.4} h={s * 0.8} mat="ferro" />
      <Caixa o={add(o, [0, -s * 0.2])} s={s} x0={-1.6} y0={-1.3} z0={0} dx={3.2} dy={2.6} dz={3.8} cores={['#e7ebee', '#c9d0d6', '#a7b0b8']} />
      <Face o={add(o, [0, -s * 0.2])} s={s} pts={[[-1.0, 1.31, 1.4], [0.9, 1.31, 1.4], [0.9, 1.31, 3.0], [-1.0, 1.31, 3.0]]} fill="#f7fbf7" stroke="#555" strokeWidth="0.6" />
      {[0, 1, 2, 3, 4].map((i) => <Face key={i} o={add(o, [0, -s * 0.2])} s={s} pts={[[-0.8 + i * 0.34, 1.32, 2.0], [-0.55 + i * 0.34, 1.32, 2.0], [-0.55 + i * 0.34, 1.32, 2.5], [-0.8 + i * 0.34, 1.32, 2.5]]} fill={i === 4 ? '#c81e1e' : '#222'} />)}
    </g>
  );
}

// quadro de medição (como nos abrigos de medidores): válvula → regulador → cobre 3/8 com porca SAE → medidor → cobre 3/8 → saída
export function QuadroMedidor({ p, s, d = [1, 0, 0], comReg = true, flex = false }) {
  const q = pj(d), at = (k, dy = 0) => [p[0] + q[0] * k * s, p[1] + q[1] * k * s + dy * s];
  const r = s * 0.42, mt = flex ? 'inox' : 'cobre';
  const els = [];
  els.push(<Valvula key="v" p={at(1.6)} d={d} r={r * 1.1} />);
  if (comReg) els.push(<Regulador key="rg" p={at(4.6)} s={s * 0.62} d={d} />);
  const sai = at(comReg ? 6.4 : 3.2);
  const ent = at(9.2, 1.2), saiM = at(11.6, 1.2), fim = at(14.4);
  // medidor pendurado abaixo da linha
  els.push(<Medidor key="m" p={at(10.4, 2.4)} s={s * 0.78} />);
  // ligações em cobre 3/8 (ou flexível) em "U" invertido, com porcas SAE nas pontas
  const curva = (a, b, k) => { const top = Math.min(a[1], b[1]) - s * 1.6; return [[a, [a[0], top]], [[a[0], top], [b[0], top]], [[b[0], top], b]].map(([u, v], i) => <Tubo key={k + i} a={u} b={v} r={r * 0.55} mat={mt} pontas="round" />); };
  els.push(...curva(sai, ent, 'c1'), ...curva(saiM, fim, 'c2'));
  for (const [k, pt] of [['p1', sai], ['p2', ent], ['p3', saiM], ['p4', fim]]) els.push(<Anel key={k} p={pt} d={[0, 0, 1]} r={r * 0.95} mat="latao" larg={r * 0.9} />);
  return <g>{els}</g>;
}

export function Abrigo({ p, s }) {
  const o = add(p, [0, s * 2.2]);
  return (
    <g>
      <Caixa o={o} s={s} x0={-2.2} y0={-1.4} z0={0} dx={4.4} dy={2.8} dz={5.4} cores={['#eceff1', '#d4d9dd', '#b3bbc2']} />
      <Face o={o} s={s} pts={[[-1.9, 1.41, 0.3], [1.9, 1.41, 0.3], [1.9, 1.41, 5.0], [-1.9, 1.41, 5.0]]} fill="#e4e8eb" stroke="#666" strokeWidth="0.7" />
      {[0, 1, 2, 3].map((i) => <Face key={i} o={o} s={s} pts={[[-1.4, 1.42, 3.6 + i * 0.3], [1.4, 1.42, 3.6 + i * 0.3], [1.4, 1.42, 3.72 + i * 0.3], [-1.4, 1.42, 3.72 + i * 0.3]]} fill="#7d868e" />)}
      <Face o={o} s={s} pts={[[1.4, 1.42, 2.0], [1.6, 1.42, 2.0], [1.6, 1.42, 2.6], [1.4, 1.42, 2.6]]} fill="#333" />
    </g>
  );
}

export function Cilindro({ p, s }) {
  const b = add(p, [s * 2.2, s * 4]);
  const r = s * 1.6;
  return (
    <g>
      <CilV c={b} r={r} h={s * 5.2} mat="ferro" topo={false} />
      <ellipse cx={f1(b[0])} cy={f1(b[1] - s * 5.2)} rx={f1(1.2247 * r)} ry={f1(0.7071 * r + s * 0.9)} fill="url(#gr-ferro)" stroke={MAT.ferro[0]} strokeWidth="0.8" />
      <CilV c={[b[0], b[1] - s * 5.6]} r={s * 0.8} h={s * 1.1} mat="azul" />
      <CilV c={[b[0], b[1] - s * 6.6]} r={s * 0.35} h={s * 0.5} mat="latao" />
      <Flexivel a={[b[0] + s * 0.2, b[1] - s * 6.9]} b={p} r={s * 0.28} />
    </g>
  );
}

export function Tanque({ p, s }) {
  const o = add(p, [s * 1.2, s * 3.6]);
  const L = 7, r = 1.6;
  const a = Pt(o, s, -L / 2, 0, r + 0.6), b = Pt(o, s, L / 2, 0, r + 0.6);
  return (
    <g>
      <Caixa o={o} s={s} x0={-2.6} y0={-0.6} z0={0} dx={0.7} dy={1.2} dz={0.8} cores={['#9aa2aa', '#6d757d', '#4e565e']} />
      <Caixa o={o} s={s} x0={1.9} y0={-0.6} z0={0} dx={0.7} dy={1.2} dz={0.8} cores={['#9aa2aa', '#6d757d', '#4e565e']} />
      <Tubo a={a} b={b} r={s * r} mat="branco" pontas="round" />
      <Anel p={b} d={[1, 0, 0]} r={s * r * 0.98} mat="branco" />
      <CilV c={Pt(o, s, 0, 0, 2 * r + 0.5)} r={s * 0.45} h={s * 0.5} mat="latao" />
    </g>
  );
}

export function Fogao({ p, s }) {
  // fogão residencial 4 bocas (frente para +Y)
  const o = add(p, [s * 2.4, s * 2.0]);
  const X = 4.4, Y = 4.2, Z = 5.2;
  const els = [];
  els.push(<Caixa key="c" o={o} s={s} x0={0} y0={0} z0={0} dx={X} dy={Y} dz={Z} cores={['#2a2e33', '#f3f5f7', '#d5dade']} />);
  els.push(<Face key="tm" o={o} s={s} pts={[[0.15, 0.15, Z + 0.01], [X - 0.15, 0.15, Z + 0.01], [X - 0.15, Y - 0.15, Z + 0.01], [0.15, Y - 0.15, Z + 0.01]]} fill="#1a1d20" />);
  [[1.15, 1.1, 0.75], [3.2, 1.1, 0.6], [1.15, 3.05, 0.6], [3.2, 3.05, 0.75]].forEach(([x, y, r], i) => {
    const c = Pt(o, s, x, y, Z + 0.02);
    els.push(<Elip key={'q' + i} c={c} r={s * r} plano="z" fill="#3a3f45" stroke="#000" strokeWidth="0.6" />);
    els.push(<Elip key={'q2' + i} c={c} r={s * r * 0.55} plano="z" fill="#555c63" stroke="#111" strokeWidth="0.5" />);
    els.push(<Elip key={'q3' + i} c={[c[0], c[1] - 1]} r={s * r * 0.48} plano="z" fill="none" stroke="url(#g-chama)" strokeWidth={s * 0.18} />);
  });
  els.push(<Face key="porta" o={o} s={s} pts={[[0.35, Y + 0.01, 0.6], [X - 0.35, Y + 0.01, 0.6], [X - 0.35, Y + 0.01, 3.9], [0.35, Y + 0.01, 3.9]]} fill="#e9ecef" stroke="#8a9096" strokeWidth="0.6" />);
  els.push(<Face key="vidro" o={o} s={s} pts={[[0.8, Y + 0.02, 1.1], [X - 0.8, Y + 0.02, 1.1], [X - 0.8, Y + 0.02, 3.1], [0.8, Y + 0.02, 3.1]]} fill="url(#g-vidro)" />);
  els.push(<Face key="pux" o={o} s={s} pts={[[0.7, Y + 0.05, 3.45], [X - 0.7, Y + 0.05, 3.45], [X - 0.7, Y + 0.05, 3.6], [0.7, Y + 0.05, 3.6]]} fill="#9aa2aa" stroke="#555" strokeWidth="0.4" />);
  [0.7, 1.45, 2.2, 2.95, 3.7].forEach((x, i) => els.push(<Elip key={'b' + i} c={Pt(o, s, x, Y + 0.03, 4.55)} r={s * 0.24} plano="y" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.4" />));
  return <g>{els}</g>;
}

export function FogaoIndustrial({ p, s, bocas = 4, dupla = false }) {
  const n = Math.max(1, Math.min(12, bocas | 0)), cols = Math.ceil(n / 2), rows = n === 1 ? 1 : 2;
  const passo = 2.7, X = 0.4 + cols * passo, Y = rows === 1 ? 2.4 : 4.0, Z = 4.4;
  const o = add(p, [s * 1.2 + s * X * 0.25, s * 1.8]);
  const els = [];
  [[0.2, 0.2], [X - 0.6, 0.2], [0.2, Y - 0.6], [X - 0.6, Y - 0.6]].forEach(([x, y], i) => els.push(<Caixa key={'p' + i} o={o} s={s} x0={x} y0={y} z0={0} dx={0.4} dy={0.4} dz={1.6} cores={['#c7cdd2', '#9aa2a9', '#7d858c']} />));
  els.push(<Caixa key="pr" o={o} s={s} x0={0.2} y0={0.2} z0={0.4} dx={X - 0.4} dy={Y - 0.4} dz={0.15} cores={['#c7cdd2', '#aab1b7', '#8d959c']} />);
  els.push(<Caixa key="c" o={o} s={s} x0={0} y0={0} z0={1.6} dx={X} dy={Y} dz={Z - 1.6} cores={['#b9c0c6', '#d8dde1', '#b3bac0']} />);
  let k = 0;
  for (let cI = 0; cI < cols; cI++) for (let rI = 0; rI < rows && k < n; rI++, k++) {
    const c = Pt(o, s, 0.2 + passo * (cI + 0.5), rows === 1 ? Y / 2 : (rI ? 2.95 : 1.05), Z + 0.02);
    els.push(<Elip key={'q' + k} c={c} r={s * 0.78} plano="z" fill="#2e3236" stroke="#000" strokeWidth="0.6" />);
    els.push(<Elip key={'qf' + k} c={[c[0], c[1] - 1]} r={s * 0.55} plano="z" fill="none" stroke="url(#g-chama)" strokeWidth={s * 0.2} />);
    if (dupla) els.push(<Elip key={'qd' + k} c={[c[0], c[1] - 1]} r={s * 0.28} plano="z" fill="none" stroke="url(#g-chama)" strokeWidth={s * 0.16} />);
  }
  for (let i = 0; i <= cols; i++) {
    const x = 0.25 + i * ((X - 0.5) / cols);
    els.push(<line key={'gx' + i} x1={f1(Pt(o, s, x, 0.25, Z + 0.35)[0])} y1={f1(Pt(o, s, x, 0.25, Z + 0.35)[1])} x2={f1(Pt(o, s, x, Y - 0.25, Z + 0.35)[0])} y2={f1(Pt(o, s, x, Y - 0.25, Z + 0.35)[1])} stroke="#111" strokeWidth={s * 0.16} strokeLinecap="round" />);
  }
  for (let j = 0; j <= rows; j++) {
    const y = 0.25 + j * ((Y - 0.5) / rows);
    els.push(<line key={'gy' + j} x1={f1(Pt(o, s, 0.25, y, Z + 0.35)[0])} y1={f1(Pt(o, s, 0.25, y, Z + 0.35)[1])} x2={f1(Pt(o, s, X - 0.25, y, Z + 0.35)[0])} y2={f1(Pt(o, s, X - 0.25, y, Z + 0.35)[1])} stroke="#111" strokeWidth={s * 0.16} strokeLinecap="round" />);
  }
  els.push(<Face key="pn" o={o} s={s} pts={[[0.2, Y + 0.01, 2.0], [X - 0.2, Y + 0.01, 2.0], [X - 0.2, Y + 0.01, 2.9], [0.2, Y + 0.01, 2.9]]} fill="#a9b1b7" stroke="#6d757c" strokeWidth="0.5" />);
  for (let i = 0; i < n; i++) els.push(<Elip key={'b' + i} c={Pt(o, s, 0.5 + (X - 1) * (i + 0.5) / n, Y + 0.03, 2.45)} r={s * 0.24} plano="y" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.4" />);
  els.push(<Tubo key="dist" a={Pt(o, s, -0.3, Y + 0.4, 2.45)} b={Pt(o, s, X + 0.2, Y + 0.4, 2.45)} r={s * 0.22} mat="ferro" />);
  return <g>{els}</g>;
}

// bancada genérica de cozinha industrial (inox) sobre pés
function Bancada({ o, s, X, Y, Z }) {
  return (
    <>
      {[[0.2, 0.2], [X - 0.6, 0.2], [0.2, Y - 0.6], [X - 0.6, Y - 0.6]].map(([x, y], i) => <Caixa key={'p' + i} o={o} s={s} x0={x} y0={y} z0={0} dx={0.4} dy={0.4} dz={1.6} cores={['#c7cdd2', '#9aa2a9', '#7d858c']} />)}
      <Caixa o={o} s={s} x0={0} y0={0} z0={1.6} dx={X} dy={Y} dz={Z - 1.6} cores={['#b9c0c6', '#d8dde1', '#b3bac0']} />
    </>
  );
}
export function Chapa({ p, s }) {
  const X = 5.6, Y = 3.6, Z = 3.6, o = add(p, [s * 2.6, s * 1.6]);
  return (
    <g>
      <Bancada o={o} s={s} X={X} Y={Y} Z={Z} />
      <Face o={o} s={s} pts={[[0.3, 0.3, Z + 0.01], [X - 0.3, 0.3, Z + 0.01], [X - 0.3, Y - 0.3, Z + 0.01], [0.3, Y - 0.3, Z + 0.01]]} fill="#2b2f33" stroke="#000" strokeWidth="0.6" />
      {[1, 2, 3].map((i) => <Face key={i} o={o} s={s} pts={[[0.3 + i * 1.25, 0.4, Z + 0.02], [0.35 + i * 1.25, 0.4, Z + 0.02], [0.35 + i * 1.25, Y - 0.4, Z + 0.02], [0.3 + i * 1.25, Y - 0.4, Z + 0.02]]} fill="#4b5157" />)}
      {[1.2, 2.8, 4.4].map((x, i) => <Elip key={'b' + i} c={Pt(o, s, x, Y + 0.03, 2.5)} r={s * 0.24} plano="y" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.4" />)}
    </g>
  );
}
export function Fritadeira({ p, s }) {
  const X = 3.6, Y = 4.2, Z = 4.6, o = add(p, [s * 1.8, s * 1.6]);
  return (
    <g>
      <Bancada o={o} s={s} X={X} Y={Y} Z={Z} />
      <Face o={o} s={s} pts={[[0.4, 0.4, Z + 0.01], [X - 0.4, 0.4, Z + 0.01], [X - 0.4, Y - 0.6, Z + 0.01], [0.4, Y - 0.6, Z + 0.01]]} fill="#e0a72c" stroke="#7a5a10" strokeWidth="0.6" />
      {[0, 1].map((i) => <Face key={i} o={o} s={s} pts={[[0.6 + i * 1.4, 0.7, Z + 0.6], [1.7 + i * 1.4, 0.7, Z + 0.6], [1.7 + i * 1.4, Y - 1.0, Z + 0.6], [0.6 + i * 1.4, Y - 1.0, Z + 0.6]]} fill="none" stroke="#555" strokeWidth="1" />)}
      <Elip c={Pt(o, s, X / 2, Y + 0.03, 3.6)} r={s * 0.3} plano="y" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.4" />
    </g>
  );
}
export function Broiler({ p, s }) {
  const X = 5.0, Y = 3.4, Z = 3.8, o = add(p, [s * 2.4, s * 1.6]);
  return (
    <g>
      <Bancada o={o} s={s} X={X} Y={Y} Z={Z} />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <line key={i} x1={f1(Pt(o, s, 0.4 + i * 0.7, 0.3, Z + 0.2)[0])} y1={f1(Pt(o, s, 0.4 + i * 0.7, 0.3, Z + 0.2)[1])} x2={f1(Pt(o, s, 0.4 + i * 0.7, Y - 0.3, Z + 0.2)[0])} y2={f1(Pt(o, s, 0.4 + i * 0.7, Y - 0.3, Z + 0.2)[1])} stroke="#222" strokeWidth={s * 0.18} />)}
      <Face o={o} s={s} pts={[[0.3, Y + 0.02, 1.8], [X - 0.3, Y + 0.02, 1.8], [X - 0.3, Y + 0.02, 2.8], [0.3, Y + 0.02, 2.8]]} fill="url(#g-chama)" opacity="0.75" />
    </g>
  );
}
export function Polenteira({ p, s }) {
  const o = add(p, [s * 1.6, s * 1.4]);
  return (
    <g>
      <Bancada o={o} s={s} X={3.2} Y={3.2} Z={2.6} />
      <CilV c={Pt(o, s, 1.6, 1.6, 2.6)} r={s * 1.3} h={s * 2.6} mat="inox" />
      <Elip c={Pt(o, s, 1.6, 1.6, 5.25)} r={s * 1.1} plano="z" fill="#e8c35a" stroke="#7a5a10" strokeWidth="0.6" />
    </g>
  );
}
export function Cooktop({ p, s }) {
  const X = 5.4, Y = 4.0, o = add(p, [s * 2.4, s * 1.4]);
  return (
    <g>
      <Caixa o={o} s={s} x0={0} y0={0} z0={0} dx={X} dy={Y} dz={0.5} cores={['#1c1f22', '#2e3236', '#25292c']} />
      {[[1.4, 1.0], [4.0, 1.0], [1.4, 3.0], [4.0, 3.0]].map(([x, y], i) => <Elip key={i} c={Pt(o, s, x, y, 0.52)} r={s * 0.6} plano="z" fill="#3b4045" stroke="#000" strokeWidth="0.5" />)}
    </g>
  );
}

export function Aquecedor({ p, s }) {
  // aquecedor de passagem a gás, de parede (frente +Y), com chaminé
  const o = add(p, [s * 1.6, -s * 0.4]);
  const X = 3.0, Y = 1.5, Z = 5.4;
  const els = [];
  els.push(<Caixa key="c" o={o} s={s} x0={0} y0={0} z0={0} dx={X} dy={Y} dz={Z} cores={['#f2f4f6', '#ffffff', '#d9dee2']} />);
  els.push(<Face key="vis" o={o} s={s} pts={[[0.7, Y + 0.01, 2.6], [X - 0.7, Y + 0.01, 2.6], [X - 0.7, Y + 0.01, 3.5], [0.7, Y + 0.01, 3.5]]} fill="#1d2126" />);
  els.push(<Face key="led" o={o} s={s} pts={[[1.0, Y + 0.02, 2.85], [X - 1.0, Y + 0.02, 2.85], [X - 1.0, Y + 0.02, 3.25], [1.0, Y + 0.02, 3.25]]} fill="#39b8ff" />);
  els.push(<Elip key="k1" c={Pt(o, s, 0.9, Y + 0.02, 1.6)} r={s * 0.3} plano="y" fill="url(#gr-ferro)" stroke="#333" strokeWidth="0.4" />);
  els.push(<Elip key="k2" c={Pt(o, s, 2.1, Y + 0.02, 1.6)} r={s * 0.3} plano="y" fill="url(#gr-ferro)" stroke="#333" strokeWidth="0.4" />);
  els.push(<Face key="ch" o={o} s={s} pts={[[1.1, Y + 0.02, 0.4], [1.9, Y + 0.02, 0.4], [1.9, Y + 0.02, 0.9], [1.1, Y + 0.02, 0.9]]} fill="#e36a12" />);
  els.push(<CilV key="dut" c={Pt(o, s, X / 2, Y / 2, Z)} r={s * 0.55} h={s * 2.2} mat="inox" />);
  return <g>{els}</g>;
}

export function Queimador({ p, s }) {
  // queimador industrial tipo anel, com misturador
  const c = add(p, [s * 2.6, s * 0.9]);
  const els = [];
  els.push(<Tubo key="mx" a={p} b={add(c, [-s * 1.2, -s * 0.3])} r={s * 0.35} mat="ferro" />);
  els.push(<Elip key="a1" c={c} r={s * 1.9} plano="z" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.8" />);
  els.push(<Elip key="a2" c={add(c, [0, -s * 0.15])} r={s * 1.25} plano="z" fill="#f5f6f7" stroke="#000" strokeWidth="0.6" />);
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    const q = add(c, pj([Math.cos(t) * s * 1.58, Math.sin(t) * s * 1.58, s * 0.12]));
    els.push(<ellipse key={'f' + i} cx={f1(q[0])} cy={f1(q[1] - s * 0.35)} rx={f1(s * 0.16)} ry={f1(s * 0.45)} fill="url(#g-chama)" />);
  }
  return <g>{els}</g>;
}

export function Caldeira({ p, s }) {
  const b = add(p, [s * 2.4, s * 3.0]);
  const els = [];
  els.push(<CilV key="corpo" c={b} r={s * 2.0} h={s * 6.4} mat="vermelho" />);
  els.push(<Caixa key="pn" o={add(b, [s * 1.4, -s * 3.6])} s={s} x0={0} y0={0} z0={0} dx={0.4} dy={1.8} dz={1.3} cores={['#d9dde0', '#bfc5ca', '#9aa2a9']} />);
  els.push(<CilV key="cham" c={[b[0], b[1] - s * 6.4]} r={s * 0.55} h={s * 2.0} mat="inox" />);
  return <g>{els}</g>;
}

export function Forno({ p, s }) {
  const o = add(p, [s * 2.4, s * 1.5]);
  const X = 5.2, Y = 3.8, Z = 4.6;
  return (
    <g>
      <Caixa o={o} s={s} x0={0} y0={0} z0={0} dx={X} dy={Y} dz={Z} cores={['#c9cfd4', '#e3e7ea', '#b8bfc5']} />
      <Face o={o} s={s} pts={[[0.4, Y + 0.01, 0.5], [X - 0.4, Y + 0.01, 0.5], [X - 0.4, Y + 0.01, 3.5], [0.4, Y + 0.01, 3.5]]} fill="#d3d8dc" stroke="#7b8389" strokeWidth="0.6" />
      <Face o={o} s={s} pts={[[0.9, Y + 0.02, 1.0], [X - 0.9, Y + 0.02, 1.0], [X - 0.9, Y + 0.02, 2.9], [0.9, Y + 0.02, 2.9]]} fill="url(#g-vidro)" />
      <Face o={o} s={s} pts={[[0.6, Y + 0.04, 3.2], [X - 0.6, Y + 0.04, 3.2], [X - 0.6, Y + 0.04, 3.35], [0.6, Y + 0.04, 3.35]]} fill="#8d959c" />
      {[1.2, 2.6, 4.0].map((x, i) => <Elip key={i} c={Pt(o, s, x, Y + 0.03, 4.05)} r={s * 0.25} plano="y" fill="url(#gr-preto)" stroke="#000" strokeWidth="0.4" />)}
    </g>
  );
}

// equipamento criado na hora pelo consultor: caixa com o nome escrito
export function EquipGenerico({ p, s, nome }) {
  const o = add(p, [s * 2.4, s * 1.5]);
  const X = 5.6, Y = 3.4, Z = 4.0, txt = String(nome || 'Equipamento').slice(0, 18);
  const c = Pt(o, s, X / 2, Y / 2, Z + 1.2), fs = Math.max(8, s * 1.15), w = txt.length * fs * 0.58 + 8;
  return (
    <g>
      <Caixa o={o} s={s} x0={0} y0={0} z0={0} dx={X} dy={Y} dz={Z} cores={['#c7d2de', '#e4eaf0', '#aebccb']} />
      <rect x={c[0] - w / 2} y={c[1] - fs} width={w} height={fs * 1.4} rx={3} fill="#fff" stroke="#0f2747" strokeWidth="0.7" />
      <text x={c[0]} y={c[1] + fs * 0.1} textAnchor="middle" fontSize={fs} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#0f2747">{txt}</text>
    </g>
  );
}

export const APARELHOS = {
  fogao: { nome: 'Fogão residencial', C: Fogao },
  fogao_ind: { nome: 'Fogão industrial', C: FogaoIndustrial },
  cooktop: { nome: 'Cooktop residencial 4 bocas', C: Cooktop },
  chapa: { nome: 'Chapa', C: Chapa },
  broiler: { nome: 'Broiler', C: Broiler },
  fritadeira: { nome: 'Fritadeira', C: Fritadeira },
  polenteira: { nome: 'Polenteira 1 boca', C: Polenteira },
  forno: { nome: 'Forno de panificadora / industrial', C: Forno },
  aquecedor: { nome: 'Aquecedor de passagem 20 L', C: Aquecedor },
  queimador: { nome: 'Queimador industrial', C: Queimador },
  caldeira: { nome: 'Caldeira', C: Caldeira },
  outro: { nome: 'Outro equipamento', C: EquipGenerico },
};
// ponto de entrada do gás em cada equipamento (onde o flexível encaixa), na posição p do desenho
const ENT = { fogao: [2.4, 2.0, 0, 2.1, 3.6], cooktop: [2.4, 1.4, 0, 2.0, 0.3], chapa: [2.6, 1.6, 0, 1.8, 2.4], fritadeira: [1.8, 1.6, 0, 2.1, 3.0], broiler: [2.4, 1.6, 0, 1.7, 2.4], polenteira: [1.6, 1.4, 0, 1.6, 1.8], forno: [2.4, 1.5, 0, 1.9, 3.4], aquecedor: [1.6, -0.4, 1.5, 0.75, 0], queimador: [0, 0, 0, 0, 0], caldeira: [2.4, 3.0, -1.4, 0, 1.6], outro: [2.4, 1.5, 0, 1.7, 2.4] };
export function entradaAparelho(n, p, s) {
  let e = ENT[n.aparelho];
  if (n.aparelho === 'fogao_ind') { const k = Math.max(1, Math.min(12, (n.bocas || 4) | 0)), X = 0.4 + Math.ceil(k / 2) * 2.7, Y = k === 1 ? 2.4 : 4.0; e = [1.2 + X * 0.25, 1.8, 0, Y / 2, 3.0]; }
  if (!e) return p;
  return Pt(add(p, [s * e[0], s * e[1]]), s, e[2], e[3], e[4]);
}
// vazão de cada equipamento (kg/h) — planilha "Vazão dos equipamentos" Consigaz
export const VAZAO = { fogao: 0.6, cooktop: 0.6, chapa: 0.6, broiler: 0.6, fritadeira: 1.2, polenteira: 0.4, forno: 1.5, aquecedor: 1.5, queimador: 0, caldeira: 0 };
export const vazaoDe = (n) => (n.vazao != null && n.vazao !== '' ? ((v) => (isFinite(v) && v > 0 ? v : 0))(Number(String(n.vazao).replace(',', '.'))) : n.aparelho === 'fogao_ind' ? (n.bocas || 4) * (n.dupla ? 0.6 : 0.4) : VAZAO[n.aparelho] ?? 0);
export const nomeAparelho = (n) => (n.aparelho === 'fogao_ind' ? `Fogão industrial ${n.bocas || 4} boca${(n.bocas || 4) > 1 ? 's' : ''} ${n.dupla ? 'dupla' : 'simples'}` : n.aparelho === 'outro' ? n.apNome || 'Equipamento' : APARELHOS[n.aparelho]?.nome || '');
// Tomada de abastecimento de 1" (fase líquida): tê, tripartida, manômetro, alívio e válvula de enchimento com tampa amarela
export function TomadaAbast({ p, s, d = [1, 0, 0], naPonta = false }) {
  // como na foto: tê + manômetro · válvula esfera (cabo azul) · tê + válvula de alívio · cotovelo para cima · válvula de enchimento com tampa amarela
  const r = s * 0.14;
  const up = pj([0, 0, 1]), u = pj(d);
  const o = naPonta ? 0 : -2;
  const P = (a, z) => [p[0] + u[0] * (a + o) * s + up[0] * z * s, p[1] + u[1] * (a + o) * s + up[1] * z * s];
  const ponto = (a, z) => P(a, z);
  const nip = (a1, a2) => <Tubo a={P(a1, 0)} b={P(a2, 0)} r={r} mat="t_aco" />;
  const g = P(0.5, 0);
  return (
    <g>
      {nip(0, 3.8)}
      {/* 1) tê com manômetro */}
      <Te p={P(0.5, 0)} dm={d} db={[0, 0, 1]} r={r} mat="laranja" />
      <Tubo a={P(0.5, 0.2)} b={P(0.5, 0.7)} r={r * 0.45} mat="latao" />
      <circle cx={f1(ponto(0.5, 0.98)[0])} cy={f1(ponto(0.5, 0.98)[1])} r={f1(s * 0.3)} fill="#fff" stroke="#1f2937" strokeWidth={f1(Math.max(1.2, s * 0.06))} />
      <line x1={f1(ponto(0.5, 0.98)[0])} y1={f1(ponto(0.5, 0.98)[1])} x2={f1(ponto(0.5, 0.98)[0] + s * 0.17)} y2={f1(ponto(0.5, 0.98)[1] - s * 0.12)} stroke="#c40d16" strokeWidth={f1(Math.max(1, s * 0.04))} strokeLinecap="round" />
      <circle cx={f1(ponto(0.5, 0.98)[0])} cy={f1(ponto(0.5, 0.98)[1])} r={f1(s * 0.035)} fill="#1f2937" />
      {/* 2) válvula esfera tripartida, cabo azul */}
      <Valvula p={P(1.6, 0)} d={d} r={r * 1.05} punho="azul" />
      {/* 3) tê com válvula de alívio (latão) */}
      <Te p={P(2.65, 0)} dm={d} db={[0, 0, 1]} r={r} mat="laranja" />
      <CilV c={P(2.65, 0.28)} r={r * 1.05} h={s * 0.32} mat="latao" />
      <CilV c={P(2.65, 0.6)} r={r * 0.75} h={s * 0.14} mat="latao" />
      {/* 4) cotovelo para cima + válvula de enchimento com tampa amarela */}
      <Cotovelo p={P(3.8, 0)} d1={d.map((v) => -v)} d2={[0, 0, 1]} r={r} mat="laranja" raio={1.6} />
      <Tubo a={P(3.8, 0.3)} b={P(3.8, 0.62)} r={r} mat="t_aco" />
      <CilV c={P(3.8, 0.62)} r={r * 1.35} h={s * 0.3} mat="latao" />
      <CilV c={P(3.8, 0.92)} r={r * 1.75} h={s * 0.22} mat="amarelo" />
      {void g}
    </g>
  );
}
export const EQUIPAMENTOS = {
  regulador: { nome: 'Regulador', C: Regulador },
  medidor: { nome: 'Quadro de medição (medidor)', C: QuadroMedidor },
  abrigo: { nome: 'Abrigo de medidor', C: Abrigo },
  cilindro: { nome: 'Cilindro P45', C: Cilindro },
  tanque: { nome: 'Tanque estacionário', C: Tanque },
  tomada: { nome: 'Tomada de abastecimento (rede líquida)', C: TomadaAbast },
};

// ------------------------------- RECIPIENTES -------------------------------
// Medidas aproximadas (m) — ajustar com os projetos padrão da Consigaz
export const TANQUES = {
  // medidas dos projetos padrão Consigaz (folha 2 – detalhe do tanque)
  B100: { nome: 'B100', D: 0.62, L: 1.15, so: 'v', vao: 0.6, prof: 0.85, mod: 6 },
  B190: { nome: 'B190', D: 0.765, L: 1.365, so: 'v', vao: 1.0, prof: 1.25, mod: 4, um: 1.2, dois: 2.0 },
  B500: { nome: 'B500', D: 0.94, L: 2.0, Dh: 0.94, Lh: 2.0, sap: 1.2 },
  B1000: { nome: 'B1000', D: 1.0, L: 3.2, Dh: 1.0, Lh: 2.6, sap: 1.6 },
  B2000: { nome: 'B2000', D: 1.3, L: 4.13, Dh: 1.3, Lh: 3.7, sap: 2.0 },
  B4000: { nome: 'B4000', D: 1.3, L: 7.1, Dh: 1.3, Lh: 6.7, sap: 4.0 },
};

// desenha um recipiente com base centrada em c (tela); k = px por metro
export function Recipiente({ c, k, tipo = 'B190', orient = 'h', eixo = 'x', semSapata = false, tampa = 0 }) {
  let t = TANQUES[tipo === 'P190' ? 'B190' : tipo] || TANQUES.B190;
  if (t.soVert) orient = 'v';
  if (orient !== 'v' && t.Dh) t = { ...t, D: t.Dh, L: t.Lh };
  const R = (t.D / 2) * k;
  const at = (x, y, z) => { const q = pj([x * k, y * k, z * k]); return [c[0] + q[0], c[1] + q[1]]; };
  if (t.so === 'v') {
    const base = at(0, 0, 0), H = t.L * k;
    return (
      <g>
        <CilV c={base} r={R} h={H * 0.86} mat="inox" topo={false} />
        <ellipse cx={f1(base[0])} cy={f1(base[1] - H * 0.86)} rx={f1(1.2247 * R)} ry={f1(0.7071 * R + R * 0.45)} fill="url(#gr-inox)" stroke={MAT.inox[0]} strokeWidth="0.8" />
        <CilV c={[base[0], base[1] - H * 0.9]} r={R * 0.55} h={H * 0.12} mat="ferro" />
        <CilV c={[base[0], base[1] - H * 0.98]} r={R * 0.16} h={H * 0.05} mat="latao" />
        <CilV c={base} r={R * 1.02} h={H * 0.05} mat="ferro" />
      </g>
    );
  }
  if (orient === 'v') {
    const H = t.L * k;
    const leg = 0.25 * k;
    const b = at(0, 0, 0);
    return (
      <g>
        {[[-0.32, -0.32], [0.32, -0.32], [0.32, 0.32], [-0.32, 0.32]].map(([x, y], i) => <Tubo key={i} a={at(x * t.D, y * t.D, 0)} b={at(x * t.D * 0.8, y * t.D * 0.8, 0.42)} r={0.045 * k} mat="ferro" pontas="butt" />)}
        <Tubo a={[b[0], b[1] - leg - R]} b={[b[0], b[1] - leg - H + R]} r={R} mat="branco" pontas="round" />
        <LogoConsigaz x={b[0] + R * 0.25} y={b[1] - leg - H * 0.5} tam={Math.min(R * 0.5, H * 0.075)} u={[0, -1]} />
        <CilV c={[b[0], b[1] - leg - H - 0.02 * k]} r={0.14 * k} h={0.16 * k} mat="latao" />
      </g>
    );
  }
  // horizontal sobre 2 sapatas de concreto (400 x 1000 x 400), ao longo do eixo X (ou Y)
  const z = t.D / 2 + (semSapata ? 0 : 0.4);
  const ey = eixo === 'y';
  if (semSapata) {
    // tanque enterrado/aterrado: sem sapatas; tampa da caixa de válvulas no nível do solo (tampa = altura do topo do tanque até o solo)
    const A2 = (u, v, w) => (ey ? at(v, u, w) : at(u, v, w));
    const a2 = A2(-t.L / 2 + t.D / 2, 0, z), b2 = A2(t.L / 2 - t.D / 2, 0, z);
    return (
      <g>
        <Tubo a={a2} b={b2} r={R} mat="branco" pontas="round" />
        <CilV c={A2(0, 0, t.D)} r={0.12 * k} h={Math.max(0.16, tampa) * k} mat="ferro" />
        {tampa > 0 && <CilV c={A2(0, 0, t.D + tampa)} r={0.32 * k} h={0.06 * k} mat="ferro" />}
      </g>
    );
  }
  const A = (u, v, w) => (ey ? at(v, u, w) : at(u, v, w));
  const a = A(-t.L / 2 + t.D / 2, 0, z), b = A(t.L / 2 - t.D / 2, 0, z);
  const sap = (t.sap || t.L * 0.55) / 2;
  const cs = ['#d6d3cb', '#bdb9b0', '#a19d94'];
  const ux = [b[0] - a[0], b[1] - a[1]], uL = Math.hypot(...ux) || 1;
  return (
    <g>
      {[-sap, sap].map((x, i) => (ey
        ? <Caixa key={i} o={c} s={k} y0={x - 0.2} x0={-0.5} z0={0} dy={0.4} dx={1.0} dz={0.4} cores={cs} />
        : <Caixa key={i} o={c} s={k} x0={x - 0.2} y0={-0.5} z0={0} dx={0.4} dy={1.0} dz={0.4} cores={cs} />))}
      {[-sap, sap].map((x, i) => <Tubo key={'p' + i} a={A(x, 0, 0.4)} b={A(x, 0, z - t.D * 0.35)} r={0.06 * k} mat="ferro" pontas="butt" />)}
      <Tubo a={a} b={b} r={R} mat="branco" pontas="round" />
      <LogoConsigaz x={(a[0] + b[0]) / 2 + (ey ? -R * 0.55 : R * 0.55)} y={(a[1] + b[1]) / 2 + R * 0.15} tam={Math.min(R * 0.55, uL * 0.11)} u={[ux[0] / uL, ux[1] / uL]} />
      <CilV c={A(0, 0, t.D + 0.4)} r={0.14 * k} h={0.16 * k} mat="latao" />
    </g>
  );
}

// Logo CONSIGAZ (chama vermelha + texto azul) desenhada no plano do tanque: u = direção do texto na tela
export function LogoConsigaz({ x, y, tam, u = [1, 0] }) {
  if (!(tam > 3)) return null;
  const m = `matrix(${f1(u[0] * 1000) / 1000} ${f1(u[1] * 1000) / 1000} 0 1 ${f1(x)} ${f1(y)})`;
  const vert = Math.abs(u[0]) < 0.2;
  const tr = vert ? `translate(${f1(x)} ${f1(y)}) rotate(-90)` : m;
  return (
    <g transform={tr}>
      <path d={`M${f1(-tam * 3.05)} ${f1(tam * 0.32)}c${f1(-tam * 0.42)} ${f1(-tam * 0.3)} ${f1(-tam * 0.32)} ${f1(-tam * 0.78)} ${f1(tam * 0.05)} ${f1(-tam * 1.05)}c${f1(-tam * 0.05)} ${f1(tam * 0.32)} ${f1(tam * 0.2)} ${f1(tam * 0.42)} ${f1(tam * 0.3)} ${f1(tam * 0.62)}c${f1(tam * 0.12)} ${f1(tam * 0.25)} 0 ${f1(tam * 0.5)} ${f1(-tam * 0.35)} ${f1(tam * 0.43)}z`} fill="#e30613" />
      <text x={f1(-tam * 2.55)} y={f1(tam * 0.36)} fontSize={f1(tam)} fontWeight="900" fontStyle="italic" fontFamily="Arial Black, Arial, sans-serif" fill="#1d3f9a" letterSpacing={f1(tam * 0.02)}>CONSIGAZ</text>
    </g>
  );
}

// Cavalete pit stop (abastecimento a distância): gabinete metálico com bomba
export function PitStop({ c, k }) {
  return (
    <g>
      <Caixa o={c} s={k} x0={-0.3} y0={-0.25} z0={0} dx={0.6} dy={0.5} dz={1.1} cores={['#e9edf0', '#c9d1d7', '#a9b3bb']} />
      <Face o={c} s={k} pts={[[-0.22, 0.251, 0.15], [0.22, 0.251, 0.15], [0.22, 0.251, 1.0], [-0.22, 0.251, 1.0]]} fill="#dfe5ea" stroke="#5d6a74" strokeWidth="0.7" />
      <Face o={c} s={k} pts={[[-0.12, 0.252, 0.7], [0.12, 0.252, 0.7], [0.12, 0.252, 0.82], [-0.12, 0.252, 0.82]]} fill="#e30613" />
    </g>
  );
}

export function Filtro({ p, d, r }) {
  const L = r * 3.2;
  const a = add(p, mul(pj(d), -L)), b = add(p, mul(pj(d), L));
  const perna = d.map((v, i) => v * 0.55 + (i === 2 ? -0.83 : 0));
  const pe = add(p, mul(pj(perna), r * 4.4));
  return (
    <g>
      <Tubo a={add(p, mul(pj(d), r * 0.4))} b={pe} r={r * 1.15} mat="ferro" pontas="butt" />
      <Anel p={pe} d={perna} r={r * 1.45} mat="ferro" larg={r * 1.0} />
      <Tubo a={a} b={b} r={r * 1.35} mat="ferro" pontas="butt" />
      <Anel p={a} d={d} r={r * 1.7} mat="ferro" larg={r * 1.2} />
      <Anel p={b} d={d} r={r * 1.7} mat="ferro" larg={r * 1.2} />
    </g>
  );
}

// Vaporizador (gabinete com aletas). c = canto base (tela), k = px/m, eixo da frente
export function Vaporizador({ c, k }) {
  const X = 0.6, Y = 0.5, Z = 1.25;
  const els = [];
  els.push(<Caixa key="b" o={c} s={k} x0={-X / 2} y0={-Y / 2} z0={0} dx={X} dy={Y} dz={0.12} cores={['#7b838b', '#5c646c', '#454c53']} />);
  els.push(<Caixa key="c" o={c} s={k} x0={-X / 2} y0={-Y / 2} z0={0.12} dx={X} dy={Y} dz={Z} cores={['#e9eef2', '#d4dce2', '#b5c0c8']} />);
  for (let i = 0; i < 7; i++) {
    const x = -X / 2 + 0.07 + i * ((X - 0.14) / 6);
    els.push(<Face key={'a' + i} o={c} s={k} pts={[[x - 0.012, Y / 2 + 0.005, 0.25], [x + 0.012, Y / 2 + 0.005, 0.25], [x + 0.012, Y / 2 + 0.005, 0.95], [x - 0.012, Y / 2 + 0.005, 0.95]]} fill="#8b97a1" />);
  }
  els.push(<Face key="pn" o={c} s={k} pts={[[-X / 2 + 0.08, Y / 2 + 0.006, 1.02], [X / 2 - 0.08, Y / 2 + 0.006, 1.02], [X / 2 - 0.08, Y / 2 + 0.006, 1.27], [-X / 2 + 0.08, Y / 2 + 0.006, 1.27]]} fill="#1d2329" />);
  els.push(<Face key="ld" o={c} s={k} pts={[[-X / 2 + 0.13, Y / 2 + 0.008, 1.12], [-0.02, Y / 2 + 0.008, 1.12], [-0.02, Y / 2 + 0.008, 1.2], [-X / 2 + 0.13, Y / 2 + 0.008, 1.2]]} fill="#3bd16f" />);
  els.push(<Face key="ld2" o={c} s={k} pts={[[0.04, Y / 2 + 0.008, 1.12], [0.1, Y / 2 + 0.008, 1.12], [0.1, Y / 2 + 0.008, 1.2], [0.04, Y / 2 + 0.008, 1.2]]} fill="#e30613" />);
  return <g>{els}</g>;
}

// Pigtail (mangueira vermelha) entre a válvula do cilindro (a) e o tê do coletor (b), com laço
export function Pigtail({ a, b, r }) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const m = [a[0] + dx * 0.5, a[1] + dy * 0.5];
  const lw = Math.max(14, Math.abs(dy) * 0.35);
  const d = `M${f1(a[0])} ${f1(a[1])}C${f1(a[0])} ${f1(a[1] - lw)} ${f1(m[0] + lw * 1.4)} ${f1(m[1] - lw * 0.2)} ${f1(m[0] + lw * 0.9)} ${f1(m[1] + lw * 0.5)}S${f1(m[0] - lw * 0.6)} ${f1(m[1] + lw * 0.2)} ${f1(m[0])} ${f1(m[1] - lw * 0.3)}S${f1(b[0])} ${f1(b[1] + lw * 0.6)} ${f1(b[0])} ${f1(b[1])}`;
  const W = 1.2247 * r;
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke="#5a0006" strokeWidth={f1(2 * W + 1.2)} />
      <path d={d} stroke="#d4111c" strokeWidth={f1(2 * W)} />
      <path d={d} stroke="#ff7b80" strokeWidth={f1(Math.max(0.6, W * 0.45))} transform="translate(-0.6 -0.6)" opacity="0.8" />
    </g>
  );
}

// Manômetro com haste (p = ponto na tubulação), mostrador virado para a frente (+Y)
export function Manometro({ p, s }) {
  const topo = [p[0], p[1] - s * 1.6];
  const W = 1.2247 * s * 0.75;
  return (
    <g>
      <Tubo a={p} b={topo} r={s * 0.14} mat="latao" pontas="butt" />
      <ellipse cx={f1(topo[0])} cy={f1(topo[1] - W * 0.75)} rx={f1(W)} ry={f1(W * 1.05)} transform={`rotate(60 ${f1(topo[0])} ${f1(topo[1] - W * 0.75)})`} fill="#fff" stroke="#c40d16" strokeWidth={f1(Math.max(1, s * 0.16))} />
      <line x1={f1(topo[0])} y1={f1(topo[1] - W * 0.75)} x2={f1(topo[0] + W * 0.45)} y2={f1(topo[1] - W * 1.2)} stroke="#111" strokeWidth="0.8" />
    </g>
  );
}

// Suporte cantoneira (azul) da parede até o tubo; p = ponto no tubo, dp = vetor de tela até a parede
export function Cantoneira({ p, parede, s }) {
  return (
    <g>
      <line x1={f1(p[0])} y1={f1(p[1] + s * 0.4)} x2={f1(parede[0])} y2={f1(parede[1] + s * 0.4)} stroke="#123fc0" strokeWidth={f1(s * 0.5)} />
      <line x1={f1(parede[0])} y1={f1(parede[1] - s * 0.6)} x2={f1(parede[0])} y2={f1(parede[1] + s * 1.6)} stroke="#123fc0" strokeWidth={f1(s * 0.55)} />
    </g>
  );
}

export function Extintor({ c, k }) {
  const r = 0.09 * k, h = 0.55 * k;
  return (
    <g>
      <CilV c={c} r={r} h={h} mat="vermelho" topo={false} />
      <ellipse cx={f1(c[0])} cy={f1(c[1] - h)} rx={f1(1.2247 * r)} ry={f1(0.7071 * r + r * 0.4)} fill="url(#gr-vermelho)" stroke={MAT.vermelho[0]} strokeWidth="0.6" />
      <CilV c={[c[0], c[1] - h - r * 0.4]} r={r * 0.35} h={r * 0.8} mat="preto" />
      <path d={`M${f1(c[0])} ${f1(c[1] - h - r)}c${f1(r * 1.6)} ${f1(-r * 0.4)} ${f1(r * 1.8)} ${f1(r * 1.2)} ${f1(r * 1.1)} ${f1(r * 2.4)}`} fill="none" stroke="#111" strokeWidth={f1(Math.max(0.8, r * 0.25))} />
    </g>
  );
}

// Filtro P90 (vaso vertical) e conjunto by-pass
export function FiltroVaso({ c, k }) {
  const r = 0.2 * k, h = 0.85 * k;
  return (
    <g>
      {[-0.12, 0.12].map((x, i) => { const q = pj([x * k, 0, 0]); return <Tubo key={i} a={[c[0] + q[0], c[1] + q[1]]} b={[c[0] + q[0], c[1] + q[1] - 0.25 * k]} r={0.03 * k} mat="ferro" pontas="butt" />; })}
      <CilV c={[c[0], c[1] - 0.25 * k]} r={r} h={h} mat="azul" topo={false} />
      <ellipse cx={f1(c[0])} cy={f1(c[1] - 0.25 * k - h)} rx={f1(1.2247 * r)} ry={f1(0.7071 * r + r * 0.45)} fill="url(#gr-azul)" stroke={MAT.azul[0]} strokeWidth="0.7" />
      <CilV c={[c[0], c[1] - 0.25 * k - h - r * 0.4]} r={r * 0.25} h={0.08 * k} mat="latao" />
    </g>
  );
}
// Bloqueador de líquido: vaso pequeno (cinza) com boia, entrada/saída laterais e dreno no fundo
export function Bloqueador({ c, k }) {
  const r = 0.13 * k, h = 0.55 * k;
  const b = [c[0], c[1] - 0.35 * k];
  return (
    <g>
      <Tubo a={c} b={b} r={0.025 * k} mat="ferro" pontas="butt" />
      <CilV c={b} r={r} h={h} mat="grafite" topo={false} />
      <ellipse cx={f1(b[0])} cy={f1(b[1] - h)} rx={f1(1.2247 * r)} ry={f1(0.7071 * r + r * 0.45)} fill="url(#gr-grafite)" stroke={MAT.grafite[0]} strokeWidth="0.7" />
      <CilV c={[b[0], b[1] - h - r * 0.35]} r={r * 0.45} h={0.07 * k} mat="vermelho" />
      <Face o={b} s={k} pts={[[-0.09, 0.131, 0.18], [0.09, 0.131, 0.18], [0.09, 0.131, 0.3], [-0.09, 0.131, 0.3]]} fill="#f3f4f6" stroke="#374151" strokeWidth="0.5" />
    </g>
  );
}
export function ByPass({ c, k, d = [1, 0, 0] }) {
  const r = Math.max(1.6, 0.03 * k);
  const up = [0, 0, 1];
  const P = (u, z) => { const q = pj([d[0] * u * k, d[1] * u * k, z * k]); return [c[0] + q[0], c[1] + q[1]]; };
  return (
    <g>
      <Tubo a={P(-0.4, 0.6)} b={P(0.4, 0.6)} r={r} mat="ferro" />
      <Tubo a={P(-0.4, 0.95)} b={P(0.4, 0.95)} r={r} mat="ferro" />
      <Tubo a={P(-0.4, 0.6)} b={P(-0.4, 0.95)} r={r} mat="ferro" />
      <Tubo a={P(0.4, 0.6)} b={P(0.4, 0.95)} r={r} mat="ferro" />
      <Valvula p={P(0, 0.95)} d={d} r={r} tipo="borboleta" />
      <Valvula p={P(-0.22, 0.6)} d={d} r={r} />
      <Valvula p={P(0.22, 0.6)} d={d} r={r} />
      {void up}
    </g>
  );
}
