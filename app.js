(() => {
  const C = window.CATALOG;
  if (!C) return;

  let activeCat = 'All';
  let searchQuery = '';
  let activeMediaTab = 'videos';
  let videoObserver = null;
  let pipObserver = null;
  let pipDismissed = false;
  let modalOpen = false;

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  function copyText(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      if (!btn) return;
      const prev = btn.textContent;
      btn.textContent = 'Copiado';
      setTimeout(() => (btn.textContent = prev), 1400);
    }).catch(() => {});
  }

  function pauseAllVideos(except = null) {
    document.querySelectorAll('video').forEach((v) => {
      if (v !== except) v.pause();
    });
  }

  function resumeVisiblePreviews() {
    if (modalOpen) return;
    document.querySelectorAll('video[data-auto="1"]').forEach((v) => {
      const r = v.getBoundingClientRect();
      const inView = r.bottom > -120 && r.top < window.innerHeight + 120;
      if (inView) {
        if (!v.getAttribute('src') && v.dataset.src) v.setAttribute('src', v.dataset.src);
        v.muted = true;
        v.play().catch(() => {});
      }
    });
  }

  // Only one unmuted/controlled video plays at a time
  document.addEventListener(
    'play',
    (e) => {
      const target = e.target;
      if (!(target instanceof HTMLVideoElement)) return;
      if (target.dataset.auto !== '1') {
        pauseAllVideos(target);
      }
    },
    true
  );

  // Smooth lazy autoplay for all inline <video data-auto="1"> elements
  function setupVideoObserver() {
    if (videoObserver) videoObserver.disconnect();
    const videos = document.querySelectorAll('video[data-auto="1"]');
    if (!('IntersectionObserver' in window)) {
      if (!modalOpen) {
        videos.forEach((v) => {
          if (!v.src && v.dataset.src) v.src = v.dataset.src;
          v.muted = true;
          v.play().catch(() => {});
        });
      }
      return;
    }
    videoObserver = new IntersectionObserver(
      (entries) => {
        if (modalOpen) return;
        entries.forEach((entry) => {
          const v = entry.target;
          if (entry.isIntersecting) {
            if (!v.getAttribute('src') && v.dataset.src) {
              v.setAttribute('src', v.dataset.src);
            }
            v.muted = true;
            v.play().catch(() => {});
          } else {
            v.pause();
          }
        });
      },
      { rootMargin: '180px 0px', threshold: 0.05 }
    );
    videos.forEach((v) => videoObserver.observe(v));
  }

  function mediaBlock(l, eager = false) {
    const vidSrc = l.webVideo || l.mediaRemote;
    if (l.mediaType === 'video' && vidSrc) {
      return `<video data-auto="1" ${eager ? `src="${esc(vidSrc)}"` : `data-src="${esc(vidSrc)}"`} poster="${esc(l.poster || '')}" autoplay muted loop playsinline preload="${eager ? 'metadata' : 'none'}"></video>`;
    }
    return `<img src="${esc(l.poster)}" alt="${esc(l.title)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" />`;
  }

  // 1. COVER COLLAGE (4 featured LIVE video lessons)
  function renderCover() {
    const collageEl = document.getElementById('cover-collage');
    const featuredIdx = [0, 3, 9, 10]; // All 4 have local web videos
    collageEl.innerHTML = featuredIdx
      .map((i) => C.lessons[i])
      .filter(Boolean)
      .map(
        (l) => `
      <div class="mini-win" data-open-lesson="${l.index}">
        <div class="win-bar">
          <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
          <div class="win-address">lição-${l.num} · ${esc(l.catPt)}</div>
          <span class="win-badge">${esc(l.model)}</span>
        </div>
        <div class="win-shot">
          ${mediaBlock(l, true)}
        </div>
      </div>`
      )
      .join('');

    // Bar chart (category distribution)
    const barsEl = document.getElementById('cover-bars');
    const cats = C.categories.filter((c) => c.key !== 'All').sort((a, b) => b.count - a.count);
    const maxVal = Math.max(...cats.map((c) => c.count), 1);
    barsEl.innerHTML = cats
      .map(
        (c, idx) => `
      <div class="bar-row">
        <span class="bar-label">${esc(c.label)}</span>
        <div class="bar-track">
          <div class="bar-fill ${idx === 0 ? 'is-top' : ''}" style="width:${(c.count / maxVal) * 100}%"></div>
        </div>
        <span class="bar-val">${c.count}</span>
      </div>`
      )
      .join('');

    // Structured index
    const indexEl = document.getElementById('cover-index');
    indexEl.innerHTML = [
      { label: 'Lições com prompts reais', href: '#licoes', count: C.counts.lessons },
      { label: 'Sites de referência (edição, cinema, SFX)', href: '#referencias', count: C.counts.filmLinks },
      { label: 'Repositórios open source', href: '#repositorios', count: C.counts.githubRepos },
      { label: 'Vídeos de referência (MP4)', href: '#galeria', count: C.counts.videos },
      { label: 'Imagens e posters (WebP/PNG)', href: '#galeria', count: C.counts.images },
    ]
      .map(
        (item) => `
      <li>
        <a href="${item.href}">${esc(item.label)}</a>
        <span class="index-count">${item.count}</span>
      </li>`
      )
      .join('');
  }

  // 2. CATEGORY FILTERS
  function renderFilters() {
    const row = document.getElementById('cat-filters');
    row.innerHTML = C.categories
      .map(
        (c) => `
      <button type="button" class="filter-btn ${c.key === activeCat ? 'is-active' : ''}" data-cat="${esc(c.key)}">
        ${esc(c.label)} (${c.count})
      </button>`
      )
      .join('');
    row.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.cat;
        renderFilters();
        renderLessons();
      });
    });
  }

  // 3. LESSONS (Featured wide window + 2-col grid)
  function lessonMatches(l) {
    if (activeCat !== 'All' && l.cat !== activeCat) return false;
    if (!searchQuery) return true;
    const hay = norm(`${l.num} ${l.title} ${l.summary} ${l.platform} ${l.model} ${l.catPt} ${l.tag} ${l.practicePrompt} ${l.fullPrompt}`);
    return hay.includes(searchQuery);
  }

  function lessonCardHtml(l, featured = false) {
    const mediaTag = l.mediaType === 'video' ? 'Vídeo MP4' : 'Imagem 4K';
    if (featured) {
      return `
      <article class="win-card featured is-clickable" data-open-lesson="${l.index}">
        <div class="win-bar">
          <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
          <div class="win-address">aifilm2027.xyz/#lesson-${l.num}</div>
          <span class="win-badge">${esc(l.tag || mediaTag)}</span>
        </div>
        <div class="featured-body">
          <div class="win-shot">
            ${mediaBlock(l, true)}
          </div>
          <div class="win-info">
            <h3 class="win-title"><span class="win-title-num">${l.num}</span>${esc(l.title)}</h3>
            <p class="win-desc">${esc(l.summary)}</p>
            <div class="win-chips">
              <span class="chip is-accent">${esc(l.catPt)}</span>
              <span class="chip">${esc(l.model)}</span>
              <span class="chip">${esc(mediaTag)}</span>
            </div>
            <div class="media-actions">
              <span class="btn-link is-primary">Abrir lição e prompt</span>
            </div>
          </div>
        </div>
      </article>`;
    }

    return `
    <article class="win-card is-clickable" data-open-lesson="${l.index}">
      <div class="win-bar">
        <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
        <div class="win-address">lição-${l.num} · ${esc(l.platform)}</div>
        <span class="win-badge">${esc(l.tag || mediaTag)}</span>
      </div>
      <div class="win-shot">
        ${mediaBlock(l, false)}
      </div>
      <div class="win-info">
        <h3 class="win-title"><span class="win-title-num">${l.num}</span>${esc(l.title)}</h3>
        <p class="win-desc">${esc(l.summary)}</p>
        <div class="win-chips">
          <span class="chip is-accent">${esc(l.catPt)}</span>
          <span class="chip">${esc(l.model)}</span>
          <span class="chip">${esc(mediaTag)}</span>
        </div>
      </div>
    </article>`;
  }

  function renderLessons() {
    const list = C.lessons.filter(lessonMatches);
    document.getElementById('lessons-count').textContent = `${list.length} ${list.length === 1 ? 'item' : 'itens'}`;
    const featEl = document.getElementById('lessons-featured');
    const gridEl = document.getElementById('lessons-grid');

    if (!list.length) {
      featEl.innerHTML = '';
      gridEl.innerHTML = '<div class="empty-state">Nenhuma lição encontrada para este filtro ou busca.</div>';
      return;
    }

    featEl.innerHTML = lessonCardHtml(list[0], true);
    gridEl.innerHTML = list.slice(1).map((l) => lessonCardHtml(l, false)).join('');
    setupVideoObserver();
  }

  // 4. REFERENCE SITES (with real local favicons/logos)
  function renderRefs() {
    const container = document.getElementById('refs-groups');
    const groupsOrder = [
      'Cinema e Referências Visuais',
      'Edição, Câmera e Pós-Produção',
      'Músicas, Foley e SFX',
      'Modelos, LoRAs e Workflows',
    ];
    const filtered = C.filmLinks.filter((f) => {
      if (!searchQuery) return true;
      return norm(`${f.name} ${f.domain} ${f.group} ${f.desc} ${f.descEn}`).includes(searchQuery);
    });

    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">Nenhum site de referência corresponde à busca.</div>';
      return;
    }

    container.innerHTML = groupsOrder
      .map((g) => {
        const items = filtered.filter((f) => f.group === g);
        if (!items.length) return '';
        const cards = items
          .map((f) => {
            const initials = f.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase();
            const iconHtml = f.icon
              ? `<img src="${esc(f.icon)}" alt="${esc(f.name)}" loading="lazy" />`
              : esc(initials);
            return `
          <article class="win-card">
            <div class="win-bar">
              <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
              <a class="win-address" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.domain)}</a>
              <span class="win-badge">Abrir</span>
            </div>
            <div class="win-info">
              <div class="ref-head">
                <div class="ref-icon">${iconHtml}</div>
                <div class="ref-meta">
                  <h3 class="win-title">${esc(f.name)}</h3>
                  <div class="ref-domain">${esc(f.domain)}</div>
                </div>
              </div>
              <p class="win-desc">${esc(f.desc)}</p>
              <div class="media-actions">
                <a class="btn-link is-primary" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">Visitar site</a>
                <button type="button" class="btn-link" data-copy="${esc(f.url)}">Copiar link</button>
              </div>
            </div>
          </article>`;
          })
          .join('');
        return `<h3 class="ref-group-title">${esc(g)}</h3><div class="win-grid">${cards}</div>`;
      })
      .join('');
  }

  // 5. GITHUB REPOS (with real owner avatars & crisp SVG icons)
  const GH_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12 0c6.63 0 12 5.276 12 11.79-.001 5.067-3.29 9.567-8.175 11.187-.6.118-.825-.25-.825-.56 0-.398.015-1.665.015-3.242 0-1.105-.375-1.813-.81-2.181 2.67-.295 5.475-1.297 5.475-5.822 0-1.297-.465-2.344-1.23-3.169.12-.295.54-1.503-.12-3.125 0 0-1.005-.324-3.3 1.209a11.32 11.32 0 00-3-.398c-1.02 0-2.04.133-3 .398-2.295-1.518-3.3-1.209-3.3-1.209-.66 1.622-.24 2.83-.12 3.125-.765.825-1.23 1.887-1.23 3.169 0 4.51 2.79 5.527 5.46 5.822-.345.294-.66.81-.765 1.577-.69.31-2.415.81-3.495-.973-.225-.354-.9-1.223-1.845-1.209-1.005.015-.405.56.015.781.51.28 1.095 1.327 1.23 1.666.24.663 1.02 1.93 4.035 1.385 0 .988.015 1.916.015 2.196 0 .31-.225.664-.825.56C3.303 21.374-.003 16.867 0 11.791 0 5.276 5.37 0 12 0z"/></svg>';
  const STAR_SVG = '<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25z"/></svg>';

  function renderRepos() {
    const grid = document.getElementById('repos-grid');
    const filtered = C.githubRepos.filter((r) => {
      if (!searchQuery) return true;
      return norm(`${r.repo} ${r.name} ${r.owner || ''} ${r.desc} ${r.descEn}`).includes(searchQuery);
    });
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state">Nenhum repositório corresponde à busca.</div>';
      return;
    }
    grid.innerHTML = filtered
      .map((r) => {
        const cloneCmd = `git clone ${r.url}.git`;
        const owner = r.owner || r.repo.split('/')[0];
        const avatarHtml = r.avatar
          ? `<img src="${esc(r.avatar)}" alt="${esc(owner)}" loading="lazy" />`
          : GH_SVG;
        return `
      <article class="win-card">
        <div class="win-bar">
          <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
          <a class="win-address" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">github.com/${esc(r.repo)}</a>
          <span class="win-badge star-badge">${STAR_SVG}<span>${esc(r.stars)}</span></span>
        </div>
        <div class="win-info">
          <div class="ref-head">
            <div class="ref-icon repo-avatar">${avatarHtml}</div>
            <div class="ref-meta">
              <h3 class="win-title">${esc(r.name)}</h3>
              <div class="ref-domain">${GH_SVG} <span>${esc(r.repo)}</span></div>
            </div>
          </div>
          <p class="win-desc">${esc(r.desc)}</p>
          <div class="cmd-box">
            <code>${esc(cloneCmd)}</code>
            <button type="button" class="copy-mini" data-copy="${esc(cloneCmd)}">Copiar</button>
          </div>
        </div>
      </article>`;
      })
      .join('');
  }

  // 6. GALLERY
  function renderGallery() {
    const grid = document.getElementById('gallery-grid');
    if (activeMediaTab === 'videos') {
      const items = C.media.videos.filter((v) => !searchQuery || norm(`${v.title} ${v.name} ${v.catPt}`).includes(searchQuery));
      if (!items.length) {
        grid.innerHTML = '<div class="empty-state">Nenhum vídeo corresponde à busca.</div>';
        return;
      }
      grid.innerHTML = items
        .map((v) => {
          const src = v.webVideo || v.url;
          return `
        <article class="win-card">
          <div class="win-bar">
            <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
            <div class="win-address">${esc(v.name)}</div>
            <span class="win-badge">${esc(v.catPt)}</span>
          </div>
          <div class="win-shot">
            <video controls preload="none" playsinline poster="${esc(v.poster || '')}">
              <source src="${esc(src)}" type="video/mp4" />
            </video>
          </div>
          <div class="win-info">
            <h3 class="win-title">${esc(v.title)}</h3>
            <div class="media-actions">
              <a class="btn-link is-primary" href="${esc(src)}" download>Baixar MP4 leve</a>
              <a class="btn-link" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">Original HD</a>
              <button type="button" class="btn-link" data-copy="${esc(v.url)}">Copiar URL</button>
            </div>
          </div>
        </article>`;
        })
        .join('');
    } else if (activeMediaTab === 'images') {
      const items = C.media.images.filter((im) => !searchQuery || norm(im.name).includes(searchQuery));
      if (!items.length) {
        grid.innerHTML = '<div class="empty-state">Nenhuma imagem corresponde à busca.</div>';
        return;
      }
      grid.innerHTML = items
        .map(
          (im) => `
        <article class="win-card">
          <div class="win-bar">
            <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
            <div class="win-address">${esc(im.name)}</div>
            <span class="win-badge">Local</span>
          </div>
          <div class="win-shot">
            <img src="${esc(im.local)}" alt="${esc(im.name)}" loading="lazy" decoding="async" />
          </div>
          <div class="win-info">
            <div class="media-actions">
              <a class="btn-link is-primary" href="${esc(im.local)}" target="_blank" rel="noopener noreferrer">Abrir imagem</a>
              <a class="btn-link" href="${esc(im.local)}" download>Baixar arquivo</a>
            </div>
          </div>
        </article>`
        )
        .join('');
    } else {
      grid.innerHTML = C.heroReel
        .map((r) => {
          const src = r.webVideo || r.src;
          return `
        <article class="win-card">
          <div class="win-bar">
            <div class="win-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
            <div class="win-address">hero-reel · ${esc(r.label)}</div>
            <span class="win-badge">MP4</span>
          </div>
          <div class="win-shot">
            <video controls preload="none" playsinline poster="${esc(r.poster || '')}">
              <source src="${esc(src)}" type="video/mp4" />
            </video>
          </div>
          <div class="win-info">
            <h3 class="win-title">${esc(r.label)}</h3>
            <div class="media-actions">
              <a class="btn-link is-primary" href="${esc(src)}" download>Baixar MP4 leve</a>
              <a class="btn-link" href="${esc(r.src)}" target="_blank" rel="noopener noreferrer">Original HD</a>
            </div>
          </div>
        </article>`;
        })
        .join('');
    }
  }

  // 7. MODAL
  const backdrop = document.getElementById('modal-backdrop');
  const modalBody = document.getElementById('modal-body');
  const modalAddr = document.getElementById('modal-address');

  function setupModalPip() {
    if (pipObserver) {
      pipObserver.disconnect();
      pipObserver = null;
    }
    const slot = document.getElementById('modal-media-slot');
    const media = document.getElementById('modal-media');
    const mv = document.getElementById('modal-video');
    if (!slot || !media || !mv) return;

    pipDismissed = false;

    const topBtn = document.getElementById('pip-top-btn');
    const closeBtn = document.getElementById('pip-close-btn');
    if (topBtn) {
      topBtn.onclick = () => {
        media.classList.remove('is-pip');
        modalBody.scrollTo({ top: 0, behavior: 'smooth' });
      };
    }
    if (closeBtn) {
      closeBtn.onclick = () => {
        pipDismissed = true;
        media.classList.remove('is-pip');
      };
    }

    const nativePipBtn = document.getElementById('native-pip-btn');
    if (nativePipBtn) {
      if (document.pictureInPictureEnabled && typeof mv.requestPictureInPicture === 'function') {
        nativePipBtn.hidden = false;
        nativePipBtn.onclick = async () => {
          try {
            if (document.pictureInPictureElement === mv) {
              await document.exitPictureInPicture();
            } else {
              await mv.requestPictureInPicture();
            }
          } catch {}
        };
      } else {
        nativePipBtn.hidden = true;
      }
    }

    if ('IntersectionObserver' in window) {
      pipObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.isIntersecting) {
            pipDismissed = false;
            media.classList.remove('is-pip');
          } else if (!pipDismissed && entry.boundingClientRect.bottom <= (entry.rootBounds ? entry.rootBounds.top + 80 : 120)) {
            media.classList.add('is-pip');
          }
        },
        { root: modalBody, threshold: 0.12 }
      );
      pipObserver.observe(slot);
    }
  }

  function openLessonModal(index) {
    const l = C.lessons.find((x) => x.index === Number(index));
    if (!l) return;
    modalOpen = true;
    pauseAllVideos();
    modalAddr.textContent = `aifilm2027.xyz/#lesson-${l.num} · ${l.model}`;
    const vidSrc = l.webVideo || l.mediaRemote;
    const isVideo = l.mediaType === 'video';
    const mediaHtml = isVideo
      ? `<video id="modal-video" controls autoplay playsinline preload="auto" poster="${esc(l.poster || '')}"><source src="${esc(vidSrc)}" type="video/mp4" /></video>`
      : `<img src="${esc(l.poster)}" alt="${esc(l.title)}" />`;

    const stepsHtml = l.steps.length
      ? `<div class="modal-panel"><h3>Passo a passo</h3><ol>${l.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>`
      : '';

    const p = l.principles;
    const principlesHtml =
      Array.isArray(p) && p.length >= 6
        ? `<div class="principle-grid">
            <div class="modal-panel"><h3>${esc(p[0])}</h3><p class="win-desc">${esc(p[1])}</p><p class="win-desc" style="margin-top:6px">${esc(p[2])}</p></div>
            <div class="modal-panel"><h3>${esc(p[3])}</h3><p class="win-desc">${esc(p[4])}</p><p class="win-desc" style="margin-top:6px">${esc(p[5])}</p></div>
          </div>
          ${p[6] ? `<div class="modal-panel"><h3>Dúvida comum: ${esc(p[6])}</h3><p class="win-desc">${esc(p[7])}</p></div>` : ''}`
        : '';

    const practiceHtml = l.practicePrompt
      ? `<div class="modal-panel">
          <div class="prompt-head"><h3>Prompt de prática (original em inglês)</h3><button type="button" class="btn-link is-primary" data-copy-id="practice-prompt">Copiar prompt</button></div>
          <pre class="prompt-pre" id="practice-prompt">${esc(l.practicePrompt)}</pre>
        </div>`
      : '';

    const fullHtml = l.fullPrompt
      ? `<div class="modal-panel">
          <div class="prompt-head"><h3>Prompt completo da cena (original em inglês)</h3><button type="button" class="btn-link is-primary" data-copy-id="full-prompt">Copiar prompt</button></div>
          <pre class="prompt-pre" id="full-prompt">${esc(l.fullPrompt)}</pre>
        </div>`
      : '';

    const studyHtml = l.study
      ? `<div class="modal-panel">
          <h3>${esc(l.study.whyHeading)}</h3>
          <p class="win-desc">${esc(l.study.whyBody)}</p>
          <div class="principle-grid" style="margin-top:10px">
            <div class="modal-panel" style="background:var(--paper)"><h3>Exercício prático</h3><p class="win-desc">${esc(l.study.exercise)}</p></div>
            <div class="modal-panel" style="background:var(--paper)"><h3>Experimento</h3><p class="win-desc">${esc(l.study.experiment)}</p></div>
          </div>
        </div>`
      : '';

    const fp = l.frameBreakdown;
    const framesHtml = fp
      ? `<div class="modal-panel">
          <h3>Análise de frames (${isVideo ? 'clique para pular no vídeo' : 'estudo de enquadramento'})</h3>
          ${
            fp.f1 && fp.f2
              ? `<div class="frame-pair-grid">
                  <div class="frame-card ${isVideo ? 'is-seekable' : ''}" ${isVideo ? `data-seek="${fp.t1}"` : ''}>
                    <img src="${esc(fp.f1)}" alt="${esc(fp.c1)}" loading="lazy" />
                    <div class="frame-cap"><span class="frame-ts">${Number(fp.t1).toFixed(1)} s</span>${esc(fp.c1)}</div>
                  </div>
                  <div class="frame-card ${isVideo ? 'is-seekable' : ''}" ${isVideo ? `data-seek="${fp.t2}"` : ''}>
                    <img src="${esc(fp.f2)}" alt="${esc(fp.c2)}" loading="lazy" />
                    <div class="frame-cap"><span class="frame-ts">${Number(fp.t2).toFixed(1)} s</span>${esc(fp.c2)}</div>
                  </div>
                </div>`
              : `<div class="frame-pair-grid">
                  <div class="frame-card"><div class="frame-cap"><span class="frame-ts">Parte 1</span>${esc(fp.c1)}</div></div>
                  <div class="frame-card"><div class="frame-cap"><span class="frame-ts">Parte 2</span>${esc(fp.c2)}</div></div>
                </div>`
          }
          ${fp.note ? `<p class="frame-note">${esc(fp.note)}</p>` : ''}
        </div>`
      : '';

    const stripTags = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const ws = l.weakVsStrong;
    const weakVsStrongHtml = ws
      ? `<div class="modal-panel">
          <h3>${esc(ws.title)}</h3>
          <div class="craft-grid">
            <div class="craft-pane">
              <div class="craft-pane-head">
                <span class="craft-badge is-weak">Prompt fraco</span>
              </div>
              <p class="craft-prompt-text">${ws.weakHtml}</p>
              <p class="craft-why"><strong>Por que falha:</strong> ${esc(ws.diagnosis)}</p>
            </div>
            <div class="craft-pane">
              <div class="craft-pane-head">
                <span class="craft-badge is-strong">Reescrita do diretor</span>
                <button type="button" class="btn-link is-primary" data-copy="${esc(stripTags(ws.strongHtml))}">Copiar reescrita</button>
              </div>
              <p class="craft-prompt-text">${ws.strongHtml}</p>
              <p class="craft-why"><strong>Por que funciona:</strong> ${esc(ws.why)}</p>
            </div>
          </div>
          ${
            ws.template
              ? `<div class="template-box">
                  <div class="prompt-head"><h3>Template inicial (troque os [colchetes])</h3><button type="button" class="btn-link is-primary" data-copy-id="starter-template">Copiar template</button></div>
                  <pre class="prompt-pre" id="starter-template">${esc(ws.template)}</pre>
                </div>`
              : ''
          }
        </div>`
      : '';

    modalBody.innerHTML = `
      <div>
        <div class="win-chips" style="margin-bottom:8px">
          <span class="chip is-accent">${esc(l.catPt)}</span>
          <span class="chip">${esc(l.platform)}</span>
          <span class="chip">${esc(l.model)}</span>
          ${l.tag ? `<span class="chip">${esc(l.tag)}</span>` : ''}
        </div>
        <h2 class="modal-title" id="modal-title"><span class="win-title-num">${l.num}</span>${esc(l.title)}</h2>
        <p class="win-desc" style="margin-top:6px">${esc(l.summary)}</p>
      </div>
      <div class="modal-media-slot" id="modal-media-slot">
        <div class="modal-media" id="modal-media">
          ${isVideo ? '<div class="pip-bar"><button type="button" class="pip-btn" id="pip-top-btn">Topo</button><button type="button" class="pip-btn" id="pip-close-btn">Fechar mini</button></div>' : ''}
          ${mediaHtml}
        </div>
      </div>
      <div class="media-actions">
        ${isVideo ? `<a class="btn-link is-primary" href="${esc(vidSrc)}" download>Baixar vídeo MP4</a><button type="button" class="btn-link" id="native-pip-btn" hidden>PiP do navegador</button><a class="btn-link" href="${esc(l.mediaRemote)}" target="_blank" rel="noopener noreferrer">Original HD (CDN)</a>` : `<a class="btn-link is-primary" href="${esc(l.poster)}" download>Baixar imagem</a>`}
        ${l.url ? `<a class="btn-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">Abrir ferramenta (${esc(l.platform)})</a>` : ''}
      </div>
      ${studyHtml}
      ${framesHtml}
      ${weakVsStrongHtml}
      ${stepsHtml}
      ${practiceHtml}
      ${l.tip ? `<div class="modal-panel"><h3>Dica técnica</h3><p class="win-desc">${esc(l.tip)}</p></div>` : ''}
      ${principlesHtml}
      ${fullHtml}
    `;

    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    modalBody.scrollTop = 0;
    const mv = document.getElementById('modal-video');
    if (mv) {
      mv.play().catch(() => {});
      setupModalPip();
    }
  }

  function closeModal() {
    if (pipObserver) {
      pipObserver.disconnect();
      pipObserver = null;
    }
    const mv = document.getElementById('modal-video');
    if (mv) {
      if (document.pictureInPictureElement === mv) {
        document.exitPictureInPicture().catch(() => {});
      }
      mv.pause();
      mv.querySelectorAll('source').forEach((s) => s.removeAttribute('src'));
      mv.removeAttribute('src');
      mv.load();
    }
    modalOpen = false;
    pipDismissed = false;
    backdrop.hidden = true;
    document.body.style.overflow = '';
    modalBody.innerHTML = '';
    resumeVisiblePreviews();
  }

  document.getElementById('modal-close').addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !backdrop.hidden) closeModal();
  });

  // Delegated click handlers
  document.addEventListener('click', (e) => {
    const seekEl = e.target.closest('[data-seek]');
    if (seekEl) {
      const mv = document.getElementById('modal-video');
      if (mv) {
        mv.currentTime = Number(seekEl.dataset.seek) || 0;
        mv.play().catch(() => {});
      }
      return;
    }
    const copyIdBtn = e.target.closest('[data-copy-id]');
    if (copyIdBtn) {
      const target = document.getElementById(copyIdBtn.dataset.copyId);
      if (target) copyText(target.textContent, copyIdBtn);
      return;
    }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      e.stopPropagation();
      copyText(copyBtn.dataset.copy, copyBtn);
      return;
    }
    const openEl = e.target.closest('[data-open-lesson]');
    if (openEl && !e.target.closest('a')) {
      openLessonModal(openEl.dataset.openLesson);
    }
  });

  // Gallery tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('is-active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
      activeMediaTab = btn.dataset.tab;
      renderGallery();
    });
  });

  // Search
  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = norm(e.target.value.trim());
    renderLessons();
    renderRefs();
    renderRepos();
    renderGallery();
  });

  // Initial render
  renderCover();
  renderFilters();
  renderLessons();
  renderRefs();
  renderRepos();
  renderGallery();
  setupVideoObserver();

  // Optional deep link support (#lesson-01 .. #lesson-24)
  const hashMatch = window.location.hash.match(/^#lesson-(\d+)$/);
  if (hashMatch) {
    openLessonModal(Number(hashMatch[1]));
  }
})();
