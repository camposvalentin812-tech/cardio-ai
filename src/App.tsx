import { useEffect, useState } from 'react';
import { useRoute, go } from './router';
import { store, useStore } from './storage/store';
import { voice } from './coach/voice';
import { StopModal } from './components/Safety';
import Home from './pages/Home';
import Library from './pages/Library';
import Categories from './pages/Categories';
import Demo from './pages/Demo';
import Demos from './pages/Demos';
import Training from './pages/Training';
import TrainSelect from './pages/TrainSelect';
import CameraLab from './pages/CameraLab';
import CoachPage from './pages/CoachPage';
import History from './pages/History';
import Stats from './pages/Stats';
import SettingsPage from './pages/SettingsPage';

const NAV: [string, string, string][] = [
  ['', 'Inicio', '⌂'],
  ['biblioteca', 'Biblioteca', '▦'],
  ['categorias', 'Categorías', '◧'],
  ['demostraciones', 'Instructor virtual', '◉'],
  ['entrenar', 'Entrenamiento', '▶'],
  ['camara', 'Cámara y detección', '◎'],
  ['profesor', 'Profesor digital', '✦'],
  ['historial', 'Historial', '☰'],
  ['estadisticas', 'Estadísticas', '▤'],
  ['configuracion', 'Configuración', '⚙'],
];

export default function App() {
  const route = useRoute();
  const settings = useStore(() => store.settings());
  const [menu, setMenu] = useState(false);
  const [stop, setStop] = useState(false);

  useEffect(() => {
    voice.enabled = settings.voiceEnabled;
    voice.volume = settings.volume;
    voice.rate = settings.rate;
    voice.voiceURI = settings.voiceURI;
  }, [settings]);

  const [page, ...rest] = route;
  const cur = page ?? '';
  let content: React.ReactNode;
  switch (cur) {
    case 'biblioteca': content = <Library />; break;
    case 'categorias': content = <Categories />; break;
    case 'demo': content = <Demo id={rest[0]} />; break;
    case 'demostraciones': content = <Demos />; break;
    case 'entrenar': content = rest[0] ? <Training id={rest[0]} key={rest[0]} /> : <TrainSelect />; break;
    case 'camara': content = <CameraLab />; break;
    case 'profesor': content = <CoachPage />; break;
    case 'historial': content = <History />; break;
    case 'estadisticas': content = <Stats />; break;
    case 'configuracion': content = <SettingsPage />; break;
    default: content = <Home />;
  }
  const active = cur === 'demo' ? 'demostraciones' : cur;

  return (
    <div className="app">
      <header className="topbar">
        <button className="menu-btn" aria-label="Menú" onClick={() => setMenu(!menu)}>☰</button>
        <a className="brand" href="#/" onClick={() => setMenu(false)}>
          <svg viewBox="0 0 64 64" width="28" height="28" aria-hidden><path d="M6 34h12l5-12 8 24 6-16 4 4h17" fill="none" stroke="#ff4d6d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Cardio <b>AI</b></span>
        </a>
        <div className="topbar-right">
          <button className="btn ghost small" title="Voz del entrenador" onClick={() => store.setSettings({ voiceEnabled: !settings.voiceEnabled })}>
            {settings.voiceEnabled ? '🔊 Voz' : '🔇 Voz'}
          </button>
          <button className="btn danger small" onClick={() => { voice.stop(); setStop(true); }} title="Señales de alarma y detención">⛔ Detener / Ayuda</button>
        </div>
      </header>
      <nav className={`sidebar ${menu ? 'open' : ''}`}>
        {NAV.map(([path, label, icon]) => (
          <a key={path} href={`#/${path}`} className={active === path ? 'active' : ''} onClick={() => setMenu(false)}>
            <span className="nav-icon" aria-hidden>{icon}</span>{label}
          </a>
        ))}
        <p className="sidebar-note">El análisis de cámara se hace en tu dispositivo. Ningún video sale de tu navegador.</p>
      </nav>
      {menu && <div className="sidebar-back" onClick={() => setMenu(false)} />}
      <main className="main">{content}</main>
      {stop && <StopModal onClose={() => { setStop(false); if (cur === 'entrenar' && rest[0]) go('entrenar'); }} />}
    </div>
  );
}
