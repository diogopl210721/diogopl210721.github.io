import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
const VERSAO = String(Date.now());
// marca a versão no HTML para o app avisar quando houver atualização
const marcaVersao = { name: 'marca-versao', transformIndexHtml: (h) => h.replace('<head>', `<head>\n<meta name="versao-app" content="${VERSAO}" />`) };
export default defineConfig({ plugins: [react(), viteSingleFile(), marcaVersao], define: { __VERSAO__: JSON.stringify(VERSAO) }, base: './', build: { outDir: 'dist', assetsInlineLimit: 100000000 } });
