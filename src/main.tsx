// First, before anything else runs: see the file.
import '@/lib/tamper-guard';
import '@fontsource/press-start-2p/latin.css';
import '@fontsource/press-start-2p/latin-ext.css';
import '@fontsource/vt323/latin.css';
import '@fontsource/vt323/latin-ext.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);

// The built game keeps itself for offline play (see `service-worker/sw.js`).
// Not while developing, where it would serve old code; nor opened as a file,
// where there's no service worker to be had.
if (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    location.protocol.startsWith('http')
) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
            console.warn('Offline play is not available.', error);
        });
    });
}
