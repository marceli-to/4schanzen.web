import { defineConfig } from 'vite';

export default defineConfig({
	assetsInclude: ['**/*.glb'],
	server: { port: 5191, strictPort: true, host: true, allowedHosts: ['4schanzen.web.test'] },
});
