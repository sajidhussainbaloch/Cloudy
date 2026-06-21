import React, { useState, useEffect } from 'react';
import { FiCloud, FiLogOut, FiCheck } from 'react-icons/fi';
import './SupabaseSettings.css';

function SupabaseSettings() {
  const [configured, setConfigured] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [email, setEmail] = useState('');

  useEffect(() => {
    window.cloudyAPI.supabaseStatus().then((s: any) => {
      setConfigured(s.configured);
      setLoggedIn(s.loggedIn);
    });
  }, []);

  // Re-check status when window gains focus
  useEffect(() => {
    const handler = () => {
      window.cloudyAPI.supabaseStatus().then((s: any) => {
        setConfigured(s.configured);
        setLoggedIn(s.loggedIn);
        if (s.loggedIn && s.email) setEmail(s.email);
      });
    };
    window.addEventListener('focus', handler);
    return () => window.removeEventListener('focus', handler);
  }, []);

  const handleLogout = async () => {
    await window.cloudyAPI.supabaseLogout();
    setLoggedIn(false);
    setEmail('');
  };

  return (
    <div className="sidebar-sync-row">
      <FiCloud size={12} />
      {loggedIn ? (
        <>
          <span className="sidebar-sync-status online">Syncing</span>
          <span className="sidebar-sync-email">{email || 'Logged in'}</span>
          <button className="sidebar-sync-logout" onClick={handleLogout} title="Logout"><FiLogOut size={10} /></button>
        </>
      ) : configured ? (
        <span className="sidebar-sync-status offline">Not signed in</span>
      ) : (
        <span className="sidebar-sync-status offline">No cloud config</span>
      )}
    </div>
  );
}

export default SupabaseSettings;
