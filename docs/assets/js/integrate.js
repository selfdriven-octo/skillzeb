/* skillzeb.io — integrate page: pointing at a step highlights it in the diagram */
(function () {
  'use strict';
  const box = document.getElementById('integration');
  const steps = document.getElementById('flow-steps');
  if (!box || !steps) return;
  const set = (s) => { if (s) box.dataset.active = s; else delete box.dataset.active; };
  steps.querySelectorAll('li[data-step]').forEach((li) => {
    li.addEventListener('mouseenter', () => set(li.dataset.step));
    li.addEventListener('focusin', () => set(li.dataset.step));
  });
  steps.addEventListener('mouseleave', () => { if (!steps.contains(document.activeElement)) set(''); });
  steps.addEventListener('focusout', (e) => { if (!steps.contains(e.relatedTarget)) set(''); });
  // markers in the diagram work the other way round
  box.querySelectorAll('.flow [data-m]').forEach((m) => {
    m.style.cursor = 'pointer';
    m.addEventListener('mouseenter', () => set(m.dataset.m));
    m.addEventListener('mouseleave', () => set(''));
  });
})();
