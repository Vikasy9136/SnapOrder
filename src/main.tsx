import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppPreferencesProvider } from './contexts/AppPreferencesContext';
import { PlatformSettingsProvider } from './contexts/PlatformSettingsContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <PlatformSettingsProvider>
    <AppPreferencesProvider>
      <App />
    </AppPreferencesProvider>
  </PlatformSettingsProvider>
);
