// 商品详情页：用一层自己的图库覆盖原主图轮播
// 原因：分享链接进入时 react-slick 会停到最后一张，slickGoTo(0) 一滚动就被页面重渲染打回去
(() => {
  if (window.__ttsProductGalleryV2) return;
  window.__ttsProductGalleryV2 = true;

  const STYLE_ID = 'tts-gallery-style';
  let boxEl = null;
  let lastSig = '';
  let rectAt = 0;
  let targetSlider = null;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      #tts-gallery {
        position: fixed; z-index: 6; background: #fff; display: none;
        flex-direction: column; overflow: hidden; border-radius: 8px;
        font-family: -apple-system, "Microsoft YaHei", sans-serif;
      }
      #tts-gallery.on { display: flex; }
      #tts-gallery .tts-main {
        position: relative; flex: 1; min-height: 0;
        display: flex; align-items: center; justify-content: center; background: #fff;
      }
      #tts-gallery .tts-main img {
        max-width: 100%; max-height: 100%; object-fit: contain; display: block;
      }
      #tts-gallery .tts-count {
        position: absolute; right: 12px; bottom: 12px; background: rgba(0,0,0,.45);
        color: #fff; font-size: 12px; font-weight: 500; padding: 2px 8px; border-radius: 10px;
      }
      #tts-gallery .tts-nav {
        position: absolute; top: 50%; transform: translateY(-50%);
        width: 32px; height: 32px; border-radius: 50%; border: 0;
        background: rgba(0,0,0,.35); color: #fff; font-size: 20px; line-height: 1;
        cursor: pointer; display: flex; align-items: center; justify-content: center;
      }
      #tts-gallery .tts-nav:hover { background: rgba(0,0,0,.55); }
      #tts-gallery .tts-prev { left: 8px; }
      #tts-gallery .tts-next { right: 8px; }
      #tts-gallery .tts-thumbs {
        display: flex; gap: 6px; padding: 8px; background: #fff; overflow-x: auto;
        border-top: 1px solid #f0f0f0; flex: 0 0 auto;
      }
      #tts-gallery .tts-thumbs img {
        width: 44px; height: 44px; object-fit: cover; border-radius: 6px;
        opacity: .55; cursor: pointer; border: 2px solid transparent; flex: 0 0 auto;
      }
      #tts-gallery .tts-thumbs img.on { opacity: 1; border-color: #7c3aed; }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  function findSlider() {
    const sliders = [...document.querySelectorAll('.slick-slider')];
    if (!sliders.length) return null;
    return sliders.find((s) => /\d+\s*\/\s*\d+/.test(s.innerText || '')) || null;
  }

  function imagesOf(slider) {
    const list = [...slider.querySelectorAll('.slick-slide img')]
      .map((i) => i.currentSrc || i.src)
      .filter((u) => u && /^https?:/.test(u));
    return [...new Set(list)];
  }

  function build(imgs) {
    injectStyle();
    if (boxEl) boxEl.remove();
    boxEl = document.createElement('div');
    boxEl.id = 'tts-gallery';

    const main = document.createElement('div');
    main.className = 'tts-main';
    const img = document.createElement('img');
    const count = document.createElement('div');
    count.className = 'tts-count';
    const prev = document.createElement('button');
    prev.className = 'tts-nav tts-prev';
    prev.textContent = '‹';
    const next = document.createElement('button');
    next.className = 'tts-nav tts-next';
    next.textContent = '›';
    main.append(img, count, prev, next);

    const thumbs = document.createElement('div');
    thumbs.className = 'tts-thumbs';

    let idx = 0;
    const show = (i) => {
      idx = (i + imgs.length) % imgs.length;
      img.src = imgs[idx];
      count.textContent = `${idx + 1} / ${imgs.length}`;
      [...thumbs.children].forEach((t, k) => t.classList.toggle('on', k === idx));
    };
    imgs.forEach((u, i) => {
      const t = document.createElement('img');
      t.src = u;
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        show(i);
      });
      thumbs.appendChild(t);
    });
    prev.addEventListener('click', (e) => {
      e.stopPropagation();
      show(idx - 1);
    });
    next.addEventListener('click', (e) => {
      e.stopPropagation();
      show(idx + 1);
    });

    boxEl.append(main, thumbs);
    (document.body || document.documentElement).appendChild(boxEl);
    show(0);
  }

  function place() {
    if (!boxEl || !targetSlider) return;
    const r = targetSlider.getBoundingClientRect();
    if (r.width < 50 || r.height < 50) {
      boxEl.classList.remove('on');
      return;
    }
    boxEl.style.left = `${Math.round(r.left)}px`;
    boxEl.style.top = `${Math.round(r.top)}px`;
    boxEl.style.width = `${Math.round(r.width)}px`;
    boxEl.style.height = `${Math.round(r.height)}px`;
    boxEl.classList.add('on');
    rectAt = Date.now();
  }

  function ensure() {
    const slider = findSlider();
    if (!slider) {
      if (boxEl) {
        boxEl.classList.remove('on');
        targetSlider = null;
      }
      return;
    }
    const imgs = imagesOf(slider);
    if (!imgs.length) return;

    const sig = imgs.join('|');
    targetSlider = slider;
    if (!boxEl || sig !== lastSig || !boxEl.isConnected) {
      lastSig = sig;
      build(imgs);
    }
    place();
  }

  // 滚动/缩放时跟着原图位置走
  const onScroll = () => {
    if (!boxEl || !targetSlider) return;
    if (Date.now() - rectAt < 16) return;
    place();
  };
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll);

  // 页面重渲染/切商品/图库晚加载都能兜住
  setInterval(ensure, 700);
  ensure();
})();
