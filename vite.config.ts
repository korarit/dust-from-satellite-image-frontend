import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const r2Target = (env.VITE_R2_PUBLIC_URL || 'https://pub-846c3ccdad2b4039bc533fcc6d76e904.r2.dev').replace(/\/+$/, '');

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        '/r2': {
          target: r2Target,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/r2/, ''),
        },
      },
    },
  };
});
