import { defineConfig } from 'vite';

export default defineConfig({
	assetsInclude: ['**/*.glb'],
	server: {
		port: 5191, strictPort: true, host: true, allowedHosts: ['4schanzen.web.test'],
		// the record's server (npm run api); without it the game goes on alone
		proxy: { '/api.php': 'http://127.0.0.1:5192' },
	},
	build: {
		// three.js in a file of its own: it hardly changes, so browsers keep it when the game does
		rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules/ }] } } },
		// kB; three.js alone is over the usual 500, and the game needs all of it from the start
		chunkSizeWarningLimit: 800,
	},
});
