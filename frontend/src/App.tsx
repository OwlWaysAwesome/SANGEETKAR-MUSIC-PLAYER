import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import Room from './components/Room';
import Lobby from './components/Lobby';
import Login from './pages/Login';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';

function RoomWrapper() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/" replace />;
  return <Room roomId={id} />;
}

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Lobby />} />
            <Route path="/login" element={<Login />} />
            <Route path="/room/:id" element={<RoomWrapper />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
