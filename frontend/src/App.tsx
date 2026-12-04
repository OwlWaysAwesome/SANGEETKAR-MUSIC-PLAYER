import { useCallback, useState } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  matchPath,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import Room from './components/Room';
import Lobby from './components/Lobby';
import Login from './pages/Login';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';

function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();

  const roomMatch = matchPath('/room/:id', location.pathname);
  const routeRoomId = roomMatch?.params.id?.trim().toLowerCase() || null;

  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => routeRoomId);

  // Sync activeRoomId when navigating directly to a new room URL
  if (routeRoomId && routeRoomId !== activeRoomId) {
    setActiveRoomId(routeRoomId);
  }

  const handleMinimizeRoom = useCallback(() => {
    if (location.pathname !== '/') {
      navigate('/');
    }
  }, [location.pathname, navigate]);

  const handleExpandRoom = useCallback(() => {
    if (!activeRoomId) return;
    navigate(`/room/${activeRoomId}`);
  }, [activeRoomId, navigate]);

  const handleRoomClosed = useCallback(() => {
    setActiveRoomId(null);
    if (location.pathname !== '/') {
      navigate('/', { replace: true });
    }
  }, [location.pathname, navigate]);

  const effectiveRoomId = routeRoomId ?? activeRoomId;
  const showRoomFullScreen = Boolean(routeRoomId);

  return (
    <>
      {!showRoomFullScreen && (
        <Routes>
          <Route path="/" element={<Lobby />} />
          <Route path="/login" element={<Login />} />
          <Route path="/room/:id" element={null} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}

      {effectiveRoomId && (
        <Room
          key={effectiveRoomId}
          roomId={effectiveRoomId}
          isMinimized={!showRoomFullScreen}
          onMinimize={handleMinimizeRoom}
          onExpand={handleExpandRoom}
          onRoomClosed={handleRoomClosed}
        />
      )}
    </>
  );
}

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
