// Regras de conexão por família de tubulação.
// Cada diâmetro aponta para os códigos PI do catálogo Consigaz (A.ALM.002 V21).
// Quando uma peça não existe no catálogo, o campo fica vazio e a lista mostra "sem código".

const VALV = { '1/2"': 'PI2091', '3/4"': 'PI2200', '1"': 'PI2201', '1 1/2"': 'PI4508', '2"': 'PI4509' };
const PLUG = { '1/2"': 'PI3100', '3/4"': 'PI3110', '1"': 'PI3120', '2"': 'PI3150' };
// válvulas esféricas tripartidas 300 lbs (média/alta pressão)
const VALV300 = { '1/2"': 'PI6698', '3/4"': 'PI6699', '1"': 'PI41016', '1 1/4"': 'PI0074', '1 1/2"': 'PI6700', '2"': 'PI6701' };
// abraçadeira tipo vergalhão para tubo de aço
const ABRAC = { '1/2"': 'PI5005', '3/4"': 'PI5009', '1"': 'PI5003', '1 1/2"': 'PI5004' };
const SUPORTE_L = 'PI5510';

export const FAMILIAS = {
  multicamada: {
    nome: 'Multicamada (gás-UV)',
    unidadeDiam: 'mm',
    suporte: true,
    diametros: {
      16: { tubo: 'PI3667', cotovelo: 'PI3544', te: 'PI3548', suporte: 'PI3568', luva: 'PI3591', rosca: '1/2"', terminal: 'PI3582', conMacho: 'PI3649' },
      20: { tubo: 'PI3668', cotovelo: 'PI3545', te: 'PI3549', suporte: 'PI3569', luva: 'PI3592', rosca: '1/2"', terminal: 'PI3583', conMacho: 'PI3651' },
      26: { tubo: 'PI3669', cotovelo: 'PI3546', te: 'PI3551', suporte: 'PI3571', luva: 'PI3593', rosca: '3/4"', terminal: 'PI3585', conMacho: 'PI3654' },
      32: { tubo: 'PI3671', cotovelo: 'PI3547', te: 'PI3552', suporte: 'PI3572', luva: 'PI3594', rosca: '1"', terminal: 'PI3586', conMacho: 'PI3655' },
    },
    reducoes: { '20-16': 'PI3595', '26-16': 'PI3596', '26-20': 'PI3597', '32-16': 'PI3598', '32-20': 'PI3599', '32-26': 'PI3606' },
    // ponto de consumo: conector multicamada x rosca macho + válvula F x F + plugue
    ponto: (d) => [{ cod: d.conMacho || d.terminal, role: 'conexao' }, { cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: d.conMacho, qtd: 2 }, { cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }],
    tampao: (d) => [{ cod: d.conMacho }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
  },
  cobre: {
    nome: 'Cobre rígido classe A',
    unidadeDiam: 'mm',
    suporte: true,
    diametros: {
      15: { tubo: 'PI4008', cotovelo: 'PI0931', te: 'PI1224', luva: 'PI1622', suporte: SUPORTE_L, rosca: '1/2"', terminal: 'PI1970' },
      22: { tubo: 'PI0310', cotovelo: 'PI0951', te: 'PI1223', luva: 'PI0980', suporte: SUPORTE_L, rosca: '3/4"', terminal: 'PI1992', tampao: 'PI0088' },
      28: { tubo: 'PI0320', cotovelo: 'PI0952', te: 'PI4105', luva: 'PI1623', suporte: SUPORTE_L, rosca: '1"', terminal: 'PI1974' },
      35: { tubo: 'PI0330', cotovelo: 'PI5203', te: 'PI0098', luva: 'PI5062', suporte: SUPORTE_L, rosca: '1 1/4"', terminal: 'PI3914' },
      42: { tubo: 'PI0340', cotovelo: 'PI5204', te: 'PI6055', luva: 'PI5061', suporte: SUPORTE_L, rosca: '1 1/2"', terminal: 'PI2014' },
      54: { tubo: 'PI0350', cotovelo: 'PI5214', te: 'PI4009', luva: 'PI5215', suporte: SUPORTE_L, rosca: '2"', terminal: 'PI2021' },
    },
    reducoes: {},
    ponto: (d) => [{ cod: d.terminal, role: 'conexao' }, { cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: d.terminal, qtd: 2 }, { cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }],
    tampao: (d) => (d.tampao ? [{ cod: d.tampao }] : [{ cod: d.terminal }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }]),
  },
  aco_npt: {
    nome: 'Aço carbono SCH 40 roscado (NPT 150 lbs)',
    unidadeDiam: 'pol',
    suporte: true,
    diametros: {
      '1/2"': { tubo: 'PI0010', cotovelo: 'PI0600', te: 'PI0990', luva: 'PI1460', uniao: 'PI2040', suporte: ABRAC['1/2"'], rosca: '1/2"', cap: 'PI2970' },
      '3/4"': { tubo: 'PI0020', cotovelo: 'PI0610', te: 'PI1000', luva: 'PI1470', uniao: 'PI2050', suporte: ABRAC['3/4"'], rosca: '3/4"', cap: 'PI2980' },
      '1"': { tubo: 'PI0030', cotovelo: 'PI0611', te: 'PI1021', luva: 'PI1471', uniao: 'PI2051', suporte: ABRAC['1"'], rosca: '1"', cap: 'PI3011' },
      '1 1/4"': { tubo: 'PI0040', cotovelo: 'PI1016', te: 'PI1015', luva: '', uniao: 'PI2052', suporte: SUPORTE_L, rosca: '1 1/4"' },
      '1 1/2"': { tubo: 'PI0050', cotovelo: 'PI3001', te: 'PI1055', luva: 'PI1461', uniao: 'PI6673', suporte: ABRAC['1 1/2"'], rosca: '1 1/2"' },
      '2"': { tubo: 'PI0060', cotovelo: 'PI3316', te: 'PI1003', luva: 'PI1472', uniao: 'PI6695', suporte: SUPORTE_L, rosca: '2"' },
    },
    reducoes: { '1"-3/4"': 'PI1585', '1"-1/2"': 'PI1580', '3/4"-1/2"': 'PI1560', '1 1/4"-1"': 'PI1850', '1 1/4"-3/4"': 'PI2396', '1 1/4"-1/2"': 'PI1561', '1 1/2"-1 1/4"': 'PI1870', '1 1/2"-1"': 'PI1860', '1 1/2"-3/4"': 'PI1821', '1 1/2"-1/2"': 'PI4109', '2"-1 1/2"': 'PI1900', '2"-1 1/4"': 'PI1890', '2"-1"': 'PI1880' },
    ponto: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: d.uniao }],
    tampao: (d) => (d.cap ? [{ cod: d.cap }] : [{ cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }]),
  },
  liquida: {
    nome: 'Rede líquida — aço SCH 40 roscado (fase líquida)',
    unidadeDiam: 'pol',
    suporte: true,
    diametros: {
      '3/4"': { tubo: 'PI0020', cotovelo: 'PI0610', te: 'PI1000', luva: 'PI1470', uniao: 'PI2050', suporte: ABRAC['3/4"'], rosca: '3/4"', cap: 'PI2980' },
      '1"': { tubo: 'PI0030', cotovelo: 'PI0611', te: 'PI1021', luva: 'PI1471', uniao: 'PI2051', suporte: ABRAC['1"'], rosca: '1"', cap: 'PI3011' },
      '1 1/4"': { tubo: 'PI0040', cotovelo: 'PI1016', te: 'PI1015', luva: '', uniao: 'PI2052', suporte: SUPORTE_L, rosca: '1 1/4"' },
      '1 1/2"': { tubo: 'PI0050', cotovelo: 'PI3001', te: 'PI1055', luva: 'PI1461', uniao: 'PI6673', suporte: ABRAC['1 1/2"'], rosca: '1 1/2"' },
    },
    reducoes: { '1"-3/4"': 'PI1585', '1 1/4"-1"': 'PI1850', '1 1/2"-1"': 'PI1860', '1 1/2"-1 1/4"': 'PI1870' },
    ponto: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: d.uniao }],
    tampao: (d) => (d.cap ? [{ cod: d.cap }] : [{ cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }]),
  },
  aco_npt300: {
    nome: 'Aço carbono SCH 40 roscado (NPT 300 lbs)',
    unidadeDiam: 'pol',
    suporte: true,
    diametros: {
      '1/2"': { tubo: 'PI0010', cotovelo: '', te: 'PI1010', luva: '', uniao: '', suporte: ABRAC['1/2"'], rosca: '1/2"' },
      '3/4"': { tubo: 'PI0020', cotovelo: 'PI0630', te: 'PI1020', luva: 'PI1490', uniao: 'PI2070', suporte: ABRAC['3/4"'], rosca: '3/4"', cap: 'PI3000', plug: 'PI3181' },
      '1"': { tubo: 'PI0030', cotovelo: 'PI0640', te: 'PI1030', luva: 'PI1500', uniao: 'PI2080', suporte: ABRAC['1"'], rosca: '1"' },
      '1 1/4"': { tubo: 'PI0040', cotovelo: '', te: 'PI1040', luva: '', uniao: '', suporte: SUPORTE_L, rosca: '1 1/4"' },
      '1 1/2"': { tubo: 'PI0050', cotovelo: 'PI0660', te: 'PI1050', luva: 'PI1520', uniao: 'PI2100', suporte: ABRAC['1 1/2"'], rosca: '1 1/2"' },
      '2"': { tubo: 'PI0060', cotovelo: 'PI0670', te: '', luva: 'PI1521', uniao: 'PI2110', suporte: SUPORTE_L, rosca: '2"', cap: 'PI3040' },
    },
    reducoes: { '1"-1/2"': 'PI0847', '1 1/2"-1"': 'PI5096' },
    ponto: (d) => [{ cod: VALV300[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: d.plug || PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: VALV300[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: d.uniao, role: 'uniao', rosca: d.rosca }],
    tampao: (d) => [{ cod: d.cap, role: 'cap', rosca: d.rosca }],
  },
  aco_solda: {
    nome: 'Aço carbono SCH 40 soldado',
    unidadeDiam: 'pol',
    suporte: true,
    diametros: {
      '1/2"': { tubo: 'PI0010', cotovelo: 'PI0591', te: 'PI1140', suporte: ABRAC['1/2"'], rosca: '1/2"', meiaLuva: 'PI1750' },
      '3/4"': { tubo: 'PI0020', cotovelo: 'PI0592', te: 'PI1150', suporte: ABRAC['3/4"'], rosca: '3/4"', meiaLuva: 'PI1760' },
      '1"': { tubo: 'PI0030', cotovelo: 'PI0593', te: 'PI1160', suporte: ABRAC['1"'], rosca: '1"', meiaLuva: 'PI1752' },
      '1 1/2"': { tubo: 'PI0050', cotovelo: 'PI0595', te: '', suporte: ABRAC['1 1/2"'], rosca: '1 1/2"', cap: 'PI0513', meiaLuva: 'PI1754' },
      '2"': { tubo: 'PI0060', cotovelo: 'PI0596', te: 'PI1190', suporte: SUPORTE_L, rosca: '2"', cap: 'PI3071' },
    },
    reducoes: { '1"-3/4"': 'PI1650', '1"-1/2"': 'PI1640', '3/4"-1/2"': 'PI1630', '1 1/2"-1"': 'PI1670', '1 1/2"-3/4"': 'PI1661', '2"-1 1/2"': 'PI1700', '2"-1"': 'PI1680', '2"-3/4"': 'PI1681' },
    ponto: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }, { cod: PLUG[d.rosca], role: 'plug', rosca: d.rosca }],
    valvulaLinha: (d) => [{ cod: VALV[d.rosca], role: 'valvula', rosca: d.rosca }],
    tampao: (d) => [{ cod: d.cap, role: 'cap', rosca: d.rosca }],
  },
  pead: {
    nome: 'PEAD PE100 enterrado (eletrofusão)',
    unidadeDiam: 'mm',
    suporte: false,
    diametros: {
      20: { tubo: 'PI4547', cotovelo: 'PI0168', te: 'PI1114', luva: 'PI1124', valvula: '' },
      25: { tubo: 'PI4516', cotovelo: 'PI0161', te: 'PI1135', luva: 'PI0033', valvula: 'PI2323' },
      32: { tubo: 'PI0055', cotovelo: 'PI0065', te: 'PI1113', luva: 'PI2395', valvula: 'PI0064' },
      40: { tubo: 'PI0104', cotovelo: 'PI0105', te: 'PI1137', luva: 'PI0406', valvula: 'PI0524' },
      63: { tubo: 'PI0056', cotovelo: 'PI0023', te: 'PI1132', luva: 'PI1116', valvula: 'PI2320' },
      110: { tubo: 'PI4552', cotovelo: 'PI0890', te: 'PI4012', luva: '', valvula: '' },
    },
    reducoes: { '25-20': 'PI1129', '32-20': 'PI1134', '32-25': 'PI1127', '50-32': 'PI1128', '63-32': 'PI1115', '63-50': 'PI0536' },
    ponto: () => [],
    valvulaLinha: (d) => [{ cod: d.valvula, role: 'valvula' }],
    tampao: () => [],
  },
};

export const PRESSOES = ['280 mmca', '1,5 kgf/cm²', '3,0 kgf/cm²'];
// normaliza valores antigos de projetos salvos
export const pressaoNorm = (p) => (/3,0|alta/i.test(p || '') ? '3,0 kgf/cm²' : /1,5|m[ée]dia/i.test(p || '') ? '1,5 kgf/cm²' : /280|baixa/i.test(p || '') ? '280 mmca' : '');
export const COR_PRESSAO = { '3,0 kgf/cm²': '#b91c1c', '1,5 kgf/cm²': '#c2410c', '280 mmca': '#15803d' };

export const TIPOS_NO = {
  livre: { nome: 'Conexão automática', cor: null },
  ponto: { nome: 'Ponto de consumo', cor: '#e30613' },
  interliga: { nome: 'Interligação na rede existente', cor: '#e30613' },
  valvula: { nome: 'Válvula de bloqueio', cor: '#e30613' },
  tampao: { nome: 'Tampão / plugue', cor: '#555' },
  equipamento: { nome: 'Equipamento (regulador, medidor...)', cor: '#1d4ed8' },
};

export const SUPORTE_ESPACAMENTO_PADRAO = 1.0; // metros

export function diamLabel(fam, d) {
  return FAMILIAS[fam]?.unidadeDiam === 'mm' ? `${d}mm` : `${d}`;
}

export function reducaoCod(fam, a, b) {
  const F = FAMILIAS[fam];
  const keys = Object.keys(F.diametros);
  const ia = keys.indexOf(String(a)), ib = keys.indexOf(String(b));
  const [g, p] = ia >= ib ? [a, b] : [b, a];
  return F.reducoes[`${g}-${p}`] || '';
}

// ---------------------------------------------------------------------------
// Rede mista: transições entre materiais
// ---------------------------------------------------------------------------
export const NOME_CURTO = { multicamada: 'Multicamada', cobre: 'Cobre', aco_npt: 'Aço NPT', liquida: 'Rede líquida', aco_npt300: 'Aço 300 lb', aco_solda: 'Aço solda', pead: 'PEAD' };
const ACO = ['aco_npt', 'aco_npt300', 'aco_solda', 'liquida'];

export const MC_FEMEA = { 16: { '1/2"': 'PI3643' }, 20: { '1/2"': 'PI3644', '3/4"': 'PI3645' }, 26: { '1"': 'PI3646', '3/4"': 'PI3647' }, 32: { '1"': 'PI3648' } };
export const MC_MACHO = { 16: { '1/2"': 'PI3649' }, 20: { '1/2"': 'PI3651', '3/4"': 'PI3652' }, 26: { '1"': 'PI3653', '3/4"': 'PI3654' }, 32: { '1"': 'PI3655' } };
export const MC_COT_FEMEA = { 16: { '1/2"': 'PI3573' }, 20: { '1/2"': 'PI3574', '3/4"': 'PI3575' }, 26: { '1"': 'PI3576', '3/4"': 'PI3577' }, 32: { '1"': 'PI3578' } };
export const MC_COT_MACHO = { 16: { '1/2"': 'PI3582' }, 20: { '1/2"': 'PI3583', '3/4"': 'PI3584' }, 26: { '3/4"': 'PI3585' }, 32: { '1"': 'PI3586' } };
const CU_RF = { 15: { '1/2"': 'PI1970' }, 22: { '1/2"': 'PI1980', '3/4"': 'PI1990' }, 28: { '1"': 'PI1975', '1/2"': 'PI1971' }, 35: { '1 1/4"': 'PI2000' }, 42: { '1 1/2"': 'PI2014' }, 54: { '2"': 'PI2022' } };
const CU_RM = { 22: { '3/4"': 'PI1992' }, 28: { '1"': 'PI1974', '3/4"': 'PI1973' }, 35: { '1 1/4"': 'PI3914' }, 54: { '2"': 'PI2021' } };
const PE_CU = { '20-15': 'PI2399', '25-22': 'PI0519', '32-22': 'PI0521', '32-28': 'PI0518', '40-35': 'PI2841', '63-42': 'PI0522', '63-54': 'PI5217' };
const PE_ACO = { '25-3/4"': 'PI2392', '32-3/4"': 'PI2394', '32-1 1/2"': 'PI0145', '40-1 1/4"': 'PI2405', '63-1 1/2"': 'PI5179', '63-2"': 'PI0862' };

export const ehTransicao = (fa, fb) => fa !== fb && !(ACO.includes(fa) && ACO.includes(fb));
export const transicaoTemModo = (fa, fb) => (ACO.includes(fa) || ACO.includes(fb)) && (fa === 'multicamada' || fb === 'multicamada' || fa === 'cobre' || fb === 'cobre');

// devolve itens {cod, qtd, desc} da transição entre (fa, da) e (fb, db)
export function transicao(fa, da, fb, db, curva, modo = 'femea') {
  let [f1, d1, f2, d2] = [fa, String(da), fb, String(db)];
  if (ACO.includes(f1) || (f1 === 'cobre' && f2 === 'pead')) [f1, d1, f2, d2] = [f2, d2, f1, d1];
  const itens = [];
  const falta = (t) => itens.push({ cod: '', desc: t });
  const luvaAco = () => { const L = FAMILIAS[f2].diametros[d2]; if (L?.luva) itens.push({ cod: L.luva }); else if (L?.meiaLuva) itens.push({ cod: L.meiaLuva }); else falta(`Luva de aço ${d2} (sem código)`); };
  if (f1 === 'multicamada' && ACO.includes(f2)) {
    const T = curva ? (modo === 'macho' ? MC_COT_MACHO : MC_COT_FEMEA) : (modo === 'macho' ? MC_MACHO : MC_FEMEA);
    const cod = T[d1]?.[d2];
    if (cod) itens.push({ cod });
    else {
      // não existe conexão multicamada com a rosca do aço: usa a rosca do próprio tubo multicamada + redução
      const r = FAMILIAS.multicamada.diametros[d1]?.rosca, c2 = r && T[d1]?.[r];
      const NIP = { '1/2"': 'PI1230', '3/4"': 'PI1240' }, LRED = { '3/4"|1/2"': 'PI1560', '1"|1/2"': 'PI1580', '1"|3/4"': 'PI1585', '1 1/4"|1/2"': 'PI1561' };
      const lr = r && LRED[d2 + '|' + r];
      if (c2 && lr) { itens.push({ cod: c2 }); if (modo !== 'macho' && NIP[r]) itens.push({ cod: NIP[r] }); itens.push({ cod: lr }); return itens; }
      falta(`${curva ? 'Cotovelo' : 'Conector'} multicamada ${d1}mm x ${d2} rosca ${modo} (sem código)`);
    }
    if (modo === 'macho') luvaAco();
    return itens;
  }
  if (f1 === 'cobre' && ACO.includes(f2)) {
    const T = modo === 'macho' ? CU_RM : CU_RF;
    const cod = T[d1]?.[d2];
    if (cod) itens.push({ cod }); else falta(`Conector cobre ${d1}mm x ${d2} ${modo === 'macho' ? 'RM' : 'RF'} (sem código)`);
    if (curva) { const c = FAMILIAS[f2].diametros[d2]?.cotovelo; if (c) itens.push({ cod: c }); else falta(`Cotovelo aço ${d2} (sem código)`); }
    if (modo === 'macho') luvaAco();
    return itens;
  }
  if (f1 === 'pead') {
    const cod = f2 === 'cobre' ? PE_CU[`${d1}-${d2}`] : ACO.includes(f2) ? PE_ACO[`${d1}-${d2}`] : '';
    if (cod) itens.push({ cod }); else falta(`Adaptador eletrosoldável PE ${d1}mm x ${NOME_CURTO[f2]} ${d2} (sem código)`);
    if (curva) { const c = FAMILIAS[f2].diametros[d2]?.cotovelo; if (c) itens.push({ cod: c }); }
    return itens;
  }
  falta(`Transição ${NOME_CURTO[fa]} ${da} x ${NOME_CURTO[fb]} ${db} (sem código)`);
  return itens;
}

export const rotuloTubo = (fam, d) => `${NOME_CURTO[fam]} ${diamLabel(fam, d)}`;
