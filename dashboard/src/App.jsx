import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './lib/api.js';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Devices from './pages/Devices.jsx';
import NewDevice from './pages/NewDevice.jsx';
import DeviceDetail from './pages/DeviceDetail.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking

  useEffect(() => {
    let alive = true;
    api.auth.getUser().then((u) => alive && setUser(u));
    const off = api.auth.onChange((u) => alive && setUser(u));
    return () => { alive = false; off(); };
  }, []);

  if (user === undefined) return <Spinner />;
  if (!user) return <Login />;

  return (
    <Routes>
      <Route element={<Layout onSignOut={() => api.auth.signOut()} />}>
        <Route index element={<Devices />} />
        <Route path="devices/new" element={<NewDevice />} />
        <Route path="devices/:id" element={<DeviceDetail />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
