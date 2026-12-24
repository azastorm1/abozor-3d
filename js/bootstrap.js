// Catch failures before main.js can initialize (including unavailable WebGL).
import('./main.js').catch(error => {
  console.error(error);
  const loader = document.querySelector('#loader');
  loader.replaceChildren();
  const text = document.createElement('p');
  text.textContent = 'Не удалось запустить 3D / 3D ishga tushmadi. Проверьте WebGL и обновите браузер.';
  const retry = document.createElement('button');
  retry.className = 'btn accent'; retry.textContent = 'Повторить / Qayta urinish';
  retry.onclick = () => location.reload();
  loader.append(text, retry);
});
