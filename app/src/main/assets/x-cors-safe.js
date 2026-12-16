/* === x$ Standalone CORS-Safe Media & Taint Guard (Images + Videos on file://) === */
(function () {
  'use strict';

  const imgCache = new Map();
  const imgPending = new Map();
  const vidDataCache = new Map();
  const safeCache = new WeakMap();

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  function fetchImgDataUrl(url) {
    if (imgCache.has(url)) return Promise.resolve(imgCache.get(url));
    if (imgPending.has(url)) return imgPending.get(url);
    const p = fetch(url, { mode: 'cors', cache: 'force-cache' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then(blobToDataUrl)
      .then(du => { imgCache.set(url, du); imgPending.delete(url); return du; })
      .catch(() => { imgPending.delete(url); return ''; });
    imgPending.set(url, p);
    return p;
  }

  // 1) تحويل صور الإنترنت تلقائياً إلى data: محلي
  const imgDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (imgDesc && imgDesc.set && imgDesc.get) {
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: true,
      get() { return this.__xmOrigUrl || imgDesc.get.call(this); },
      set(val) {
        safeCache.delete(this);
        if (typeof val === 'string' && /^https?:\/\//i.test(val)) {
          this.__xmOrigUrl = val;
          if (imgCache.has(val)) { imgDesc.set.call(this, imgCache.get(val)); return; }
          const img = this;
          fetchImgDataUrl(val).then(du => {
            if (du && img.__xmOrigUrl === val) {
              safeCache.delete(img);
              imgDesc.set.call(img, du);
            }
          });
          return;
        }
        this.__xmOrigUrl = '';
        imgDesc.set.call(this, val);
      }
    });
  }

  // 2) تحويل الفيديوهات (حتى 35MB) إلى data: على بروتوكول file:// حتى لا تلوّث الكانفاس أبداً
  const vidDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  if (vidDesc && vidDesc.set && vidDesc.get) {
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      enumerable: true,
      get() { return this.__xmOrigVidUrl || vidDesc.get.call(this); },
      set(val) {
        safeCache.delete(this);
        if (this.tagName === 'VIDEO' && typeof val === 'string' && val && !val.startsWith('data:')) {
          this.__xmOrigVidUrl = val;
          this.crossOrigin = 'anonymous';
          if (vidDataCache.has(val)) {
            vidDesc.set.call(this, vidDataCache.get(val));
            return;
          }
          // نضبط الرابط فوراً للمعاينة، وبالتوازي نحوّله لـ data: آمن للتصدير إذا كان حجمه <= 35MB
          vidDesc.set.call(this, val);
          if (location.protocol === 'file:') {
            const el = this;
            fetch(val)
              .then(r => r.blob())
              .then(b => (b.size <= 35 * 1024 * 1024 ? blobToDataUrl(b) : ''))
              .then(du => {
                if (du && el.__xmOrigVidUrl === val) {
                  vidDataCache.set(val, du);
                  safeCache.delete(el);
                  const cur = el.currentTime || 0;
                  vidDesc.set.call(el, du);
                  el.addEventListener('loadeddata', () => { try { el.currentTime = cur; } catch (e) {} }, { once: true });
                }
              })
              .catch(() => {});
          }
          return;
        }
        this.__xmOrigVidUrl = '';
        vidDesc.set.call(this, val);
      }
    });
  }

  // 3) درع فحص سريع قبل drawImage يمنع أي عنصر ملوّث من تسميم لوحة التصدير
  const probeCv = document.createElement('canvas');
  probeCv.width = 1; probeCv.height = 1;
  const probeCtx = probeCv.getContext('2d', { willReadFrequently: true });
  const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;

  function isElementSafe(src) {
    if (!src) return true;
    const tag = src.tagName;
    if (tag !== 'IMG' && tag !== 'VIDEO') return true;
    if (tag === 'IMG' && (!src.complete || !src.naturalWidth)) return false;
    if (tag === 'VIDEO' && src.readyState < 2) return false;
    if (safeCache.has(src)) return safeCache.get(src);
    try {
      probeCtx.clearRect(0, 0, 1, 1);
      origDrawImage.call(probeCtx, src, 0, 0, 1, 1);
      probeCtx.getImageData(0, 0, 1, 1);
      safeCache.set(src, true);
      return true;
    } catch (e) {
      safeCache.set(src, false);
      return false;
    }
  }

  CanvasRenderingContext2D.prototype.drawImage = function (src) {
    if (window.__xmExporting && !isElementSafe(src)) return;
    return origDrawImage.apply(this, arguments);
  };

  window.__xmCorsSafeCache = imgCache;
  window.__xmVidDataCache = vidDataCache;
})();
