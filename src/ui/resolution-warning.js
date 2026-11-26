import { button, element } from './index.js';
import './resolution-warning.css';

export function createResolutionWarning() {
  const message = element('p', { className: 'resolution-warning__message' });
  const root = element('div', { className: 'resolution-warning', attributes: { hidden: '' } }, [
    element('section', { className: 'resolution-warning__card', attributes: {
      role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'resolution-warning-title',
      'aria-describedby': 'resolution-warning-message'
    } }, [
      element('h2', { text: 'Reduce texture resolution',
        attributes: { id: 'resolution-warning-title' } }),
      message,
      element('div', { className: 'resolution-warning__actions' }, [
        button({ label: 'Cancel', variant: 'ghost', onClick: () => close(false) }),
        button({ label: 'Confirm', variant: 'primary', onClick: () => close(true) })
      ])
    ])
  ]);
  message.id = 'resolution-warning-message';
  let resolve = null;
  function close(confirmed) {
    root.hidden = true;
    resolve?.(confirmed);
    resolve = null;
  }
  function open(current, next) {
    message.textContent = `Changing from ${current} × ${current} to ${next} × ${next} ` +
      'will reduce image quality. Continue?';
    root.hidden = false;
    root.querySelector('button')?.focus();
    return new Promise((done) => { resolve = done; });
  }
  root.addEventListener('pointerdown', (event) => {
    if (event.target === root) close(false);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(false);
    }
  });
  return { element: root, open };
}
