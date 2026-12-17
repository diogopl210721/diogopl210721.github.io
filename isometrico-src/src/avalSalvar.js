// Rascunho da avaliação de local: salvo automático no aparelho (IndexedDB) + fotos na nuvem (Supabase Storage, pasta do usuário).
import { supa } from './supa.js';

const BANCO = 'dds-iso-aval', LOJA = 'rascunhos', BUCKET = 'iso-avaliacoes';
let dbP = null;
const db = () => (dbP ||= new Promise((ok, erro) => { const r = indexedDB.open(BANCO, 1); r.onupgradeneeded = () => r.result.createObjectStore(LOJA); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); }));
const tx = async (modo, fn) => { const d = await db(); return new Promise((ok, erro) => { const t = d.transaction(LOJA, modo), s = t.objectStore(LOJA), r = fn(s); t.oncomplete = () => ok(r?.result); t.onerror = () => erro(t.error); }); };

export const salvarLocal = (chave, obj) => tx('readwrite', (s) => s.put(obj, chave)).catch(() => null);
export const lerLocal = (chave) => tx('readonly', (s) => s.get(chave)).catch(() => null);
export const apagarLocal = (chave) => tx('readwrite', (s) => s.delete(chave)).catch(() => null);

export async function usuarioId() { try { const { data } = await supa.auth.getSession(); return data?.session?.user?.id || null; } catch { return null; } }

const dataUrlParaBlob = (u) => { const [cab, b64] = u.split(','), bin = atob(b64), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: (cab.match(/data:(.*?);/) || [])[1] || 'image/jpeg' }); };
const blobParaDataUrl = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });

// envia a foto (uma vez) e devolve o caminho no bucket
export async function enviarFoto(uid, chave, fotoKey, dataUrl) {
  const caminho = `${uid}/${chave}/${fotoKey}.jpg`;
  const { error } = await supa.storage.from(BUCKET).upload(caminho, dataUrlParaBlob(dataUrl), { upsert: true, contentType: 'image/jpeg' });
  if (error) throw error;
  return caminho;
}
export async function baixarFoto(caminho) {
  const { data, error } = await supa.storage.from(BUCKET).download(caminho);
  if (error) throw error;
  return blobParaDataUrl(data);
}
