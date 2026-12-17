// Central de GLP em 3D, escala real (metros), montada pelo kit escolhido (mesmo layout do isométrico).
// Eixos: Y para cima, piso em XZ. Pegada da central em x ∈ [-RW/2, RW/2], z ∈ [-RD, 0] (frente em z = 0).
// Tapete de calibração na frente: x ∈ [-RW/2, RW/2], z ∈ [0, 1] com 4 marcadores ciano nos cantos.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { LOGO_CONSIGAZ } from './logo.js';
import { layoutCentral, normCentral } from './Sheet.jsx';
import { sugerirCentral } from './calculos.js';

export const TAPETE = 1.0; // profundidade do tapete de calibração (m)
const VAP_NAT = { B100: 2.5, B190: 4, B500: 7, B1000: 11, B2000: 22, B4000: 44 };

export const kitSugerido = (kgh) => {
  const s = sugerirCentral(Math.max(0.01, kgh || 0));
  return { tanque: s.tanque, qtd: s.qtd, orient: s.orient, vap: s.vap || 0, vapCap: s.vapCap || 250, filtro: !!s.filtro, bloqueador: !!s.bloqueador, regulagem: s.regulagem || 'A', laterais: 'alvenaria' };
};

// dados da central a partir do kit: pegada, altura, capacidade, nome
export function cenDoKit(kit) {
  const c = normCentral(kit), L = layoutCentral({ ...kit, w: 0, d: 0, rot: 0 });
  const tt = L.tt || L.t;
  const hTanque = L.abrigo ? 0 : L.horiz ? tt.D + 0.4 : tt.L + 0.3;
  const h = L.abrigo ? 2.1 : Math.max(L.h || 1.8, L.casa ? L.hCasa : 0, hTanque);
  const capNat = (VAP_NAT[c.tanque] || 4) * c.qtd, capVap = c.vap > 0 ? c.vap * (c.vapCap || 0) : 0;
  const nome = `${c.qtd}×${c.tanque}${!L.abrigo ? (L.horiz ? ' horizontal' : ' vertical') : ''}${c.vap > 0 ? ` + ${c.vap} vaporizador${c.vap > 1 ? 'es' : ''} ${c.vapCap} kg/h` : ''}${c.filtro ? ' + filtro' : ''}`;
  return { id: JSON.stringify([c.tanque, c.qtd, c.orient, c.arranjo, c.vap, c.vapCap, c.filtro, c.laterais]), nome, tanque: c.tanque, qtd: c.qtd, w: L.RW, d: L.RD, h, cap: Math.max(capNat, capVap), L, abrigo: !!L.abrigo, kit: c };
}

const carregar = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });

function retArred(hw, hd, r, cz, n = 10) {
  const s = new THREE.Shape(), cs = [[hw, cz + hd, 0], [-hw, cz + hd, 90], [-hw, cz - hd, 180], [hw, cz - hd, 270]];
  let first = true;
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); if (first) { s.moveTo(x, -y); first = false; } else s.lineTo(x, -y); }
  return s;
}

export async function cenaCentral(cen) {
  const L = cen.L, g = new THREE.Group();
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...o });
  const caixa = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  const RW = cen.w, RD = cen.d, hw = RW / 2, hd = RD / 2;
  const X = (x) => x - hw, Z = (y) => y - RD; // layout (y = 0 no fundo) → cena

  // zonas no piso
  const zona = (r, cor, op, y) => {
    const s = retArred(hw, hd, r, -hd); s.holes.push(retArred(hw, hd, Math.max(0.01, r - 0.06), -hd));
    const mf = new THREE.Mesh(new THREE.ShapeGeometry(retArred(hw, hd, r, -hd), 4), mat(cor, { transparent: true, opacity: op, depthWrite: false }));
    const ml = new THREE.Mesh(new THREE.ShapeGeometry(s, 4), mat(cor, { emissive: new THREE.Color(cor), emissiveIntensity: 0.6 }));
    for (const m of [mf, ml]) { m.rotation.x = -Math.PI / 2; m.position.y = y; g.add(m); }
  };
  zona(3, '#ef4444', 0.16, 0.004);
  zona(1.5, '#f59e0b', 0.22, 0.008);

  const conc = mat('#d9d5cc'), metal = mat('#6b7280', { metalness: 0.6, roughness: 0.4 }), tela = mat('#94a3b8', { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
  // cerca de tela entre dois pontos (postes a cada ~2 m, tela translúcida, travessas)
  const cerca = (x0, z0, x1, z1, h) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0), n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) caixa(0.06, h, 0.06, metal, x0 + ((x1 - x0) * i) / n, h / 2, z0 + ((z1 - z0) * i) / n);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, h - 0.1), tela); p.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); p.rotation.y = -ang; g.add(p);
    for (const y of [0.1, h - 0.03]) { const b = caixa(len, 0.04, 0.04, metal, (x0 + x1) / 2, y, (z0 + z1) / 2); b.rotation.y = -ang; }
  };

  // logo Consigaz
  const logo = await carregar(LOGO_CONSIGAZ);
  let texLogo = null;
  if (logo) { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 256); const lw = 900, lh = (lw * logo.naturalHeight) / logo.naturalWidth; x.drawImage(logo, 62, 128 - lh / 2, lw, lh); texLogo = new THREE.CanvasTexture(c); texLogo.colorSpace = THREE.SRGBColorSpace; }
  const branco = mat('#f4f6f8', { roughness: 0.35, metalness: 0.15 }), escuro = mat('#334155'), vermelho = mat('#e30613');
  const matLogo = texLogo ? new THREE.MeshStandardMaterial({ map: texLogo, roughness: 0.4 }) : null;

  // recipiente vertical (base em y = 0)
  const tanqueV = (x, z, D, H, pe = 0.1) => {
    const r = D / 2, add = (geo, m, y, sy = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.y = sy; g.add(o); return o; };
    add(new THREE.CylinderGeometry(r * 0.92, r * 0.92, pe, 32), escuro, pe / 2);
    const tampa = r * 0.42, hc = H - pe - tampa * 2;
    add(new THREE.CylinderGeometry(r, r, hc, 40), branco, pe + tampa + hc / 2);
    add(new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), branco, pe + tampa + hc, 0.42);
    add(new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), branco, pe + tampa, 0.42);
    add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, Math.min(0.22, D * 0.28), 28, 1, true), mat('#cfd6dd', { side: THREE.DoubleSide, metalness: 0.4 }), pe + tampa * 2 + hc + 0.05);
    add(new THREE.CylinderGeometry(r + 0.003, r + 0.003, 0.035, 40, 1, true), vermelho, pe + tampa + hc * 0.22);
    if (matLogo) add(new THREE.CylinderGeometry(r + 0.004, r + 0.004, r * 0.5, 32, 1, true, -0.75, 1.5), matLogo, pe + tampa + hc * 0.6);
  };
  // recipiente horizontal ao longo de X sobre 2 sapatas
  const tanqueH = (x, z, D, Lt) => {
    const r = D / 2, yc = 0.35 + r, hc = Lt - D * 0.84;
    const corpo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, hc, 40), branco); corpo.rotation.z = Math.PI / 2; corpo.position.set(x, yc, z); g.add(corpo);
    for (const s of [-1, 1]) { const tp = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), branco); tp.scale.set(0.42, 1, 1); tp.position.set(x + (s * hc) / 2, yc, z); g.add(tp); caixa(0.25, 0.35 + r * 0.4, D * 0.85, conc, x + s * hc * 0.32, (0.35 + r * 0.4) / 2, z); }
    const faixa = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.05, 40, 1, true), vermelho); faixa.rotation.z = Math.PI / 2; faixa.position.set(x - hc * 0.3, yc, z); g.add(faixa);
    if (matLogo) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.005, r + 0.005, Math.min(hc * 0.5, D * 1.6), 32, 1, true, Math.PI / 2 - 0.5, 1.0), matLogo); lg.rotation.z = Math.PI / 2; lg.position.set(x, yc, z); g.add(lg); }
    caixa(0.3, 0.12, 0.3, mat('#cfd6dd', { metalness: 0.4 }), x, yc + r + 0.05, z);
  };

  if (L.abrigo) {
    // abrigo de alvenaria (B100/B190): fundo, laterais, divisórias de módulo, laje e frente em tela
    const h = cen.h, t = L.t;
    caixa(RW, 0.04, RD, mat('#bfc3c9'), 0, 0.02, -hd);
    caixa(RW, h, 0.15, conc, 0, h / 2, -RD + 0.075);
    const lat = (cen.kit.laterais || 'alvenaria') === 'abertas';
    if (lat) { cerca(-hw, -RD, -hw, 0, h - 0.1); cerca(hw, -RD, hw, 0, h - 0.1); }
    else { caixa(0.15, h, RD, conc, -hw + 0.075, h / 2, -hd); caixa(0.15, h, RD, conc, hw - 0.075, h / 2, -hd); }
    (L.modulos || []).slice(0, -1).forEach(([, x1]) => caixa(0.15, h, RD, conc, X(x1 + 0.075), h / 2, -hd));
    caixa(RW, 0.1, RD, mat('#a8a29e'), 0, h - 0.05, -hd);
    caixa(RW - 0.3, 0.05, 0.05, metal, 0, h - 0.13, -0.03); caixa(RW - 0.3, 0.05, 0.05, metal, 0, 0.08, -0.03);
    for (let x = -hw + 0.3; x < hw - 0.2; x += 0.3) caixa(0.012, h - 0.2, 0.012, metal, x, h / 2, -0.03);
    for (const [x, y] of L.cil) tanqueV(X(x), Z(y), t.D, t.L);
  } else {
    // estacionários: base de concreto, tela de proteção, casa de equipamentos (vaporizador/filtro)
    const tt = L.tt || L.t, FW = L.FW, FD = L.FD;
    caixa(RW, 0.1, RD, mat('#c7c9cc'), 0, 0.05, -hd);
    const ht = L.h || 1.8;
    cerca(-hw, -RD, hw, -RD, ht); cerca(-hw, -RD, -hw, Z(FD), ht); cerca(hw, -RD, hw, Z(FD), ht); if (!L.casa) cerca(-hw, 0, hw, 0, ht);
    for (const [x, y] of L.tanques) L.horiz ? tanqueH(X(x), Z(y), tt.D, tt.L) : tanqueV(X(x), Z(y), tt.D, tt.L, 0.3);
    if (L.casa) {
      // casa de equipamentos: fundo e laterais em alvenaria, frente em tela com portão, cobertura translúcida
      const hc = L.hCasa || 2.5, zc0 = Z(FD), zc1 = 0, zm = (zc0 + zc1) / 2, kit = cen.kit;
      caixa(RW, hc, 0.15, conc, 0, hc / 2, zc0 + 0.075);
      caixa(0.15, hc, L.casa, conc, -hw + 0.075, hc / 2, zm); caixa(0.15, hc, L.casa, conc, hw - 0.075, hc / 2, zm);
      caixa(RW, 0.08, L.casa, mat('#94a3b8', { transparent: true, opacity: 0.32, depthWrite: false }), 0, hc - 0.04, zm);
      cerca(-hw, -0.02, hw, -0.02, hc - 0.1);
      caixa(1.0, 2.1, 0.04, mat('#64748b', { metalness: 0.5, transparent: true, opacity: 0.55 }), hw - 0.75, 1.05, 0.0); // portão
      caixa(RW - 0.3, 0.05, L.casa - 0.2, mat('#cbd5e1'), 0, 0.125, zm); // piso
      // equipamentos na ordem do gás: vaporizador(es) → filtro → bloqueador, com tubulação amarela
      const amar = mat('#eab308', { metalness: 0.3, roughness: 0.5 }), cinza = mat('#d1d5db', { metalness: 0.45, roughness: 0.35 }), escuroE = mat('#475569', { metalness: 0.4 });
      const zE = zc0 + 0.55, itens = [];
      const nv = kit.vap || 0;
      for (let i = 0; i < nv; i++) itens.push('vap');
      if (kit.filtro) itens.push('filtro');
      if (kit.bloqueador) itens.push('bloq');
      const passo = Math.min(0.85, (RW - 0.6) / Math.max(1, itens.length)), x0 = -hw + 0.45;
      const cil = (r, h, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), m); o.position.set(x, y, z); g.add(o); return o; };
      itens.forEach((t, i) => {
        const x = x0 + passo * i + passo / 2;
        if (t === 'vap') { // vaporizador: corpo vertical com aletas, base e cabeçote
          caixa(0.5, 0.1, 0.5, escuroE, x, 0.2, zE);
          cil(0.2, 1.35, cinza, x, 0.95, zE);
          for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI; const al = caixa(0.52, 1.2, 0.02, cinza, x, 0.95, zE); al.rotation.y = a; }
          cil(0.13, 0.18, mat('#e30613'), x, 1.72, zE);
        } else if (t === 'filtro') { // filtro P90: vaso vertical com flanges
          caixa(0.36, 0.08, 0.36, escuroE, x, 0.17, zE);
          cil(0.14, 0.75, escuroE, x, 0.6, zE); cil(0.18, 0.05, cinza, x, 0.98, zE); cil(0.18, 0.05, cinza, x, 0.22, zE);
        } else { // bloqueador de líquido: corpo de válvula
          cil(0.1, 0.32, mat('#dc2626', { metalness: 0.3 }), x, 1.2, zE).rotation.z = Math.PI / 2;
        }
      });
      if (itens.length) { // linha de gás: entrada vinda dos tanques e saída para a rede
        const xa = x0 + passo / 2, xb = x0 + passo * (itens.length - 0.5);
        caixa(xb - xa + 0.4, 0.06, 0.06, amar, (xa + xb) / 2, 1.85, zE);
        caixa(0.06, 0.06, Math.abs(zE - zc0) + 0.3, amar, xa - 0.2, 1.85, zE - (Math.abs(zE - zc0) + 0.3) / 2);
        caixa(0.06, 1.65, 0.06, amar, xb + 0.2, 1.05, zE); caixa(0.06, 0.06, 0.7, amar, xb + 0.2, 0.25, zE + 0.35);
      }
    }
  }

  // tapete de calibração na frente
  const branca = mat('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.5 });
  for (const b of [caixa(RW, 0.006, 0.03, branca, 0, 0.012, TAPETE), caixa(0.03, 0.006, TAPETE, branca, -hw, 0.012, TAPETE / 2), caixa(0.03, 0.006, TAPETE, branca, hw, 0.012, TAPETE / 2)]) b.name = 'tapete';
  const ciano = new THREE.MeshBasicMaterial({ color: '#00e5ff' }), rm = Math.min(0.12, Math.max(0.075, RW / 30));
  for (const [x, z] of [[-hw, 0], [hw, 0], [hw, TAPETE], [-hw, TAPETE]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rm, rm, 0.03, 28), ciano); m.position.set(x, 0.02, z); m.name = 'tapete'; g.add(m); }
  g.name = `Central ${cen.nome} Consigaz`;
  return g;
}

export async function glbCentral(cen) {
  const cena = new THREE.Scene(); cena.add(await cenaCentral(cen));
  const buf = await new GLTFExporter().parseAsync(cena, { binary: true });
  return URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
}

// ───────── câmera da foto (métrica de uma só imagem) ─────────
// Modelo: câmera de celular sem roll residual, foco padrão (≈ lente principal 26 mm), inclinação pelo horizonte
// e altura da câmera pela régua (objeto vertical de altura conhecida apoiado no chão, ex.: porta 2,10 m).
// Mundo: X direita, Y para frente (profundidade), Z para cima; câmera em (0, 0, H).
export const FOCO_PADRAO = 0.75; // × lado maior da foto
export function criarCamera(w, h, { horizonte, H = 1.5, foco } = {}) {
  const f = (foco || FOCO_PADRAO) * Math.max(w, h), cx = w / 2, cy = h / 2;
  const [ye, yd] = horizonte || [cy, cy];
  const roll = Math.atan2(yd - ye, w), yh = (ye + yd) / 2; // horizonte no centro da foto (após tirar o roll)
  const th = Math.atan2(cy - yh, f); // inclinação para baixo
  const cr = Math.cos(roll), sr = Math.sin(roll), ct = Math.cos(th), st = Math.sin(th);
  const desrolar = ([x, y]) => { const dx = x - cx, dy = y - cy; return [cx + dx * cr + dy * sr, cy - dx * sr + dy * cr]; };
  const rolar = ([x, y]) => { const dx = x - cx, dy = y - cy; return [cx + dx * cr - dy * sr, cy + dx * sr + dy * cr]; };
  const xc = [1, 0, 0], yc = [0, -st, -ct], zc = [0, ct, -st];
  const raio = (p) => { const [x, y] = desrolar(p), u = x - cx, v = y - cy; return [u * xc[0] + v * yc[0] + f * zc[0], u * xc[1] + v * yc[1] + f * zc[1], u * xc[2] + v * yc[2] + f * zc[2]]; };
  const depressao = (p) => { const [, y] = desrolar(p); return th + Math.atan2(y - cy, f); };
  const chaoMundo = (p) => { const d = raio(p); if (d[2] >= -1e-6) return null; const t = -H / d[2]; return [t * d[0], t * d[1]]; };
  const imgMundo = ([X, Y, Z]) => { const v = [X, Y, Z - H], a = v[0] * xc[0] + v[1] * xc[1] + v[2] * xc[2], b = v[0] * yc[0] + v[1] * yc[1] + v[2] * yc[2], c = v[0] * zc[0] + v[1] * zc[1] + v[2] * zc[2]; return rolar([cx + (f * a) / Math.max(c, 1e-3), cy + (f * b) / Math.max(c, 1e-3)]); };
  return { w, h, f, cx, cy, H, th, roll, horizonte: [ye, yd], xc, yc, zc, raio, depressao, chaoMundo, imgMundo, desrolar, rolar };
}
// altura da câmera a partir de um objeto vertical apoiado no chão: base e topo na foto + altura real
export function alturaCamera(cam, base, topo, altura) {
  const db = cam.depressao(base), dt = cam.depressao(topo);
  if (!(db > 0.005)) return null;
  const H = altura / (1 - Math.tan(dt) / Math.tan(db));
  return Number.isFinite(H) && H > 0.2 && H < 30 ? H : null;
}
// adaptador para o resto do app (piso do app: x direita, y para a câmera)
export function pisoDaCamera(cam) {
  const chao = (p) => { const m = cam.chaoMundo(p); return m ? [m[0], -m[1]] : [NaN, NaN]; };
  const img = ([x, y]) => cam.imgMundo([x, -y, 0]);
  const img3 = ([x, y, z]) => cam.imgMundo([x, -y, z]);
  const confiavel = (p) => { const d = cam.depressao(p); if (!(d > 0.035)) return false; const m = cam.chaoMundo(p); return !!m && Math.hypot(m[0], m[1]) <= 25; };
  const recortar = (pol) => { const lim = -0.8, v = (p) => lim - p[1]; const out = []; for (let i = 0; i < pol.length; i++) { const a = pol[i], b = pol[(i + 1) % pol.length], va = v(a), vb = v(b); if (va >= 0) out.push(a); if ((va >= 0) !== (vb >= 0)) { const t = va / (va - vb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out; };
  return { cam, chao, img, img3, confiavel, recortar };
}

let REND = null;
const CENAS = new Map();
function cenaCache(cen, aoCarregar) {
  const c = CENAS.get(cen.id);
  if (c?.grupo) return c.grupo;
  if (!c) { const e = {}; CENAS.set(cen.id, e); cenaCentral(cen).then((gr) => { gr.traverse((o) => { if (o.name === 'tapete') o.visible = false; }); e.grupo = gr; aoCarregar && aoCarregar(); }); }
  return null;
}
// renderiza a central 3D na foto (sempre em pé: a câmera é montada pelo horizonte, não por pontos marcados)
export function centralNaCamera(cen, cam, central, aoCarregar) {
  const gr = cenaCache(cen, aoCarregar); if (!gr) return null;
  const { w, h } = cam;
  if (!REND) { REND = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); REND.outputColorSpace = THREE.SRGBColorSpace; }
  REND.setPixelRatio(1); REND.setSize(w, h, false); REND.setClearColor(0x000000, 0);
  const cena = new THREE.Scene();
  cena.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2)); const sol = new THREE.DirectionalLight(0xffffff, 1.6); sol.position.set(3, -5, 8); cena.add(sol);
  // grupo (x, y↑, z frente) → mundo (X, Y frente, Z↑); frente da central virada para a câmera
  const a = (-(central.ang || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), hd = cen.d / 2;
  const L = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, -hd, 0, 1, 0, 0, 0, 0, 0, 1);
  const R = new THREE.Matrix4().set(ca, -sa, 0, central.x, sa, ca, 0, -central.y, 0, 0, 1, 0, 0, 0, 0, 1);
  const pivo = new THREE.Group(); pivo.matrixAutoUpdate = false; pivo.matrix.copy(R.multiply(L));
  pivo.add(gr.clone(true)); cena.add(pivo);
  const camT = new THREE.Camera(); camT.matrixAutoUpdate = false;
  const { xc, yc, zc, H, f, cx, cy } = cam;
  const V = new THREE.Matrix4().set(xc[0], xc[1], xc[2], -(xc[2] * H), yc[0], yc[1], yc[2], -(yc[2] * H), zc[0], zc[1], zc[2], -(zc[2] * H), 0, 0, 0, 1);
  V.premultiply(new THREE.Matrix4().makeScale(1, -1, -1));
  camT.matrixWorldInverse.copy(V); camT.matrixWorld.copy(V).invert();
  const near = 0.1, far = 500;
  camT.projectionMatrix.set(2 * f / w, 0, (w - 2 * cx) / w, 0, 0, 2 * f / h, (2 * cy - h) / h, 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0);
  camT.projectionMatrixInverse.copy(camT.projectionMatrix).invert();
  REND.render(cena, camT);
  return REND.domElement;
}
