import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './appearance/appearance.css';
import './appearance/onboarding.css';
import './appearance/backgrounds.css';
import './appearance/animation-system.css';
import './appearance/typing-motion.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
