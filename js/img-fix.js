const uploads = /^https?:\/\/(www\.)?atleticametralha\.com\.br\/wp-content\/uploads\//i;
const hosted = /\.vercel\.app$/.test(location.hostname) || /atleticametralha/.test(location.hostname);
const timeout = 15000;
const checked = new Map();

export function optImg(url, width = 1080) {
  if (!hosted || !uploads.test(url) || /\.(svg|gif)($|\?)/i.test(url)) return url;
  return '/_vercel/image?url=' + encodeURIComponent(url) + '&w=' + width + '&q=75';
}

function probe(url) {
  if (!checked.has(url)) {
    checked.set(url, new Promise(resolve => {
      const image = new Image();
      const timer = setTimeout(() => resolve(false), timeout);
      image.onload = image.onerror = () => {
        clearTimeout(timer);
        resolve(image.naturalWidth > 0);
      };
      image.src = url;
    }));
  }
  return checked.get(url);
}

function fixBackground(element) {
  const background = element.style?.backgroundImage;
  if (!background?.includes('url(')) return;
  const urls = [];
  const next = background.replace(/url\((['"]?)(https?:\/\/[^'")]+)\1\)/g, (match, quote, url) => {
    const optimized = optImg(url, element.offsetWidth > 700 ? 1920 : 1080);
    urls.push(optimized);
    return optimized === url ? match : 'url("' + optimized + '")';
  });
  if (background !== next) element.style.backgroundImage = next;
  for (const url of urls) {
    probe(url).then(ok => {
      if (!ok && element.isConnected && element.style.backgroundImage.includes(url)) element.classList.add('img-failed');
    });
  }
}

function markImage(image, failed) {
  image.classList.toggle('img-failed', failed);
  image.parentElement?.classList.toggle('img-failed', failed);
}

// O prazo começa quando a foto se aproxima da área visível.
const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    const src = target.src;
    setTimeout(() => {
      if (target.isConnected && target.src === src && !target.naturalWidth) markImage(target, true);
    }, timeout);
  }
}, { rootMargin: '200px' }) : null;

const tracked = new WeakSet();
function fixImage(image) {
  const src = image.getAttribute('src');
  const optimized = optImg(src, image.width && image.width < 300 ? 640 : 1080);
  if (optimized !== src) image.src = optimized;
  if (!tracked.has(image)) {
    tracked.add(image);
    if (!image.loading) image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => markImage(image, true));
    image.addEventListener('load', () => markImage(image, false));
  }
  if (image.complete) markImage(image, !image.naturalWidth);
  else observer?.observe(image);
}

function scan(root) {
  if (!(root instanceof Element)) return;
  if (root.matches('img[src]')) fixImage(root);
  fixBackground(root);
  root.querySelectorAll('img[src]').forEach(fixImage);
  root.querySelectorAll('[style*="url("]').forEach(fixBackground);
}

export function startImageFix() {
  scan(document.body);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'childList') change.addedNodes.forEach(scan);
      else if (change.attributeName === 'style') fixBackground(change.target);
      else if (change.target.matches('img[src]')) fixImage(change.target);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'src'] });
}
startImageFix();
