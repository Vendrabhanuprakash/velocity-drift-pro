import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const projectDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'defer-game-entry-until-youtube-sdk',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler(html) {
            const sdkTag = '<script src="https://www.youtube.com/game_api/v1"></script>';
            if (!html.includes(sdkTag)) {
              throw new Error('YouTube Playables SDK script not found in index.html');
            }

            let entrySrc: string | undefined;
            html = html.replace(/<script\b([^>]*)>\s*<\/script>/gi, (tag, attributes: string) => {
              if (!/\btype=["']module["']/i.test(attributes)) return tag;

              const srcMatch = attributes.match(/\bsrc=["']([^"']+)["']/i);
              if (!srcMatch) return tag;
              if (entrySrc) throw new Error('Multiple module entry scripts found in index.html');
              entrySrc = srcMatch[1];
              return '';
            });

            if (!entrySrc) {
              throw new Error('Vite module entry script not found in index.html');
            }

            html = html.replace(
              /<link\b(?=[^>]*\brel=["']modulepreload["'])[^>]*>\s*/gi,
              ''
            );
            html = html.replace(sdkTag, '');

            const entryUrl = JSON.stringify(entrySrc);
            const bootstrap = `<script>
(() => {
  const sdkScript = document.querySelector('script[src="https://www.youtube.com/game_api/v1"]');
  if (!sdkScript) throw new Error('YouTube Playables SDK script not found');
  let started = false;
  const startGame = () => {
    if (started) return;
    started = true;
    const entryScript = document.createElement('script');
    entryScript.type = 'module';
    entryScript.src = ${entryUrl};
    document.head.appendChild(entryScript);
  };
  sdkScript.addEventListener('load', startGame, { once: true });
  sdkScript.addEventListener('error', startGame, { once: true });
  if (window.ytgame && window.ytgame.SDK_VERSION) startGame();
  window.setTimeout(() => {
    if (!navigator.onLine && !window.ytgame?.SDK_VERSION) startGame();
  }, 4000);
})();
</script>`;

            const headTag = /<head\b[^>]*>/i;
            if (!headTag.test(html)) throw new Error('Head element not found in index.html');
            return html.replace(headTag, (head) => `${head}\n    ${sdkTag}\n    ${bootstrap}`);
          },
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(projectDir, 'dist');
          const srcAssets = path.resolve(projectDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': projectDir,
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'three-vendor',
                test: /node_modules[\\/]three[\\/]/,
                maxSize: 400 * 1024,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
