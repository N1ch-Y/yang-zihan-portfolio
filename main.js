const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const chapters = document.querySelector("#chapters");
const resumeDialog = document.querySelector("#resume-dialog");

if (chapters && document.querySelector("#page-number")) {
  const screens = Array.from(chapters.querySelectorAll(":scope > .screen"));
  const nav = Array.from(document.querySelectorAll(".chapter-nav a"));
  const currentNumber = document.querySelector("#page-number");
  const progress = document.querySelector(".progress-line i");
  const scrollLink = document.querySelector("#scroll-link");
  const scrollLabel = document.querySelector("#scroll-label");
  const scrubber = document.querySelector("#chapter-scrub");
  const scrubTrack = scrubber.querySelector(".scrub-track");
  let active = -1;
  let desired = null;
  let frame = 0;
  let destinationTimer = 0;

  function updateChapter(index) {
    if (active === index) return;
    active = index;
    screens.forEach((screen, i) => {
      screen.classList.toggle("is-current", i === index);
      if (i !== index) screen.querySelectorAll("video").forEach((video) => video.pause());
    });
    nav.forEach((link, i) => {
      if (i === index) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    const end = index === screens.length - 1;
    currentNumber.textContent = String(index + 1).padStart(2, "0");
    progress.style.width = (index + 1) / screens.length * 100 + "%";
    scrollLink.href = "#" + screens[end ? 0 : index + 1].id;
    scrollLink.classList.toggle("is-end", end);
    scrollLabel.textContent = end ? "返回开头" : "横向浏览";
    const selected = nav[index];
    scrubber.setAttribute("aria-valuenow", index + 1);
    scrubber.setAttribute("aria-valuetext", String(index + 1).padStart(2, "0") + " · " + selected.title);
    const track = selected.parentElement;
    if (track.scrollWidth > track.clientWidth) {
      track.scrollTo({ left: selected.offsetLeft - (track.clientWidth - selected.clientWidth) / 2, behavior: "instant" });
    }
  }

  function indexForHash(hash) {
    return screens.findIndex((screen) => "#" + screen.id === hash);
  }

  function scrollState() {
    frame = 0;
    const range = chapters.scrollWidth - chapters.clientWidth;
    scrubber.style.setProperty("--scrub-position", (range ? chapters.scrollLeft / range * 100 : 0) + "%");
    if (desired !== null && Math.abs(chapters.scrollLeft - screens[desired].offsetLeft) <= 3) {
      clearTimeout(destinationTimer);
      desired = null;
    }
    if (desired !== null) return;
    const center = chapters.scrollLeft + chapters.clientWidth / 2;
    const index = screens.findIndex((screen) => center < screen.offsetLeft + screen.offsetWidth);
    updateChapter(index < 0 ? screens.length - 1 : index);
  }

  function go(index, { instant = false, historyEntry = false } = {}) {
    if (index < 0 || index >= screens.length) return;
    const screen = screens[index];
    const hash = "#" + screen.id;
    const immediate = instant || reducedMotion.matches;
    clearTimeout(destinationTimer);
    desired = index;
    updateChapter(index);
    if (historyEntry && location.hash !== hash) history.pushState(null, "", hash);
    chapters.scrollTo({ left: screen.offsetLeft, behavior: immediate ? "instant" : "smooth" });
    destinationTimer = setTimeout(() => {
      desired = null;
      scrollState();
    }, immediate ? 0 : 850);
  }

  chapters.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(scrollState);
  }, { passive: true });

  let scrubPointer = null;
  function scrubTo(clientY) {
    const rail = scrubTrack.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientY - rail.top) / rail.height));
    chapters.scrollTo({left: ratio * (chapters.scrollWidth - chapters.clientWidth), behavior: "instant"});
  }

  scrubber.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || scrubPointer !== null) return;
    clearTimeout(destinationTimer);
    desired = null;
    scrubPointer = event.pointerId;
    scrubber.setPointerCapture(scrubPointer);
    chapters.classList.add("is-scrubbing");
    scrubber.classList.add("is-dragging");
    scrubTo(event.clientY);
  });
  scrubber.addEventListener("pointermove", (event) => {
    if (event.pointerId === scrubPointer) scrubTo(event.clientY);
  });
  function finishScrub(event) {
    if (event.pointerId !== scrubPointer) return;
    scrubPointer = null;
    const index = Math.round(chapters.scrollLeft / chapters.clientWidth);
    chapters.classList.remove("is-scrubbing");
    scrubber.classList.remove("is-dragging");
    go(index);
  }
  scrubber.addEventListener("pointerup", finishScrub);
  scrubber.addEventListener("lostpointercapture", finishScrub);
  scrubber.addEventListener("keydown", (event) => {
    const steps = { ArrowUp:-1, ArrowLeft:-1, PageUp:-1, ArrowDown:1, ArrowRight:1, PageDown:1 };
    const next = event.key === "Home" ? 0 : event.key === "End" ? screens.length - 1 : active + (steps[event.key] || 0);
    if (next === active) return;
    event.preventDefault();
    event.stopPropagation();
    go(next);
  });

  document.addEventListener("click", (event) => {
    const anchor = event.target.closest('a[href*="#"]');
    if (!anchor || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const destination = new URL(anchor.href);
    if (destination.pathname !== location.pathname || destination.origin !== location.origin) return;
    const index = indexForHash(destination.hash);
    if (index < 0) return;
    event.preventDefault();
    go(index, { historyEntry: true });
  });

  window.addEventListener("hashchange", () => go(Math.max(0, indexForHash(location.hash))));
  window.addEventListener("resize", () => {
    if (desired === null) scrollState();
  });

  let lastInput = 0;
  let totalDelta = 0;
  let wheelAdvanced = false;
  function advanceByWheel(delta) {
    if (resumeDialog?.open) return;
    const now = performance.now();
    if (now - lastInput > 150) {
      wheelAdvanced = false;
      totalDelta = 0;
    }
    lastInput = now;
    if (wheelAdvanced || desired !== null) return;
    totalDelta += delta;
    if (Math.abs(totalDelta) < 32) return;
    wheelAdvanced = true;
    go(active + Math.sign(totalDelta));
  }

  window.addEventListener("message", (event) => {
    const frame = screens[active]?.querySelector(".is-expanded .work-embed iframe");
    if (!frame || event.source !== frame.contentWindow || event.data?.type !== "portfolio-embed-wheel") return;
    if (Number.isFinite(event.data.delta)) advanceByWheel(event.data.delta);
  });

  function verticalPanel(direction) {
    const panel = screens[active]?.querySelector(".screen-inner");
    if (!panel) return null;
    const room = direction < 0 ? panel.scrollTop : panel.scrollHeight - panel.clientHeight - panel.scrollTop;
    return room > 3 ? panel : null;
  }

  document.addEventListener("wheel", (event) => {
    if (event.ctrlKey || document.fullscreenElement || resumeDialog?.open || event.target.closest('dialog')) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const delta = horizontal ? event.deltaX : event.deltaY;
    if (delta === 0) return;
    const inner = !horizontal && verticalPanel(delta);
    if (inner) {
      if (!inner.contains(event.target)) {
        event.preventDefault();
        const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? inner.clientHeight : 1;
        inner.scrollBy({top: delta * units, behavior: "instant"});
      }
      return;
    }
    event.preventDefault();
    const factor = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? chapters.clientWidth : 1;
    advanceByWheel(delta * factor);
  }, { passive: false });

  let swipe = null;
  chapters.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || event.target.closest("video, [data-id-card]")) {
      swipe = null;
      return;
    }
    const touch = event.touches[0];
    const panel = screens[active]?.querySelector('[data-project-flow].is-expanded');
    const afterChapter = active + 1 < screens.length;
    const nearEnd = panel && panel.scrollHeight - panel.clientHeight - panel.scrollTop <= 3;
    swipe = { x: touch.clientX, y: touch.clientY, canContinue: afterChapter && nearEnd };
  }, { passive: true });
  chapters.addEventListener("touchmove", (event) => {
    if (!swipe || !event.cancelable || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - swipe.x;
    const dy = touch.clientY - swipe.y;
    const horizontalSwipe = Math.abs(dx) > Math.max(1, Math.abs(dy) * 1.3);
    const continueDown = swipe.canContinue && dy < -1 && -dy > Math.abs(dx) * 1.3;
    if (horizontalSwipe || continueDown) event.preventDefault();
  }, { passive: false });
  chapters.addEventListener("touchcancel", () => { swipe = null; }, { passive: true });
  chapters.addEventListener("touchend", (event) => {
    if (!swipe || event.touches.length) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - swipe.x;
    const dy = touch.clientY - swipe.y;
    const canContinue = swipe.canContinue;
    swipe = null;
    if (canContinue && dy < -54 && -dy > Math.abs(dx) * 1.3) {
      if (event.cancelable) event.preventDefault();
      go(active + 1);
      return;
    }
    if (Math.abs(dx) < 49 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    if (event.cancelable) event.preventDefault();
    go(active - Math.sign(dx));
  }, { passive: false });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || resumeDialog?.open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.closest("button, input, textarea, select, video, dialog, [contenteditable]")) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      go(event.key === "Home" ? 0 : screens.length - 1);
      return;
    }
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, PageUp: -1, ArrowDown: 1, PageDown: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      const panel = verticalPanel(delta);
      if (panel) {
        const distance = event.key.startsWith("Page") ? panel.clientHeight * 0.8 : 45;
        panel.scrollBy({ top: delta * distance, behavior: reducedMotion.matches ? "instant" : "smooth" });
        return;
      }
    }
    go(active + delta);
  });

  go(Math.max(0, indexForHash(location.hash)), { instant: true });
}

function loadProjectFrames(container) {
  for (const frame of container.querySelectorAll("iframe[data-project-src]")) {
    if (location.protocol === "file:") frame.sandbox.add("allow-same-origin");
    frame.src = frame.dataset.projectSrc;
  }
}

loadProjectFrames(document);

document.addEventListener("click", (event) => {
  const closeEmbed = event.target.closest("[data-close-embed]");
  if (closeEmbed) {
    const panel = closeEmbed.closest("[data-project-flow]");
    panel.querySelector("[data-project-content]").hidden = true;
    panel.classList.remove("is-expanded");
    panel.querySelectorAll("[data-expand-project]").forEach((link) => link.setAttribute("aria-expanded", "false"));
    panel.querySelector(".button[data-expand-project]").focus();
    return;
  }
  const trigger = event.target.closest("[data-expand-project]");
  if (!trigger || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const panel = trigger.closest("[data-project-flow]");
  const content = panel.querySelector("[data-project-content]");
  event.preventDefault();

  if (content.hidden) {
    if (!content.firstElementChild) {
      const projects = panel.querySelector("[data-project-template]").content.cloneNode(true);
      loadProjectFrames(projects);
      content.append(projects);
    }
    content.hidden = false;
    panel.classList.add("is-expanded");
    panel.querySelectorAll("[data-expand-project]").forEach((link) => {
      link.setAttribute("aria-expanded", "true");
    });
  }

  const project = document.getElementById(trigger.dataset.expandProject);
  const heading = document.getElementById(project.getAttribute("aria-labelledby"));
  heading.focus({preventScroll:true});
  if (content.classList.contains("expanded-embed")) {
    panel.scrollTop = 0;
    return;
  }
  const headerBottom = document.querySelector(".site-header").getBoundingClientRect().bottom;
  const scrollTarget = project.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - headerBottom - 14;
  panel.scrollTo({top: scrollTarget, behavior: reducedMotion.matches ? "instant" : "smooth"});
});

document.addEventListener("play", (event) => {
  if (!(event.target instanceof HTMLVideoElement)) return;
  document.querySelectorAll("video").forEach((video) => {
    if (video !== event.target && !video.paused) video.pause();
  });
}, true);

const orbit = document.querySelector("#software-orbit");
if (orbit) {
  const toggle = document.querySelector("#orbit-toggle");
  const toggleLabel = toggle.querySelector("[data-orbit-label]");
  const tracks = ["outer", "inner"].map((name) => ({
    rail: orbit.querySelector(".orbit-track-" + name),
    tokens: Array.from(orbit.querySelectorAll('[data-track="' + name + '"]')),
  }));
  let playing = !reducedMotion.matches;
  let visible = false;
  let queuedFrame = 0;
  let previousTime = null;
  let phase = 0.76;
  let pointerX = 0;
  let pointerY = 0;
  let overOrbit = false;
  let sceneWidth = 0;
  let sceneHeight = 0;

  function queueOrbit() {
    if (!queuedFrame) queuedFrame = requestAnimationFrame(drawOrbit);
  }

  function drawOrbit(time) {
    queuedFrame = 0;
    const elapsed = previousTime === null ? 0 : Math.min(44, time - previousTime);
    previousTime = visible && playing ? time : null;
    if (visible && playing) phase = (phase + elapsed * (overOrbit ? 0.00018 : 0.00041)) % (2 * Math.PI);
    const tilt = (-25 + pointerX * 9 + pointerY * 6) * Math.PI / 180;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const radiusX = Math.min(sceneWidth * .395, sceneHeight * .74);
    const radiusY = Math.min(sceneWidth * .205, sceneHeight * .37);
    orbit.style.setProperty("--orbit-drift-x", (pointerX * 12).toFixed(2) + "px");
    orbit.style.setProperty("--orbit-drift-y", (pointerY * 10).toFixed(2) + "px");
    tracks.forEach((track, trackIndex) => {
      const rx = radiusX * (trackIndex ? .67 : 1);
      const ry = radiusY * (trackIndex ? .65 : 1);
      track.rail.style.width = rx * 2 + "px";
      track.rail.style.height = ry * 2 + "px";
      track.rail.style.transform = "translate(-50%, -50%) rotate(" + tilt + "rad)";
      track.tokens.forEach((token, index) => {
        const theta = (index / track.tokens.length) * 2 * Math.PI + (trackIndex ? -phase * .82 : phase);
        const depth = (Math.sin(theta) + 1) / 2;
        const x = Math.cos(theta) * rx;
        const y = Math.sin(theta) * ry;
        const scale = (trackIndex ? .70 : .77) + depth * .37;
        token.style.setProperty("--token-transform", "translate3d(" + (x * cos - y * sin).toFixed(2) + "px," + (x * sin + y * cos).toFixed(2) + "px,0) scale(" + scale.toFixed(3) + ")");
        token.style.setProperty("--token-opacity", (.51 + depth * .49).toFixed(3));
        token.style.zIndex = 4 + Math.round(depth * 20);
      });
    });
    orbit.classList.add("is-ready");
    if (visible && playing) queueOrbit();
  }

  function setRotation(rotate) {
    playing = rotate;
    previousTime = null;
    toggleLabel.textContent = playing ? "暂停旋转" : "播放旋转";
    queueOrbit();
  }
  new ResizeObserver(([entry]) => {
    sceneWidth = entry.contentRect.width;
    sceneHeight = entry.contentRect.height;
    queueOrbit();
  }).observe(orbit);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    previousTime = null;
    if (visible) queueOrbit();
  }, {threshold: .3}).observe(orbit);
  orbit.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reducedMotion.matches) return;
    const bounds = orbit.getBoundingClientRect();
    pointerX = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    pointerY = (event.clientY - bounds.top) / bounds.height * 2 - 1;
    overOrbit = true;
    queueOrbit();
  });
  orbit.addEventListener("pointerleave", () => {
    pointerX = pointerY = 0;
    overOrbit = false;
    queueOrbit();
  });
  toggle.addEventListener("click", () => setRotation(!playing));
  reducedMotion.addEventListener("change", (event) => setRotation(!event.matches));
  setRotation(playing);
}

const badgeStage = document.querySelector("[data-id-card]");
if (badgeStage) {
  const badge = badgeStage.querySelector(".hanging-badge");
  const lanyard = badgeStage.querySelector(".badge-lanyard");
  const cord = Array.from(lanyard.querySelectorAll("path"));
  let drag = null;
  let frame = 0;
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let geometry;

  function measureBadge() {
    const width = badgeStage.clientWidth;
    const height = badgeStage.clientHeight;
    const badgeWidth = badge.offsetWidth;
    const badgeHeight = badge.offsetHeight;
    const anchorX = badge.offsetLeft;
    const restTop = badge.offsetTop - badgeHeight / 2;
    geometry = {
      anchorX, restTop,
      left: badgeWidth / 2 + 8 - anchorX,
      right: width - badgeWidth / 2 - 8 - anchorX,
      top: 8 - restTop,
      bottom: height - badgeHeight - restTop - 8,
    };
    lanyard.setAttribute("viewBox", "0 0 " + width + " " + height);
    paintBadge();
  }

  function paintBadge() {
    const {anchorX, restTop} = geometry;
    const angle = Math.max(-24, Math.min(24, -x * .135 + vx * .63));
    const turn = angle * Math.PI / 180;
    const endX = anchorX + x + 9 * Math.sin(turn);
    const endY = Math.max(4, restTop + y - 9 * Math.cos(turn));
    badge.style.setProperty("--badge-x", x.toFixed(2) + "px");
    badge.style.setProperty("--badge-y", y.toFixed(2) + "px");
    badge.style.setProperty("--badge-angle", angle.toFixed(2) + "deg");
    const midX = anchorX + x * .46;
    const midY = endY * .57;
    const curve = "M " + (anchorX - 15) + " 0 Q " + (midX - 14) + " " + midY + " " + endX + " " + endY
      + " M " + (anchorX + 15) + " 0 Q " + (midX + 14) + " " + midY + " " + endX + " " + endY;
    cord.forEach((path) => path.setAttribute("d", curve));
  }

  function returnBadge() {
    frame = 0;
    vx = (vx - x * .055) * .82;
    vy = (vy - y * .065) * .81;
    x += vx;
    y += vy;
    if (Math.abs(x) + Math.abs(y) + Math.abs(vx) + Math.abs(vy) < .52) {
      x = y = vx = vy = 0;
      paintBadge();
      return;
    }
    paintBadge();
    frame = requestAnimationFrame(returnBadge);
  }

  function releaseBadge() {
    if (reducedMotion.matches) {
      x = y = vx = vy = 0;
      paintBadge();
    } else if (!frame) {
      frame = requestAnimationFrame(returnBadge);
    }
  }

  badge.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    vx = vy = 0;
    measureBadge();
    drag = {id:event.pointerId, startX:event.clientX-x, startY:event.clientY-y};
    badge.setPointerCapture(event.pointerId);
    badgeStage.classList.add("is-dragging");
  });
  badge.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    const nextX = Math.min(geometry.right, Math.max(geometry.left, event.clientX - drag.startX));
    const nextY = Math.min(geometry.bottom, Math.max(geometry.top, event.clientY - drag.startY));
    vx = Math.min(15, Math.max(-15, (nextX - x) * .5));
    vy = Math.min(12, Math.max(-12, (nextY - y) * .5));
    x = nextX;
    y = nextY;
    paintBadge();
  });
  function endDrag(event) {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    badgeStage.classList.remove("is-dragging");
    releaseBadge();
  }
  badge.addEventListener("pointerup", endDrag);
  badge.addEventListener("lostpointercapture", endDrag);
  badge.addEventListener("keydown", (event) => {
    const nudge = {ArrowLeft:[-13,0], ArrowRight:[13,0], ArrowUp:[0,-9], ArrowDown:[0,9], Enter:[13,-3], " ":[13,-3]}[event.key];
    if (!nudge) return;
    event.preventDefault();
    if (reducedMotion.matches || drag) return;
    vx = nudge[0];
    vy = nudge[1];
    releaseBadge();
  });
  const badgeObserver = new ResizeObserver(measureBadge);
  badgeObserver.observe(badgeStage);
  badgeObserver.observe(badge);
}

document.addEventListener("click", (event) => {
  const icon = event.target.closest(".button")?.querySelector(".button-icon");
  if (icon && !reducedMotion.matches) {
    icon.animate([{transform:"scale(1)"},{transform:"scale(.66)",offset:.28},{transform:"scale(1)"}], {duration:260,easing:"ease-out"});
  }
});


const categoryTabs = document.querySelector("#category-tabs");
if (categoryTabs) {
  const tabs = Array.from(categoryTabs.querySelectorAll('[role="tab"]'));
  const panel = document.querySelector("#category-panel");
  const artLink = document.querySelector("#category-art-link");
  const visual = document.querySelector("#category-visual");
  const title = document.querySelector("#category-title");
  const note = document.querySelector("#category-note");
  const link = document.querySelector("#category-link");
  function select(tab) {
    if (tab.getAttribute("aria-selected") === "true") return;
    for (const item of tabs) {
      item.setAttribute("aria-selected", String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", tab.id);
    title.textContent = tab.dataset.title;
    note.textContent = tab.dataset.note;
    link.href = tab.dataset.url;
    artLink.href = tab.dataset.url;
    artLink.setAttribute("aria-label", "进入" + tab.dataset.title);
    visual.replaceChildren(document.getElementById(tab.dataset.preview).content.cloneNode(true));
    visual.firstElementChild.classList.add("stack-enter");
  }

  categoryTabs.addEventListener("click", (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tab);
  });
  categoryTabs.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else if (["ArrowRight", "ArrowDown"].includes(event.key)) next = (index + 1) % tabs.length;
    else if (["ArrowLeft", "ArrowUp"].includes(event.key)) next = (index + tabs.length - 1) % tabs.length;
    else return;
    event.preventDefault();
    tabs[next].focus();
    select(tabs[next]);
  });
}

const viewer = document.querySelector("#image-viewer");
if (viewer) {
  let artLinks = [];
  const image = document.querySelector("#image-full");
  const count = document.querySelector("#image-count");
  const prev = document.querySelector("#image-prev");
  const next = document.querySelector("#image-next");
  const scroll = document.querySelector(".viewer-image");
  let index = 0;
  let returnFocus = null;

  function show(newIndex) {
    index = (newIndex + artLinks.length) % artLinks.length;
    const item = artLinks[index];
    image.src = item.href;
    image.alt = item.querySelector("img").alt;
    count.textContent = (index + 1) + " / " + artLinks.length;
    viewer.scrollTop = 0;
    scroll.scrollTop = 0;
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-gallery]");
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    artLinks = Array.from(link.closest(".work-content").querySelectorAll("[data-gallery]"));
    returnFocus = link;
    prev.hidden = next.hidden = artLinks.length < 2;
    show(artLinks.indexOf(link));
    viewer.showModal();
  });
  prev.addEventListener("click", () => show(index - 1));
  next.addEventListener("click", () => show(index + 1));
  viewer.addEventListener("click", (event) => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener("close", () => returnFocus?.focus({preventScroll:true}));
  viewer.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") show(index - 1);
    if (event.key === "ArrowRight") show(index + 1);
  });
}

if (resumeDialog) {
  const scroll = resumeDialog.querySelector(".resume-scroll");
  let opener;
  document.querySelectorAll("[data-resume]").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      resumeDialog.showModal();
      scroll.scrollTop = 0;
    });
  });
  resumeDialog.addEventListener("click", (event) => { if (event.target === resumeDialog) resumeDialog.close(); });
  resumeDialog.addEventListener("close", () => opener?.focus({preventScroll:true}));
  resumeDialog.addEventListener("wheel", (event) => {
    if (event.ctrlKey || scroll.contains(event.target)) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? scroll.clientHeight : 1;
    scroll.scrollBy({top: event.deltaY * units, behavior: "instant"});
  }, {passive: false});
}

const copy = document.querySelector("[data-copy]");
if (copy) {
  copy.addEventListener("click", async () => {
    const status = document.querySelector("#copy-status");
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      status.textContent = "邮箱已复制";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(".contact-actions a"));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = "邮箱已选中，可按 Ctrl+C 复制。";
    }
  });
}

