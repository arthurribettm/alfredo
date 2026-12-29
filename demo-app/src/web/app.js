const menu = document.getElementById('menu');
menu?.addEventListener('click', () => menu.setAttribute('aria-expanded', String(document.body.classList.toggle('open'))));

const summary = document.getElementById('summary');
if (summary) {
  const data = JSON.parse(summary.dataset.summary);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link';
  button.textContent = 'Copy summary';
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(Object.entries(data).map(([k, v]) => `${k}: ${v}`).join('\n'));
    button.textContent = 'Copied';
  });
  summary.append(button);
}
