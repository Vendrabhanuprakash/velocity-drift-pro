import {createRoot} from 'react-dom/client';
import './index.css';

declare global {
  interface Window {
    __ytSdkLoaded?: boolean;
  }
}

async function waitForSdkScript(): Promise<void> {
  if (window.__ytSdkLoaded) return;

  const sdkScript = document.getElementById('ytgame-sdk') as HTMLScriptElement | null;
  if (!sdkScript) return;

  await new Promise<void>((resolve) => {
    const timeout = window.setTimeout(resolve, 2500);
    const done = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    sdkScript.addEventListener('load', done, {once: true});
    sdkScript.addEventListener('error', done, {once: true});
  });
}

async function startGame() {
  await waitForSdkScript();

  const {default: App} = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
}

void startGame();