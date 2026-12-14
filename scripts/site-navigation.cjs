// Shared header and footer links. No client-side navigation script.
const mainRoutes = Object.freeze([
  ['/claim/', 'Check a claim'],
  ['/board/', 'Find a token'],
  ['/compare/', 'Compare quotes'],
]);
const reading = Object.freeze([
  ['/flow/', 'Transaction study'],
  ['/flow/check/', 'Check a pool'],
  ['/method/', 'Methodology'],
  ['/evidence/', 'Evidence'],
]);
const navigationCSS = '<link rel="stylesheet" href="/assets/access-nav.css?v=1">';
const anchor = ([href, label], current) =>
  `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`;
const primaryNavigation = (current = '') =>
  '<nav class="access-task-nav" aria-label="Main navigation">' +
  mainRoutes.map(link => anchor(link, current)).join('') + '</nav>';
const researchNavigation = ({ existing = [], current = '' } = {}) =>
  '<nav class="access-research-footer" aria-label="Additional research"><strong>Research and sources</strong>' +
  reading.filter(([href]) => !existing.includes(href)).map(link => anchor(link, current)).join('') + '</nav>';
module.exports = { navigationCSS, primaryNavigation, researchNavigation };
