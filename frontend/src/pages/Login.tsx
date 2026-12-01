import React from 'react';
import { Navigate } from 'react-router-dom';

// Discord login is now completely optional — send visitors directly to the zero-friction Lobby
const Login: React.FC = () => <Navigate to="/" replace />;

export default Login;
