// Client for community-service (questions, replies, likes). Production serves
// it same-origin under /api/community (Caddy proxy); Vite proxies it in dev.
import { authToken } from './auth.js';

const BASE = (import.meta.env.VITE_COMMUNITY_BASE_URL || '') + '/api/community';

async function call(path, options = {}) {
  const token = authToken();
  if (!token) throw new Error('Giriş tələb olunur');
  let res;
  try {
    res = await fetch(BASE + path, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error('Community serverinə qoşulmaq olmadı');
  }
  if (res.status === 204) return null;
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok || !body?.success) throw new Error(body?.error || 'Əməliyyat alınmadı');
  return body.data;
}

// opts: { topic, author, q, sort: new|top|unanswered|solved, offset, limit } → { items, total, has_more }
export const listPosts = (opts = {}) => {
  const qs = new URLSearchParams();
  Object.entries(opts).forEach(([k, v]) => v !== undefined && v !== '' && v !== null && qs.set(k, v));
  const s = qs.toString();
  return call(`/posts${s ? `?${s}` : ''}`);
};
export const getPost = (id) => call(`/posts/${id}`).then((p) => ({ ...p, replies: p.replies || [] }));
// extra: { kind: 'interview', difficulty, model_answer } for admin interview questions
export const createPost = (topic, title, body, extra = {}) =>
  call('/posts', { method: 'POST', body: JSON.stringify({ topic, title, body, ...extra }) });
export const editPost = (id, title, body, extra = {}) =>
  call(`/posts/${id}`, { method: 'PUT', body: JSON.stringify({ title, body, ...extra }) });
export const reviewReply = (id, score, feedback) =>
  call(`/replies/${id}/review`, { method: 'PUT', body: JSON.stringify({ score, feedback }) });
export const deletePost = (id) => call(`/posts/${id}`, { method: 'DELETE' });
export const createReply = (id, body) =>
  call(`/posts/${id}/replies`, { method: 'POST', body: JSON.stringify({ body }) });
export const editReply = (id, body) => call(`/replies/${id}`, { method: 'PUT', body: JSON.stringify({ body }) });
export const deleteReply = (id) => call(`/replies/${id}`, { method: 'DELETE' });
export const toggleLike = (id) => call(`/posts/${id}/like`, { method: 'POST' });
export const solvePost = (id, replyId) =>
  call(`/posts/${id}/solve`, { method: 'POST', body: JSON.stringify({ reply_id: replyId }) });
export const getStats = () => call('/stats');
export const getMe = () => call('/me');
export const updateMe = (nick) => call('/me', { method: 'PUT', body: JSON.stringify({ nick }) });
export const getUser = (nick) => call(`/users/${encodeURIComponent(nick)}`);
export const toggleBookmark = (id) => call(`/posts/${id}/bookmark`, { method: 'POST' });
export const getActivity = () => call('/me/activity');
