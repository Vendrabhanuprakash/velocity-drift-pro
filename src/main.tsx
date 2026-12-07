async function startGame() {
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
