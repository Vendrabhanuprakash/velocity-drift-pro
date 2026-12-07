declare global {
  interface Window {
    __ytSdkLoaded?: boolean;
    __ytSdkLoadFailed?: boolean;
  }
}

async function waitForSdkScript(): Promise<void> {
  if (window.__ytSdkLoaded || window.__ytSdkLoadFailed) return;

  const sdkScript = document.getElementById('ytgame-sdk') as HTMLScriptElement | null;
  if (!sdkScript) throw new Error('Missing YouTube Playables SDK script');

  await new Promise<void>((resolve) => {
    const done = () => resolve();
    sdkScript.addEventListener('load', done, { once: true });
    sdkScript.addEventListener('error', done, { once: true });
  });
}

async function startGame() {
  await waitForSdkScript();

  const [{ default: App }, { createRoot }] = await Promise.all([
    import('./App'),
    import('react-dom/client'),
    import('./index.css'),
  ]);
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing root element');
  createRoot(root).render(<App />);
}

void startGame();
