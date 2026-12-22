(function(root, factory) {
  const api = factory(typeof window !== 'undefined' ? window.IMAGE_MANIFEST || {} : {});
  if (typeof module === 'object' && module.exports) module.exports = {...api, withManifest: factory};
  else root.ResponsiveImages = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function(manifest) {
  'use strict';
  // Keep the exact local crop available if the image domain is unreachable.
  const local = new Map();
  for (const entry of Object.values(manifest)) {
    for (const item of entry.webp || []) {
      if (item.cdn) local.set(item.cdn, item.path);
    }
  }
  let offline = false;
  const candidate = item => offline ? item.path : item.cdn || item.path;
  if (local.size && typeof window !== 'undefined') window.addEventListener('error', event => {
    const image = event.target;
    const path = local.get(image?.currentSrc);
    if (!path) return;
    event.stopImmediatePropagation();
    offline = true;
    const picture = image.parentElement;
    if (picture?.tagName === 'PICTURE') {
      picture.querySelectorAll('source').forEach(node => node.removeAttribute('srcset'));
      picture._deviceCoverMarkup = '';
    }
    image.removeAttribute('srcset');
    image.src = '/' + path;
  }, true);
  const escape = value => String(value).replace(/[&"<>]/g, c => ({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
  const focal = value => ['center','top','bottom','left','right'].includes(value) ? value : 'center';
  function variants(path) { return manifest[path] && manifest[path].webp || []; }
  function source(path, width) { const items=variants(path); return (items.find(item=>item.width>=width) || items.at(-1) || {}).path || path; }
  function attributes(path, focus, options = {}) {
    const items=variants(path);
    const prefix = options.deferred ? 'data-deferred-' : '';
    const sizes = options.sizes || '(max-width: 600px) calc(100vw - 32px), (max-width: 1000px) 45vw, 380px';
    return prefix + 'src="' + escape(source(path, options.sizes ? 320 : 640)) + '"' +
      (items.length ? ' ' + prefix + 'srcset="' + items.map(item=>escape(candidate(item))+' '+item.width+'w').join(', ') + '" sizes="' + escape(sizes) + '"' : '') +
      ' style="object-position:' + focal(focus) + '"';
  }
  const deviceSlots = [
    ['coverSmallPhone', '(width < 390px)'],
    ['coverLargePhone', '(390px <= width < 768px)'],
    ['coverTablet', '(768px <= width < 1100px)'],
    ['coverDesktop', '(width >= 1100px)'],
  ];
  const safeCover = path => typeof path === 'string' &&
    /^images\/(?:[a-z0-9_-]+\/)*[a-z0-9_ .()-]+\.(?:jpe?g|png|webp|avif)$/i.test(path) &&
    !path.includes('..');

  function deviceImage(covers, win) {
    if (!covers || !win?.matchMedia) return '';
    const slot = deviceSlots.find(([field, media]) =>
      safeCover(covers[field]) && win.matchMedia(media).matches
    );
    return slot ? covers[slot[0]] : '';
  }

  function normalizeDeviceImages(covers) {
    return Object.fromEntries(deviceSlots
      .filter(([field]) => safeCover(covers?.[field]))
      .map(([field]) => [field, covers[field]]));
  }

  function deviceSources(covers, options = {}, imageManifest = manifest) {
    const prefix = options.deferred ? 'data-deferred-' : '';
    const sizes = options.sizes || '(max-width: 600px) calc(100vw - 32px), (max-width: 1000px) 45vw, 380px';
    const avifSource=(path,media='')=>{
      const sources=imageManifest[path]?.avif;
      if(!options.preferAvif||!sources?.length)return '';
      const set=sources.map(item=>escape(item.path)+' '+item.width+'w').join(', ');
      return '<source type="image/avif" '+(media?'data-device-cover media="'+escape(media)+'" ':'')+
        prefix+'srcset="'+set+'" sizes="'+escape(sizes)+'">';
    };
    return deviceSlots.map(([field, media]) => {
      const placement = options.placement === 'card' ? 'card' : 'page';
      const override = covers?.[placement + 'C' + field.slice(1)];
      const path = safeCover(override) ? override : covers?.[field];
      if (!safeCover(path)) return '';
      const variants = imageManifest[path]?.webp || [];
      const srcset = variants.length
        ? variants.map(item => escape(candidate(item)) + ' ' + item.width + 'w').join(', ')
        : escape(encodeURI(path));
      return avifSource(path,media)+'<source data-device-cover media="' + escape(media) + '" ' +
        prefix + 'srcset="' + srcset + '" sizes="' + escape(sizes) + '">';
    }).join('')+avifSource(options.defaultImage);
  }

  function set(image,path,options) {
    if(!image) return;
    options=options||{};
    image.removeAttribute('srcset');
    const items=variants(path);
    const covers=deviceSources(options.covers, options);
    if (covers && image.parentElement?.tagName !== 'PICTURE' && image.parentElement) {
      const picture=image.ownerDocument.createElement('picture');
      image.parentElement.insertBefore(picture,image);
      picture.append(image);
    }
    const coverPicture=image.parentElement?.tagName==='PICTURE' ? image.parentElement : null;
    if (coverPicture && coverPicture._deviceCoverMarkup !== covers) {
      coverPicture.querySelectorAll('source[data-device-cover]').forEach(node=>node.remove());
      if(covers) coverPicture.insertAdjacentHTML('afterbegin',covers);
      coverPicture._deviceCoverMarkup=covers;
      image.onerror=covers ? () => {
        coverPicture.querySelectorAll('source[data-device-cover]').forEach(node=>node.remove());
        coverPicture._deviceCoverMarkup='';
        image.onerror=null;
      } : null;
    }
    if(options.avif && image.ownerDocument && image.parentElement){
      let picture=image.parentElement;
      if(picture.tagName!=='PICTURE'){
        picture=image.ownerDocument.createElement('picture');
        image.parentElement.insertBefore(picture,image);picture.append(image);
      }
      let avif=picture.querySelector('source[data-responsive-avif]');
      const candidates=manifest[path]?.avif||[];
      if(candidates.length){
        if(!avif){avif=image.ownerDocument.createElement('source');avif.dataset.responsiveAvif='';avif.type='image/avif';picture.insertBefore(avif,image);}
        avif.srcset=candidates.map(item=>item.path+' '+item.width+'w').join(', ');
        avif.sizes=options.sizes||'(max-width:767px) 100vw, 70vw';
      }else if(avif){avif.remove();}
    }
    if(items.length) {
      image.srcset=items.map(item=>candidate(item)+' '+item.width+'w').join(', ');
      image.sizes=options.sizes||'(max-width: 767px) 100vw, 70vw';
    }
    image.style.objectPosition=focal(options.focal);
    image.decoding='async';
    image.loading=options.eager?'eager':'lazy';
    image.fetchPriority=options.eager?'high':'auto';
    image.src=source(path,options.eager?960:640);
  }
  function observeDeferred(container) {
    container._deferredImages?.disconnect();
    const images = container.querySelectorAll('img[data-deferred-src]');
    const load = image => {
      if (image.parentElement?.tagName === 'PICTURE') {
        image.parentElement.querySelectorAll('source[data-deferred-srcset]').forEach(node => {
          node.srcset = node.dataset.deferredSrcset;
          delete node.dataset.deferredSrcset;
        });
      }
      if (image.dataset.deferredSrcset) image.srcset = image.dataset.deferredSrcset;
      image.src = image.dataset.deferredSrc;
      delete image.dataset.deferredSrcset;
      delete image.dataset.deferredSrc;
    };
    const Observer = container.ownerDocument?.defaultView?.IntersectionObserver;
    if (!Observer) { images.forEach(load); return; }
    const observer = new Observer(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        load(entry.target);
      }
    }, { rootMargin: '120px 0px' });
    container._deferredImages = observer;
    images.forEach(image => observer.observe(image));
  }
  return {source, attributes, set, focal, observeDeferred, deviceSources, normalizeDeviceImages, deviceImage};
}));
