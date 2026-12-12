import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/global.css';
import './appearance/appearance.css';
import './appearance/onboarding.css';
import './appearance/backgrounds.css';
import './appearance/animation-system.css';
import './appearance/typing-motion.css';
import './appearance/workbench.css';
import './appearance/screen-studio.css';
import './appearance/practice-studio.css';
import './appearance/projects.css';
import './appearance/lesson.css';
import './appearance/statistics.css';
import { initializePlatformEnvironment } from './platform/environment';

initializePlatformEnvironment();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
