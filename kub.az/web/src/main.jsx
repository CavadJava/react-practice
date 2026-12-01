import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import KubHome from './pages/KubHome.jsx';
import Search from './pages/Search.jsx';
import ListingDetail from './pages/ListingDetail.jsx';
import NewListing from './pages/NewListing.jsx';
import NotFound from './pages/NotFound.jsx';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<KubHome />} />
          <Route path="demo" element={<Home />} />
          <Route path="elanlar" element={<Search />} />
          <Route path="elan/:id" element={<ListingDetail />} />
          <Route path="yeni-elan" element={<NewListing />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
