(function () {
  'use strict';
  if (sessionStorage.getItem('xm_splash_played_v3')) return;
  sessionStorage.setItem('xm_splash_played_v3', '1');

  // صورة سوداء 1x1 لمنع ظهور أيقونة التشغيل الرمادية الافتراضية في Android WebView نهائياً
  const BLACK_POSTER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const wrap = document.createElement('div');
  wrap.id = 'xm-html-splash';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;align-items:center;justify-content:center;opacity:1;transition:opacity 0.38s ease;overflow:hidden;';

  const vid = document.createElement('video');
  vid.src = 'x-splash-16x9.mp4';
  vid.poster = BLACK_POSTER;
  vid.playsInline = true;
  vid.setAttribute('playsinline', '');
  vid.setAttribute('webkit-playsinline', '');
  vid.autoplay = true;
  vid.preload = 'auto';
  vid.controls = false;
  vid.disablePictureInPicture = true;
  // إخفاء العنصر حتى يبدأ عرض أول إطار حقيقي من الفيديو
  vid.style.cssText = 'width:100%;height:100%;max-width:100vw;max-height:100vh;object-fit:contain;background:#000;pointer-events:none;opacity:0;transition:opacity 0.12s ease;';

  wrap.appendChild(vid);

  let closed = false, revealed = false;
  function revealVideo() {
    if (revealed || closed) return;
    revealed = true;
    vid.style.opacity = '1';
  }

  function closeSplash() {
    if (closed) return;
    closed = true;
    wrap.style.opacity = '0';
    setTimeout(() => {
      try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) {}
      wrap.remove();
    }, 400);
  }

  vid.addEventListener('timeupdate', () => {
    if (vid.currentTime > 0.02) revealVideo();
  });
  vid.addEventListener('playing', () => setTimeout(revealVideo, 40));
  wrap.addEventListener('click', closeSplash);
  vid.addEventListener('ended', closeSplash);
  vid.addEventListener('error', closeSplash);
  setTimeout(closeSplash, 5200);

  function mount() {
    (document.body || document.documentElement).appendChild(wrap);
    const p = vid.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        vid.muted = true;
        vid.play().catch(closeSplash);
      });
    }
  }

  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
