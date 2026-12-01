import tree from './tree.json';
import { buildNav } from '../config/nav.js';

export const sections = tree;
export const navGroups = buildNav(tree);

export const nodesByPath = new Map();
(function index(nodes) {
  for (const n of nodes) {
    nodesByPath.set(n.path, n);
    if (n.type === 'folder') index(n.children);
  }
})(tree);

export function groupOfSection(sectionName) {
  return navGroups.find((g) => g.items.some((s) => s.name === sectionName));
}

// Vite's static server rejects %2B/%2C, so keep + and , literal and encode only unsafe chars.
function encodePath(path) {
  return path
    .split('/')
    .map((seg) => encodeURI(seg).replace(/#/g, '%23').replace(/\?/g, '%3F'))
    .join('/');
}

export function contentUrl(filePath) {
  return `/content/${encodePath(filePath)}.md`;
}

export function routeUrl(path) {
  return `/${encodePath(path)}`;
}

// Bölmənin bütün dərslərini (fayllarını) sol menyu sırası ilə qaytarır
export function flatFiles(section) {
  const out = [];
  (function walk(nodes) {
    for (const n of nodes) {
      if (n.type === 'file') out.push(n);
      else if (n.children) walk(n.children);
    }
  })(section.children || []);
  return out;
}
