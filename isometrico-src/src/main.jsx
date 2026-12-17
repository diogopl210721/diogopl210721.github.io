import React from 'react';
import { createRoot } from 'react-dom/client';
import App, { definirUsuario } from './App.jsx';
import Login, { TrocarSenha } from './Login.jsx';
import { supa } from './supa.js';
import Catalogo3D from './Catalogo3D.jsx';
import './style.css';
const Raiz = () => {
  const [h, setH] = React.useState(location.hash);
  React.useEffect(() => { const f = () => setH(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [sessao, setSessao] = React.useState(undefined);
  React.useEffect(() => {
    supa.auth.getSession().then(({ data }) => setSessao(data.session || null));
    const { data: sub } = supa.auth.onAuthStateChange((_e, s) => setSessao(s || null));
    return () => sub.subscription.unsubscribe();
  }, []);
  if (h === '#pecas-3d') return <Catalogo3D />;
  if (sessao === undefined) return <div className="login-bg" />;
  if (!sessao) return <Login />;
  if (sessao.user?.user_metadata?.trocar_senha) return <TrocarSenha sessao={sessao} onFim={() => supa.auth.refreshSession().then(({ data }) => setSessao(data.session || null))} />;
  definirUsuario(sessao.user.id);
  return <App key={sessao.user.id} sessao={sessao} />;
};
createRoot(document.getElementById('root')).render(<Raiz />);
