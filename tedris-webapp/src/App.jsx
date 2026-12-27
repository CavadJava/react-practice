import { useSyncExternalStore } from 'react';
import { Routes, Route } from 'react-router-dom';
import TopNav from './components/TopNav.jsx';
import Home from './components/Home.jsx';
import DocPage from './components/DocPage.jsx';
import LoginPage from './components/LoginPage.jsx';
import AdminPage from './components/AdminPage.jsx';
import InterviewPage from './components/InterviewPage.jsx';
import CommunityPage from './components/CommunityPage.jsx';
import { isAuthenticated, subscribe, profileLabel } from './auth.js';
import { dailyLine } from './dailyLine.js';
import FocusTimer from './components/FocusTimer.jsx';
import FocusStats from './components/FocusStats.jsx';

export default function App() {
  const authed = useSyncExternalStore(subscribe, isAuthenticated);

  if (!authed) return <LoginPage />;

  return (
    <>
      <TopNav />
      <div className="profile-bar">
        <strong>{profileLabel()}</strong>
        <span>{dailyLine()}</span>
        <FocusStats />
      </div>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/interview" element={<InterviewPage />} />
        <Route path="/interview/:mod" element={<InterviewPage />} />
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/community/post/:id" element={<CommunityPage />} />
        <Route path="/community/me" element={<CommunityPage view="me" />} />
        <Route path="/community/u/:nick" element={<CommunityPage />} />
        <Route path="/:section/*" element={<DocPage />} />
      </Routes>
      <FocusTimer />
    </>
  );
}
