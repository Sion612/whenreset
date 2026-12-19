// Capture only the authored bilingual labels. User input and external text are
// never part of this list.
export function staticLabels() {
  const labels = [...document.querySelectorAll<HTMLElement>('[data-en]')].map(node =>
    ({ node, cn: node.textContent!, en: node.dataset.en! }));
  const aria = [...document.querySelectorAll<HTMLElement>('[data-aria]')].map(node =>
    ({ node, cn: node.getAttribute('aria-label')!, en: node.dataset.aria! }));
  return (zh: boolean) => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    for (const {node,cn,en} of labels) node.textContent = zh ? cn : en;
    for (const {node,cn,en} of aria) node.setAttribute('aria-label', zh ? cn : en);
  };
}
