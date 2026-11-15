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

export function contentUrl(filePath) {
  return `/content/${filePath.split('/').map(encodeURIComponent).join('/')}.md`;
}

export function routeUrl(path) {
  return `/${path.split('/').map(encodeURIComponent).join('/')}`;
}
