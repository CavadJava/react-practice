import { Routes, Route } from 'react-router-dom';
import TopNav from './components/TopNav.jsx';
import Home from './components/Home.jsx';
import DocPage from './components/DocPage.jsx';

export default function App() {
  return (
    <>
      <TopNav />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/:section/*" element={<DocPage />} />
      </Routes>
    </>
  );
}
