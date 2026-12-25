import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PlatformSettingsProvider } from './contexts/PlatformSettingsContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <PlatformSettingsProvider>
    <App />
  </PlatformSettingsProvider>
);
