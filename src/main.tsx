import {createRoot} from 'react-dom/client';
import './index.css';

async function startGame() {
  const sdkDeadline = performance.now() + 1500;

  // Standalone and offline browsers can start without the Playables SDK.
  while (!window.ytgame && performance.now() < sdkDeadline) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 10));
  }

  const {default: App} = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
}

void startGame();
