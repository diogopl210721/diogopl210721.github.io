// Afastamentos de segurança para centrais de recipientes transportáveis
// Fonte: Consigaz AF33.TT.NPT 28 (até 0,5 m³ / 1×B190, parede fechada) e AF34.TT.NPT 28 (até 4×B190) — NPT 28 + NBR 13523.
// parede: aceita soma A + B com parede corta-fogo TRRF 2h interposta. ajustes: o que pode resolver se não atender.
export const TIPOS_OBJ = {
  janela: { nome: 'Janela', req: 3, parede: true, ajustes: ['parede'] },
  porta: { nome: 'Porta', req: 3, parede: true, ajustes: ['parede'] },
  ventilacao: { nome: 'Grelha / abertura de ventilação', req: 3, parede: true, ajustes: ['parede', 'realocar'] },
  ar_cond: { nome: 'Ar-condicionado', req: 3, parede: true, ajustes: ['parede', 'realocar'] },
  garagem: { nome: 'Entrada de subsolo / garagem', req: 3, parede: true, ajustes: ['parede'] },
  eletrico: { nome: 'Ponto elétrico (tomada, interruptor, caixa, câmera, totem)', req: 3, parede: true, ajustes: ['parede', 'realocar'] },
  iluminacao: { nome: 'Iluminação comum', req: 3, parede: true, ajustes: ['prova_explosao', 'parede'] },
  para_raios: { nome: 'Para-raios (descida/aterramento)', req: 3, parede: true, ajustes: ['parede'] },
  veiculos: { nome: 'Veículos / pista / estacionamento', req: 3, parede: true, ajustes: ['parede', 'engenheiro'] },
  combustivel: { nome: 'Material combustível (papel, madeira, plástico, lixeira)', req: 3, parede: true, ajustes: ['remover', 'parede'] },
  inflamavel: { nome: 'Líquido inflamável (diesel, gasolina, álcool)', req: 6, parede: true, ajustes: ['remover', 'parede'] },
  chama: { nome: 'Chama aberta (churrasqueira, forno)', req: 6, parede: true, ajustes: ['parede', 'realocar'] },
  ralo: { nome: 'Ralo / bueiro / caixa de gordura', req: 1.5, parede: true, ajustes: ['vedar', 'parede'] },
  abertura_inf: { nome: 'Abertura inferior (abaixo do nível do piso)', req: 1, parede: true, ajustes: ['parede'] },
  passeio: { nome: 'Passeio público', req: 3, reqParede: 1.5, parede: true, ajustes: ['parede'] },
  outra_central: { nome: 'Outra central de GLP', req: 7.5, parede: false, ajustes: ['outro_local'] },
};
export const AJUSTES = {
  parede: 'Parede corta-fogo TRRF 2h entre a central e o item (somatória A + B, parede passando 1 m além do abrigo)',
  realocar: 'Realocar o item para fora da zona',
  remover: 'Retirar o item da zona (manter área livre e sinalizada)',
  prova_explosao: 'Trocar por luminária à prova de explosão (permitido próximo à central)',
  vedar: 'Ralo sifonado/vedado ou realocar — confirmar com o engenheiro',
  engenheiro: 'Avaliação do engenheiro de base (proteção contra impacto de veículos)',
  outro_local: 'Centrais devem distar 7,5 m entre si — buscar outro local',
};
// Nota A — rede elétrica aérea (distância na projeção horizontal)
export const REDE_ELETRICA = [['ate06', '≤ 0,6 kV', 1.8], ['06a23', '0,6 a 23 kV', 3.0], ['acima23', '> 23 kV', 7.5]];
export const CENTRAIS_AVAL = { B190_1: { nome: '1×B190', tanque: 'B190', qtd: 1, w: 1.5, d: 1.25, h: 2.1, cap: 4 } };

// distância horizontal de um ponto ao retângulo da central (centro c, rot 0/90)
export function distRet(p, c, cen) {
  const [hw, hd] = c.rot ? [cen.d / 2, cen.w / 2] : [cen.w / 2, cen.d / 2];
  const dx = Math.max(Math.abs(p[0] - c.x) - hw, 0), dy = Math.max(Math.abs(p[1] - c.y) - hd, 0);
  return Math.hypot(dx, dy);
}
// soma A + B aproximada ao contornar uma parede que passa 1 m além do abrigo
export const somaComParede = (d) => d + 2;
