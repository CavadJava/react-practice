import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="empty">
      <div className="empty__icon">404</div>
      <h3>Səhifə tapılmadı</h3>
      <Link to="/" className="btn btn--primary">Ana səhifəyə qayıt</Link>
    </div>
  );
}
