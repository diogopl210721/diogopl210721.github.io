import React, { useState } from 'react';
import { supa } from './supa.js';
import { LOGO_CONSIGAZ } from './logo.js';

export const Rodape = ({ claro }) => <footer className={'rodape' + (claro ? ' claro' : '')}>© {new Date().getFullYear()} Diogo Soares · DDS Inovação — todos os direitos reservados</footer>;

// Login por celular + senha numérica. O celular vira um identificador interno de e-mail no Supabase.
export const soDig = (s) => String(s || '').replace(/\D/g, '');
export const emailDoCelular = (cel) => `${soDig(cel)}@isometrico.ddsinovacao.com.br`;
export const celularDoEmail = (email) => {
  const m = /^(\d{10,11})@isometrico\./.exec(email || '');
  if (!m) return email;
  const d = m[1];
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
};
const mascara = (v) => {
  const d = soDig(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

export default function Login() {
  const [modo, setModo] = useState('entrar');
  const [f, setF] = useState({ nome: '', cel: '', cel2: '', senha: '', senha2: '' });
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    let v = e.target.value;
    if (k.startsWith('cel')) v = mascara(v);
    if (k.startsWith('senha') && !(modo === 'entrar' && f.cel.includes('@'))) v = soDig(v).slice(0, 12);
    setF((x) => ({ ...x, [k]: v })); setErro('');
  };
  const celOk = (c) => soDig(c).length >= 10;

  const entrar = async () => {
    const admin = f.cel.includes('@');
    if (!admin && !celOk(f.cel)) return setErro('Digite o celular com DDD.');
    if (!f.senha) return setErro('Digite a senha.');
    setBusy(true);
    const { error } = await supa.auth.signInWithPassword({ email: admin ? f.cel.trim() : emailDoCelular(f.cel), password: f.senha });
    setBusy(false);
    if (error) setErro(/invalid/i.test(error.message) ? 'Celular ou senha incorretos.' : error.message);
  };
  const criar = async () => {
    if (f.nome.trim().length < 2) return setErro('Digite seu nome.');
    if (!celOk(f.cel)) return setErro('Digite o celular com DDD.');
    if (soDig(f.cel) !== soDig(f.cel2)) return setErro('Os dois celulares não conferem.');
    if (f.senha.length < 6) return setErro('A senha precisa ter pelo menos 6 números.');
    if (f.senha !== f.senha2) return setErro('As duas senhas não conferem.');
    setBusy(true);
    const { data, error } = await supa.auth.signUp({ email: emailDoCelular(f.cel), password: f.senha, options: { data: { nome: f.nome.trim(), celular: soDig(f.cel) } } });
    setBusy(false);
    if (error) return setErro(/registered|exists/i.test(error.message) ? 'Este celular já tem cadastro. Use "Entrar".' : error.message);
    if (!data.session) setErro('Cadastro criado. Agora toque em "Entrar".');
  };

  const cad = modo === 'criar';
  return (
    <div className="login-bg">
      <form className="login card" onSubmit={(e) => { e.preventDefault(); cad ? criar() : entrar(); }}>
        <div className="login-top">
          <img src={LOGO_CONSIGAZ} alt="Consigaz" />
          <b>Gerador de Isométricos</b>
        </div>
        <div className="seg2">
          <button type="button" className={!cad ? 'on' : ''} onClick={() => { setModo('entrar'); setErro(''); }}>Entrar</button>
          <button type="button" className={cad ? 'on' : ''} onClick={() => { setModo('criar'); setErro(''); }}>Criar cadastro</button>
        </div>
        {cad && <label>Nome<input value={f.nome} onChange={set('nome')} autoComplete="name" /></label>}
        <label>{cad ? 'Celular (com DDD)' : 'Celular'}<input value={f.cel} onChange={(e) => (e.target.value.includes('@') && !cad ? setF((x) => ({ ...x, cel: e.target.value })) : set('cel')(e))} inputMode="tel" autoComplete="tel" placeholder="(41) 99999-9999" /></label>
        {cad && <label>Confirme o celular<input value={f.cel2} onChange={set('cel2')} inputMode="tel" autoComplete="off" placeholder="(41) 99999-9999" /></label>}
        <label>{!cad && f.cel.includes('@') ? 'Senha' : 'Senha (só números)'}<input type="password" value={f.senha} onChange={set('senha')} inputMode={!cad && f.cel.includes('@') ? 'text' : 'numeric'} autoComplete={cad ? 'new-password' : 'current-password'} placeholder={cad ? 'mínimo 6 números' : ''} /></label>
        {cad && <label>Confirme a senha<input type="password" value={f.senha2} onChange={set('senha2')} inputMode="numeric" pattern="[0-9]*" autoComplete="new-password" /></label>}
        {erro && <div className="login-erro">{erro}</div>}
        <button className="primary wide" type="submit" disabled={busy}>{busy ? 'Aguarde…' : cad ? 'Criar cadastro' : 'Entrar'}</button>
        <p className="muted small">{cad ? 'Cada usuário vê somente os próprios desenhos.' : 'Esqueceu a senha? Fale com o administrador.'}</p>
      </form>
      <Rodape claro />
    </div>
  );
}

// Troca obrigatória de senha: o administrador põe uma senha provisória e marca trocar_senha no usuário
export function TrocarSenha({ sessao, obrigatorio = true, onFim }) {
  const [f, setF] = useState({ s1: '', s2: '' });
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: soDig(e.target.value).slice(0, 12) });
  const salvar = async () => {
    setErro('');
    if (f.s1.length < 6) return setErro('A senha precisa ter pelo menos 6 números.');
    if (f.s1 !== f.s2) return setErro('As duas senhas não conferem.');
    setBusy(true);
    const { error } = await supa.auth.updateUser({ password: f.s1, data: { trocar_senha: false } });
    setBusy(false);
    if (error) return setErro(/same/i.test(error.message) ? 'Escolha uma senha diferente da provisória.' : error.message);
    onFim?.();
  };
  return (
    <div className="login-bg">
      <form className="login card" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        <div className="login-top"><img src={LOGO_CONSIGAZ} alt="Consigaz" /><b>Gerador de Isométricos</b></div>
        <h3 style={{ margin: '4px 0' }}>{obrigatorio ? 'Crie a sua senha' : 'Trocar senha'}</h3>
        <p className="muted small">{obrigatorio ? `Olá, ${sessao?.user?.user_metadata?.nome || ''}. Você entrou com uma senha provisória: escolha agora a sua senha nova.` : 'Escolha a senha nova.'}</p>
        <label>Senha nova (só números)<input type="password" value={f.s1} onChange={set('s1')} inputMode="numeric" pattern="[0-9]*" autoComplete="new-password" placeholder="mínimo 6 números" /></label>
        <label>Confirme a senha nova<input type="password" value={f.s2} onChange={set('s2')} inputMode="numeric" pattern="[0-9]*" autoComplete="new-password" /></label>
        {erro && <div className="login-erro">{erro}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar senha'}</button>
        {obrigatorio ? <button type="button" className="link-btn" onClick={() => supa.auth.signOut()}>Sair</button> : <button type="button" className="link-btn" onClick={() => onFim?.()}>Cancelar</button>}
      </form>
    </div>
  );
}
