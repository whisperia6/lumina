(() => {
  "use strict";

  const i18n = window.cwbWorkbenchI18n;
  const { t, libraryError, paint, paintAttribute } = i18n;
  const resolveText = value => typeof value === "function" ? value() : value;

  const DEFAULT_EFFECTS = Object.freeze({
    brightness: 72,
    darkness: 22,
    blur: 0,
    saturation: 100,
    fit: "cover",
    positionX: 50,
    positionY: 50,
    zoom: 100,
    contrast: 100,
    opacity: 100,
    playbackRate: 1,
    volume: 50,
    transitionDurationMs: 600,
    liquidGlass: true,
    glassOpacity: 62,
    glassBlur: 18,
    glassBorderOpacity: 12,
    glassSaturation: 130,
    glassTint: "dark",
    glassComposer: true,
    sidebarBlur: true,
    webLoopHoldSeconds: 0,
    webForceSingleLoop: false,
    playing: true,
    pauseWhenHidden: true,
    pauseWhenOccluded: true,
    pauseOnBattery: false,
  });

  const TYPE_LABELS = {
    video: "video",
    web: "web",
    scene: "scene",
    image: "image",
    application: "appType",
    unknown: "otherType",
  };
  const glassTintLabels = { dark: "glassDark", neutral: "glassNeutral", frost: "glassFrost" };
  const librarySortKey = "cwb.workbench.librarySort";
  const librarySortModes = ["default", "recent", "name", "type"];
  const libraryFlags = {
    favorite: { field: "favoriteIds", label: "favoriteWallpaper" },
    pinned: { field: "pinnedIds", label: "pinWallpaper" },
  };

  function savedLibrarySort() {
    try {
      const value = window.localStorage.getItem(librarySortKey);
      if (librarySortModes.includes(value)) return value;
    } catch { /* The workbench can run without storage. */ }
    return "default";
  }

  const state = {
    inventory: [],
    stats: {},
    config: {},
    selectedId: null,
    previewMode: "pure",
    effects: { ...DEFAULT_EFFECTS },
    defaultEffects: { ...DEFAULT_EFFECTS },
    glassQuickStyles: {},
    filter: "all",
    favoritesOnly: false,
    librarySort: savedLibrarySort(),
    pendingLibraryFlags: new Set(),
    query: "",
    connected: false,
    injected: false,
    loading: true,
    mediaRevision: 0,
    saveRevision: 0,
    saveTimer: null,
    saveQueue: Promise.resolve(),
    markedIds: new Set(),
    hiddenView: false,
    libraryPage: 1,
    libraryBusy: false,
    activeJobId: null,
    cancelBatch: false,
    playRejectedRevision: -1,
    playlistBusy: false,
    playbackPolling: false,
    effectsDirty: false,
    scenePreview: { id: null, phase: "idle" },
    sceneSelectingId: null,
    previewLoadingId: null,
    previewLoadingRevision: null,
  };
  let scenePreloadTimer = null;
  let scenePreloadRequest = null;
  let workbenchScenePreload = null;

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const elements = {
    root: document.documentElement,
    backgroundImage: $("#backgroundImage"),
    backgroundVideo: $("#backgroundVideo"),
    backgroundWeb: $("#backgroundWeb"),
    backgroundScene: $("#backgroundScene"),
    backgroundPlaceholder: $("#backgroundPlaceholder"),
    backgroundDim: $("#backgroundDim"),
    wallpaperList: $("#wallpaperList"),
    wallpaperTemplate: $("#wallpaperCardTemplate"),
    emptyState: $("#emptyState"),
    emptyMessage: $("#emptyMessage"),
    librarySummary: $("#librarySummary"),
    sourcePath: $("#sourcePath"),
    searchInput: $("#searchInput"),
    typeFilters: $("#typeFilters"),
    favoritesFilter: $("#favoritesFilter"),
    librarySort: $("#librarySort"),
    connectionStatus: $("#connectionStatus"),
    statusTitle: $("#statusTitle"),
    statusDetail: $("#statusDetail"),
    refreshLibraryButton: $("#refreshLibraryButton"),
    emptyRescanButton: $("#emptyRescanButton"),
    rescanButton: $("#rescanButton"),
    restoreButton: $("#restoreButton"),
    injectButton: $("#injectButton"),
    engineRetryButton: $("#engineRetryButton"),
    engineFallbackControl: $("#engineFallbackControl"),
    engineFallbackSelect: $("#engineFallbackSelect"),
    welcomeCard: $("#welcomeCard"),
    nowPlaying: $("#nowPlaying"),
    playButton: $("#playButton"),
    currentWallpaperTitle: $("#currentWallpaperTitle"),
    currentWallpaperType: $("#currentWallpaperType"),
    previewStateText: $("#previewStateText"),
    brightnessRange: $("#brightnessRange"),
    darknessRange: $("#darknessRange"),
    blurRange: $("#blurRange"),
    saturationRange: $("#saturationRange"),
    brightnessValue: $("#brightnessValue"),
    darknessValue: $("#darknessValue"),
    blurValue: $("#blurValue"),
    saturationValue: $("#saturationValue"),
    fitSelect: $("#fitSelect"),
    playbackToggle: $("#playbackToggle"),
    resetEffectsButton: $("#resetEffectsButton"),
    saveIndicator: $("#saveIndicator"),
    errorBanner: $("#errorBanner"),
    errorTitle: $("#errorTitle"),
    errorMessage: $("#errorMessage"),
    retryButton: $("#retryButton"),
    dismissErrorButton: $("#dismissErrorButton"),
    toastRegion: $("#toastRegion"),
    openHelpButton: $("#openHelpButton"),
    helpDialog: $("#helpDialog"),
    importInput: $("#importWallpapersInput"),
    importButton: $("#importWallpapersButton"),
    importRating: $("#importRatingSelect"),
    hiddenView: $("#hiddenViewInput"),
    batchHide: $("#batchHideButton"),
    restoreAll: $("#restoreAllWallpapersButton"),
    ratingPolicy: $("#ratingPolicyInputs"),
    directoryText: $("#libraryDirectoryText"),
    directoryInput: $("#libraryDirectoryInput"),
    migrateButton: $("#migrateLibraryButton"),
    assetTask: $("#assetTask"),
    taskText: $("#assetTaskText"),
    taskProgress: $("#assetTaskProgress"),
    cancelTask: $("#cancelAssetTaskButton"),
    moreWallpapers: $("#moreWallpapersButton"),
    confirmDialog: $("#libraryConfirmDialog"),
    confirmMessage: $("#libraryConfirmMessage"),
  };

  function clamp(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  }

  function normalizeType(value) {
    const type = String(value || "unknown").trim().toLowerCase();
    if (type.includes("video")) return "video";
    if (type.includes("web") || type.includes("html")) return "web";
    if (type.includes("scene")) return "scene";
    if (type.includes("image") || type.includes("picture")) return "image";
    if (type.includes("app")) return "application";
    return type || "unknown";
  }

  function normalizeProject(project, index) {
    const raw = project && typeof project === "object" ? project : {};
    const id = raw.id ?? raw.projectId ?? raw.workshopId ?? raw.path ?? `wallpaper-${index}`;
    const type = normalizeType(raw.type ?? raw.projectType ?? raw.kind);
    const previewUrl = raw.previewUrl ?? raw.thumbnailUrl ?? raw.preview ?? raw.thumbnail ?? "";
    const mediaUrl = raw.mediaUrl ?? raw.videoUrl ?? raw.fileUrl ?? "";
    const webUrl = raw.webUrl ?? raw.pageUrl ?? raw.entryUrl ?? "";
    const explicitPlayable = raw.playable ?? raw.supportsLive ?? raw.live;

    return {
      ...raw,
      id: String(id),
      get title() { return String(raw.title ?? raw.name ?? raw.displayName ?? t("unnamedWallpaper", { number: index + 1 })); },
      type,
      previewUrl: String(previewUrl || ""),
      mediaUrl: String(mediaUrl || ""),
      webUrl: String(webUrl || ""),
      playable: explicitPlayable == null
        ? Boolean(webUrl || mediaUrl || type === "video")
        : Boolean(explicitPlayable),
    };
  }

  function extractInventory(payload) {
    if (Array.isArray(payload)) return { projects: payload, stats: {} };
    if (!payload || typeof payload !== "object") return { projects: [], stats: {} };
    const nested = payload.data && typeof payload.data === "object" ? payload.data : payload;
    const projects = nested.projects ?? nested.items ?? nested.inventory ?? nested.wallpapers ?? [];
    const stats = nested.stats ?? nested.summary ?? {};
    return { projects: Array.isArray(projects) ? projects : [], stats };
  }

  function percentLike(value, fallback, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    // Accept legacy fractional configs while treating current integer values as percentages.
    if (numeric >= 0 && numeric <= 2 && !Number.isInteger(numeric)) return clamp(numeric * 100, 0, max, fallback);
    return clamp(numeric, 0, max, fallback);
  }

  function normalizeEffects(effects = {}) {
    const raw = effects && typeof effects === "object" ? effects : {};
    const fit = ["cover", "contain", "fill"].includes(raw.fit) ? raw.fit : DEFAULT_EFFECTS.fit;
    return {
      ...raw,
      brightness: Math.round(clamp(percentLike(raw.brightness, DEFAULT_EFFECTS.brightness, 160), 10, 160, 72)),
      darkness: Math.round(percentLike(raw.darkness ?? raw.dim ?? raw.overlay, DEFAULT_EFFECTS.darkness, 90)),
      blur: Math.round(clamp(raw.blur ?? raw.blurPx, 0, 40, DEFAULT_EFFECTS.blur)),
      saturation: Math.round(percentLike(raw.saturation, DEFAULT_EFFECTS.saturation, 240)),
      fit,
      liquidGlass: raw.liquidGlass !== false,
      glassOpacity: clamp(raw.glassOpacity ?? DEFAULT_EFFECTS.glassOpacity, 0, 100, DEFAULT_EFFECTS.glassOpacity),
      glassBlur: clamp(raw.glassBlur ?? DEFAULT_EFFECTS.glassBlur, 0, 60, DEFAULT_EFFECTS.glassBlur),
      glassBorderOpacity: clamp(raw.glassBorderOpacity ?? DEFAULT_EFFECTS.glassBorderOpacity, 0, 100, DEFAULT_EFFECTS.glassBorderOpacity),
      glassSaturation: clamp(raw.glassSaturation ?? DEFAULT_EFFECTS.glassSaturation, 100, 220, DEFAULT_EFFECTS.glassSaturation),
      glassTint: ["dark", "neutral", "frost"].includes(raw.glassTint) ? raw.glassTint : DEFAULT_EFFECTS.glassTint,
      glassComposer: raw.glassComposer !== false,
      sidebarBlur: raw.sidebarBlur !== false,
      webLoopHoldSeconds: Math.round(clamp(raw.webLoopHoldSeconds, 0, 3600, DEFAULT_EFFECTS.webLoopHoldSeconds)),
      webForceSingleLoop: raw.webForceSingleLoop === true,
      playing: raw.playing ?? raw.autoplay ?? raw.playback ?? DEFAULT_EFFECTS.playing,
      pauseWhenOccluded: raw.pauseWhenOccluded !== false,
    };
  }

  function extractConfig(payload) {
    if (!payload || typeof payload !== "object") return {};
    const nested = payload.data && typeof payload.data === "object" ? payload.data : payload;
    return nested.config && typeof nested.config === "object" ? nested.config : nested;
  }

  function localizedError(renderMessage) {
    return Object.assign(new Error(renderMessage()), { renderMessage });
  }

  async function api(path, options = {}) {
    const request = {
      cache: "no-store",
      credentials: "same-origin",
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    };

    let response;
    try {
      response = await fetch(`api/${path}`, request);
    } catch (error) {
      throw Object.assign(localizedError(() => t("bridgeOfflineError")), { cause: error });
    }

    const text = await response.text();
    let payload = {};
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { message: text };
      }
    }

    if (!response.ok) {
      const message = payload?.message ?? payload?.error?.message ?? payload?.error;
      if (payload?.errorCode) throw localizedError(() =>
        libraryError(payload.errorCode, message ?? t("httpError", { status: response.status })));
      throw message == null
        ? localizedError(() => t("httpError", { status: response.status }))
        : new Error(String(message));
    }
    return payload;
  }

  function requestScenePreload(id, { force = false } = {}) {
    if (!state.connected) return Promise.resolve(null);
    if (id !== null) {
      const project = state.inventory.find((item) => item.id === id);
      if (!project || project.type !== "scene" || project.hidden || project.eligible === false || state.libraryBusy) return Promise.resolve(null);
    }
    if (!force && scenePreloadRequest?.id === id && Date.now() - scenePreloadRequest.startedAt < 120000) return scenePreloadRequest.promise;
    const request = { id, promise: null, startedAt: Date.now() };
    scenePreloadRequest = request;
    request.promise = api("scene-preload", { method: "POST", body: JSON.stringify({ id }), signal: AbortSignal.timeout(8000) })
      .then((result) => {
        if (result.status === "skipped" && scenePreloadRequest === request) scenePreloadRequest = null;
        return result;
      }).catch(() => {
        if (scenePreloadRequest === request) scenePreloadRequest = null;
        // Speculation is optional; normal selection still owns error feedback.
        return null;
      });
    return request.promise;
  }

  function scheduleScenePreload(project) {
    window.clearTimeout(scenePreloadTimer);
    if (project.type !== "scene" || project.id === state.selectedId || document.hidden
      || state.sceneSelectingId || state.previewLoadingRevision !== null || state.libraryBusy || state.playlistBusy) return;
    scenePreloadTimer = window.setTimeout(() => {
      if (state.sceneSelectingId || state.previewLoadingRevision !== null || state.libraryBusy || state.playlistBusy || document.hidden) return;
      preloadWorkbenchScene(project.id, "hover");
      void requestScenePreload(project.id);
    }, 400);
  }

  function previewIdentity(project) {
    return JSON.stringify([project.id, project.type, project.mediaUrl, project.webUrl, project.previewUrl, project.embeddedVideoUrl, project.scenePreviewAvailable]);
  }

  function forgetWorkbenchPreload(cancel = false) {
    const warm = workbenchScenePreload;
    workbenchScenePreload = null;
    window.clearTimeout(warm?.timer);
    if (cancel && warm && previewSwitcher.status().requestedIdentity === warm.identity) previewSwitcher.cancel();
    return warm;
  }

  function preloadWorkbenchScene(id, source = "playlist") {
    if (!state.connected || document.hidden || state.libraryBusy || state.sceneSelectingId || state.previewLoadingRevision !== null) return;
    const project = state.inventory.find((item) => item.id === id);
    if (!project || project.type !== "scene" || !project.scenePreviewAvailable || project.hidden
      || project.eligible === false || project.id === state.selectedId || scenePreviewFailures.has(id)) {
      if (source === "playlist" && workbenchScenePreload?.source === "playlist") forgetWorkbenchPreload(true);
      return;
    }
    const status = previewSwitcher.status(), identity = previewIdentity(project);
    // Speculation cannot end a transition or replace an explicit selection.
    if (status.transitioning || (status.requestedIdentity && !workbenchScenePreload)) return;
    if (workbenchScenePreload?.identity === identity && workbenchScenePreload.expires > Date.now()) return;
    if (source === "playlist" && workbenchScenePreload?.source === "hover") return;
    forgetWorkbenchPreload();
    const handle = previewSwitcher.prepare(project, identity, { loadTimeoutMs: 125000 });
    const warm = { id, identity, handle, source, timer: null, expires: Date.now() + 135000, failed: false };
    workbenchScenePreload = warm;
    warm.timer = window.setTimeout(() => {
      if (workbenchScenePreload === warm) forgetWorkbenchPreload(true);
    }, 135000);
    void handle.ready.then((result) => {
      // Do not repeatedly reopen a failing speculative scene on every poll.
      if (!result.ok && workbenchScenePreload === warm) warm.failed = true;
    });
  }

  function setConnection(stateName, title, detail) {
    elements.connectionStatus.dataset.state = stateName;
    paint(elements.statusTitle, "textContent", title);
    paint(elements.statusDetail, "textContent", detail);
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
    button.classList.toggle("is-busy", busy);
    button.setAttribute("aria-busy", String(busy));
  }

  function setSaveState(mode, text) {
    elements.saveIndicator.classList.toggle("is-saving", mode === "saving");
    elements.saveIndicator.classList.toggle("is-error", mode === "error");
    paint(elements.saveIndicator.lastChild, "textContent", text);
  }

  function showError(title, message) {
    paint(elements.errorTitle, "textContent", title);
    paint(elements.errorMessage, "textContent", message);
    elements.errorBanner.hidden = false;
  }

  function hideError() {
    elements.errorBanner.hidden = true;
  }

  function toast(message, type = "success") {
    const node = document.createElement("div");
    node.className = `toast${type === "success" ? "" : ` is-${type}`}`;
    paint(node, "textContent", message);
    elements.toastRegion.append(node);
    window.setTimeout(() => {
      node.classList.add("is-leaving");
      window.setTimeout(() => node.remove(), 200);
    }, 2800);
  }

  function warnHostSync(payload) {
    const failed = (payload.hostSync ?? []).filter(({ status }) => status === "failed")
      .map(({ hostType }) => ({ codex: "Codex", antigravity: "Antigravity" })[hostType]).filter(Boolean);
    if (!failed.length) return false;
    toast(() => t("hostSyncWarning", { hosts: failed.join(t("listSeparator")) }), "warning");
    return true;
  }

  function responseMessage(payload, fallback) {
    if (i18n.current() === "en-US") {
      const result = payload?.data ?? payload;
      const message = result?.status === "engine-degraded" ? t("injectionDegraded") : fallback;
      return result?.deferredTargets > 0
        ? `${message} ${t("injectionDeferred", { count: result.deferredTargets })}`
        : message;
    }
    return String(payload?.message ?? payload?.data?.message ?? fallback);
  }

  function currentProject() {
    return state.inventory.find((project) => project.id === state.selectedId) ?? null;
  }

  function typeLabel(type) {
    return t(Object.hasOwn(TYPE_LABELS, type) ? TYPE_LABELS[type] : "otherType");
  }

  function isProjectPlayable(project) {
    return Boolean(project && ((project.type === "scene" && project.scenePreviewAvailable)
      || (["video", "web"].includes(project.type) && project.playable && (project.mediaUrl || project.webUrl))));
  }

  function updateLibrarySummary(filteredCount = null) {
    const total = state.inventory.length;
    if (state.loading) {
      paint(elements.librarySummary, "textContent", () => t("connectingWe"));
      return;
    }
    if (filteredCount != null && filteredCount !== total) {
      paint(elements.librarySummary, "textContent", () => t("filteredCount", { count: filteredCount, total, hidden: state.stats.hidden ?? 0 }));
      return;
    }

    const live = state.inventory.filter(isProjectPlayable).length;
    const hintedTotal = Number(state.stats.total ?? state.stats.count);
    const displayTotal = Number.isFinite(hintedTotal) ? hintedTotal : total;
    paint(elements.librarySummary, "textContent", () => displayTotal
      ? t("wallpaperCounts", { count: displayTotal, live })
      : t("noScannedProjects"));
  }

  function updateSourceLabel() {
    const source = state.stats.sourcePath
      ?? state.stats.rootPath
      ?? state.stats.wallpaperRoot
      ?? state.stats.source;
    const text = () => String(source ?? t("weLocalLibrary"));
    paint(elements.sourcePath, "textContent", text);
    paint(elements.sourcePath, "title", text);
  }

  function filteredProjects(favoriteIds, pinnedIds) {
    const locale = i18n.current();
    const query = state.query.trim().toLocaleLowerCase(locale);
    const library = state.config.library;
    const matching = state.inventory.filter((project) => {
      const allowed = (library?.allowedRatings ?? ["everyone", "pg13", "mature", "unrated"])
        .includes(project.contentRating ?? "unrated");
      const matchesPolicy = state.hiddenView ? project.hidden && allowed : !project.hidden && project.eligible !== false;
      const matchesType = state.filter === "all" || project.type === state.filter;
      const haystack = `${project.title} ${project.type} ${project.id}`.toLocaleLowerCase(locale);
      return matchesPolicy && matchesType && (!state.favoritesOnly || favoriteIds.has(project.id))
        && (!query || haystack.includes(query));
    });
    const collator = new Intl.Collator(locale, { sensitivity: "accent" });
    const byName = (a, b) => collator.compare(a.title, b.title);
    const recent = library?.lastUsedAtById ?? {};
    const lastUsed = (id) => Object.hasOwn(recent, id) ? recent[id] : 0;
    const compare = {
      default: () => 0,
      recent: (a, b) => lastUsed(b.id) - lastUsed(a.id),
      name: byName,
      type: (a, b) => collator.compare(a.type, b.type) || byName(a, b),
    }[state.librarySort];
    return matching.sort((a, b) => Number(pinnedIds.has(b.id)) - Number(pinnedIds.has(a.id)) || compare(a, b));
  }

  function renderInventory() {
    const favoriteIds = new Set(state.config.library?.favoriteIds);
    const pinnedIds = new Set(state.config.library?.pinnedIds);
    const matching = filteredProjects(favoriteIds, pinnedIds);
    const projects = matching.slice(0, state.libraryPage * 60);
    const focused = document.activeElement;
    const focusedFlag = focused?.dataset.libraryFlag;
    const focusedId = focusedFlag && focused.closest(".wallpaper-entry")?.querySelector(".wallpaper-card")?.dataset.id;
    let focusTarget;
    elements.wallpaperList.replaceChildren();

    for (const project of projects) {
      const fragment = elements.wallpaperTemplate.content.cloneNode(true);
      i18n.localize(fragment);
      const card = fragment.querySelector(".wallpaper-card");
      const preview = fragment.querySelector("img");
      const title = fragment.querySelector(".wallpaper-card__title");
      const type = fragment.querySelector(".wallpaper-card__type");
      const live = fragment.querySelector(".wallpaper-card__live");
      const play = fragment.querySelector(".wallpaper-card__play");

      card.dataset.id = project.id;
      card.dataset.type = project.type;
      card.disabled = Boolean(project.hidden || state.libraryBusy || project.eligible === false);
      card.classList.toggle("is-selected", project.id === state.selectedId);
      card.setAttribute("aria-selected", String(project.id === state.selectedId));
      paintAttribute(card, "aria-label", () => t("selectWallpaper", { title: project.title }));
      paint(title, "textContent", () => project.title);
      paint(type, "textContent", () => typeLabel(project.type));
      paint(live, "textContent", () => isProjectPlayable(project) ? t("livePreview") : project.type === "image" ? t("stillImage") : t("previewImage"));
      live.classList.toggle("is-live", isProjectPlayable(project));
      play.hidden = !isProjectPlayable(project);

      if (project.previewUrl) {
        preview.src = project.previewUrl;
        paint(preview, "alt", () => t("wallpaperPreviewAlt", { title: project.title }));
        preview.addEventListener("error", () => preview.classList.add("is-broken"), { once: true });
      } else {
        preview.removeAttribute("src");
        preview.classList.add("is-broken");
      }

      card.addEventListener("click", () => selectProject(project.id));
      card.addEventListener("pointerenter", (event) => { if (event.pointerType !== "touch") scheduleScenePreload(project); });
      card.addEventListener("focus", () => scheduleScenePreload(project));
      card.addEventListener("pointerleave", () => window.clearTimeout(scenePreloadTimer));
      card.addEventListener("blur", () => window.clearTimeout(scenePreloadTimer));
      for (const button of fragment.querySelectorAll("[data-library-flag]")) {
        const flag = button.dataset.libraryFlag;
        const { label } = libraryFlags[flag];
        const active = (flag === "favorite" ? favoriteIds : pinnedIds).has(project.id);
        const pendingKey = JSON.stringify([project.id, flag]);
        button.disabled = !state.connected || state.libraryBusy;
        button.setAttribute("aria-pressed", String(active));
        button.setAttribute("aria-disabled", String(state.pendingLibraryFlags.has(pendingKey)));
        paintAttribute(button, "aria-label", () => t(label, { title: project.title }));
        paintAttribute(button, "title", () => t(label, { title: project.title }));
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          void setLibraryFlag(project.id, flag, !active, pendingKey, button);
        });
        if (project.id === focusedId && flag === focusedFlag) focusTarget = button;
      }
      const mark = fragment.querySelector(".asset-mark");
      mark.checked = state.markedIds.has(project.id);
      mark.disabled = state.libraryBusy;
      paintAttribute(mark, "aria-label", () => t("selectToManage", { title: project.title }));
      mark.addEventListener("change", () => {
        if (mark.checked && state.markedIds.size >= 100) { mark.checked = false; toast(() => t("batchLimit"), "error"); return; }
        if (mark.checked) state.markedIds.add(project.id);
        else state.markedIds.delete(project.id);
        renderLibraryControls();
      });
      const rating = fragment.querySelector(".asset-rating");
      rating.value = project.contentRating ?? "unrated";
      rating.disabled = state.libraryBusy;
      paintAttribute(rating, "aria-label", () => t("projectRating", { title: project.title }));
      rating.addEventListener("change", () => manageLibrary("rating", [project.id], { rating: rating.value }));
      const restore = fragment.querySelector(".asset-restore");
      restore.hidden = !project.hidden;
      restore.disabled = state.libraryBusy;
      restore.addEventListener("click", () => manageLibrary("restore", [project.id]));
      const remove = fragment.querySelector(".asset-remove");
      remove.hidden = project.source !== "imported";
      remove.disabled = state.libraryBusy;
      remove.addEventListener("click", async () => {
        if (await confirmLibrary(() => t("confirmRemoveWallpaper", { title: project.title }))) {
          await manageLibrary("remove", [project.id]);
        }
      });
      elements.wallpaperList.append(fragment);
    }

    elements.wallpaperList.hidden = projects.length === 0;
    elements.emptyState.hidden = projects.length !== 0;
    if (!projects.length) {
      paint(elements.emptyMessage, "textContent", () => state.inventory.length
        ? t("emptyFiltered")
        : t("emptyUnfiltered"));
    }
    elements.moreWallpapers.hidden = projects.length >= matching.length;
    if (focusedId) (focusTarget ?? elements.favoritesFilter).focus({ preventScroll: true });
    updateLibrarySummary(matching.length);
    renderLibraryControls();
  }

  let scenePreviewClient = null, activeSceneSlot = null;
  const scenePreviewClosing = new Set(), scenePreviewFailures = new Set();
  const previewSwitcher = cwbMedia.createMediaSwitcher({
    maxLoadTimeoutMs: 125000,
    create(project, { revision, initial }) {
      const kind = project.type === "scene" && project.scenePreviewAvailable ? "Scene"
        : project.type === "video" && project.mediaUrl ? "Video"
        : (project.type === "web" && project.scenePreviewAvailable ? "Web" : "Image");
      const media = elements[`background${kind}`].cloneNode(false);
      media.id = `background${kind}-pending-${revision}`;
      media.removeAttribute("src");
      media.removeAttribute("poster");
      media.classList.remove("is-visible");
      media.style.opacity = "0";
      const background = elements.backgroundDim.parentNode;
      if (["Scene", "Web"].includes(kind) && project.scenePreviewAvailable) {
        scenePreviewClient ??= crypto.randomUUID().replaceAll("-", "");
        let poster = null;
        if (kind === "Scene" && initial && project.previewUrl && state.previewLoadingId === project.id) {
          poster = document.createElement("img");
          poster.alt = "";
          poster.className = "wallpaper__media";
          poster.onload = () => poster.classList.add("is-visible");
          poster.src = project.previewUrl;
          background.insertBefore(poster, elements.backgroundDim);
        }
        background.insertBefore(media, elements.backgroundDim);
        return cwbScenePreview.createScenePreviewSlot({ node: media, poster, project, client: scenePreviewClient, api,
          onMediaControl: value => api("media/control", { method: "POST", body: JSON.stringify({ command: value.command, sessionId: value.sessionId, projectId: project.id }) }),
          getEffects: () => state.effects, beforeOpen: () => Promise.allSettled([...scenePreviewClosing]),
          onStatus(status) {
            const active = activeSceneSlot?.node === media;
            const selecting = state.previewLoadingId === project.id && state.previewLoadingRevision !== null
              && previewSwitcher.status().requestedIdentity === previewIdentity(project);
            if (!active && !selecting) {
              if (status.phase === "failed" && workbenchScenePreload?.handle.slot?.node === media) workbenchScenePreload.failed = true;
              return;
            }
            if (active && state.previewLoadingRevision !== null && state.previewLoadingId !== project.id) {
              if (status.phase === "failed") scenePreviewFailures.add(project.id);
              return;
            }
            state.scenePreview = { id: project.id, ...status };
            if (status.phase === "failed") {
              scenePreviewFailures.add(project.id);
              if (active) queueMicrotask(() => {
                if (activeSceneSlot?.node === media && state.previewLoadingRevision === null && !state.sceneSelectingId) void showProjectMedia(project);
              });
            }
            updatePreviewLabel();
          } });
      }
      let readyResolve, readyReject;
      const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
      let committed = false, released = false, settled = false, frameCallback = null;
      const cancelFrame = () => {
        if (frameCallback !== null) media.cancelVideoFrameCallback?.(frameCallback);
        frameCallback = null;
      };
      const resolveReady = () => {
        if (released || settled) return;
        settled = true; cancelFrame(); readyResolve();
      };
      const decoded = () => media.readyState >= 2 && media.videoWidth > 0 && media.videoHeight > 0;
      const checkVideoReady = () => {
        if (released || settled || !decoded()) return;
        // Paused media cannot promise a compositor callback. This is decoded
        // readiness, not proof of a visible first frame in a Codex host.
        if (!cwbMedia.resolvePlayback(state.effects, { hidden: document.hidden === true }).playing || !media.requestVideoFrameCallback) resolveReady();
        else if (frameCallback === null) frameCallback = media.requestVideoFrameCallback(() => {
          frameCallback = null; if (decoded()) resolveReady();
        });
      };
      const update = () => {
        if (released) return;
        if (kind === "Video") {
          media.playbackRate = state.effects.playbackRate ?? 1;
          media.volume = (state.effects.volume ?? 50) / 100;
          media.muted = !committed || state.effects.audioEnabled !== true;
          if (!cwbMedia.resolvePlayback(state.effects, { hidden: document.hidden === true }).playing) media.pause();
          else if (!committed) media.play().catch(() => {});
          checkVideoReady();
        }
      };
      media.onerror = () => {
        if (released || settled) return;
        settled = true; cancelFrame(); readyReject(new Error("Media decode failed"));
      };
      if (kind === "Video") {
        media.muted = true;
        if (project.previewUrl) media.poster = project.previewUrl;
        media.onloadeddata = checkVideoReady;
      } else media.onload = () => kind === "Image" ? media.decode().then(resolveReady, readyReject) : resolveReady();
      background.insertBefore(media, elements.backgroundDim);
      media.src = kind === "Web" ? project.webUrl : (project.mediaUrl || project.previewUrl);
      update();
      return { node: media, kind, projectId: project.id, canonicalId: `background${kind}`, ready, update,
        activate() { committed = true; update(); },
        retire() { media.muted = true; },
        release() {
          released = true; cancelFrame();
          media.onload = media.onerror = media.onloadeddata = null;
          media.pause?.(); media.removeAttribute("src"); media.load?.(); media.remove();
        } };
    },
    commit(slot, before) {
      // Validate activation before muting or renaming the current scene.
      slot.activate();
      if (before) { before.node.id += "-retired"; before.retire(); }
      const reserved = document.getElementById(slot.canonicalId);
      if (reserved && reserved !== slot.node) reserved.remove();
      slot.node.id = slot.canonicalId;
      slot.node.style.removeProperty("opacity");
      slot.node.classList.add("is-visible");
      elements[slot.canonicalId] = slot.node;
      activeSceneSlot = ["Scene", "Web"].includes(slot.kind) ? slot : null;
      if (slot.projectId === state.selectedId) void authorPanel.refreshWhenIdle();
      if (slot.kind === "Video") playVideoIfNeeded();
      elements.backgroundPlaceholder.classList.remove("is-visible");
    },
    dispose: (slot) => {
      const closing = slot?.release();
      if (closing?.then) {
        scenePreviewClosing.add(closing);
        closing.then(() => scenePreviewClosing.delete(closing), () => scenePreviewClosing.delete(closing));
      }
    },
    transition: cwbMedia.runMediaTransition,
  });

  async function withPreviewAuthorReadback(id, result, apply = false) {
    const slot = id === state.selectedId ? activeSceneSlot : null;
    if (slot?.projectId !== id) return result;
    try {
      return { ...result, live: await slot.authorProperties(result.schema, apply ? result.values : null) };
    } catch {
      // Persistence already succeeded. A cancelled/failed preview readback is
      // not a disk failure and must not roll the confirmed controls back.
      return { ...result, live: { phase: 'failed', method: 'none', values: {} } };
    }
  }

  const authorPanel = cwbAuthorProperties.createAuthorPropertiesPanel({
    i18n,
    root: $("#authorPropertiesPanel"),
    fetchState: async (id) => withPreviewAuthorReadback(id, await api("author-properties/" + encodeURIComponent(id))),
    saveState: async (id, body) => {
      const result = await api("author-properties/" + encodeURIComponent(id), { method: "POST", body: JSON.stringify(body) });
      return withPreviewAuthorReadback(id, result, true);
    },
    uploadFile: async (id, key, file, revision) => {
      const query = new URLSearchParams({ filename: file.name, revision: String(revision) });
      const result = await api("author-properties/" + encodeURIComponent(id) + "/file/" + encodeURIComponent(key) + "?" + query, {
        method: "POST", body: file, headers: { "Content-Type": "application/octet-stream", "X-CWB-File-Size": String(file.size) },
      });
      return withPreviewAuthorReadback(id, result, true);
    },
    uploadDirectory: async (id, key, files, revision, progress) => {
      const result = await cwbAuthorProperties.uploadAuthorDirectory({ api, id, key, files, revision, ...progress });
      return withPreviewAuthorReadback(id, result, true);
    },
    onBusyChange: (busy) => { window.__cwbAuthorPropertiesBusy = busy; },
    onError: (error) => toast(error.message, "error"),
  });

  function clearBackgroundMedia() {
    state.mediaRevision++;
    state.previewLoadingRevision = null; state.previewLoadingId = null;
    forgetWorkbenchPreload();
    previewSwitcher.clear();
    activeSceneSlot = null;
    elements.backgroundPlaceholder.classList.add("is-visible");
  }

  function playVideoIfNeeded() {
    if (!elements.backgroundVideo.getAttribute("src")) return;
    if (!cwbMedia.resolvePlayback(state.effects, { hidden: document.hidden === true }).playing) {
      elements.backgroundVideo.pause();
      return;
    }
    const result = elements.backgroundVideo.play();
    if (result && typeof result.catch === "function") result.catch(() => {
      if (state.playRejectedRevision === state.mediaRevision) return;
      state.playRejectedRevision = state.mediaRevision;
      toast(() => t("autoplayRejected"), "error");
    });
  }

  async function showProjectMedia(project, { force = false } = {}) {
    state.mediaRevision++;
    if (!project) { clearBackgroundMedia(); return { ok: true }; }
    const revision = state.mediaRevision;
    state.previewLoadingRevision = revision; state.previewLoadingId = project.id;
    const warm = forgetWorkbenchPreload();
    if (force) scenePreviewFailures.delete(project.id);
    const identity = previewIdentity(project);
    const live = project.scenePreviewAvailable;
    if (live && !scenePreviewFailures.has(project.id)) state.scenePreview = { id: project.id, phase: "loading" };
    try {
      if (!force && warm?.identity === identity) {
        const current = !warm.failed && warm.expires > Date.now()
          && await warm.handle.slot?.validatePrepared().catch(() => false);
        if (revision !== state.mediaRevision) return { ok: false, cancelled: true };
        if (!current && previewSwitcher.status().requestedIdentity === identity) previewSwitcher.cancel();
      }
      let result = live && scenePreviewFailures.has(project.id) ? { ok: false } :
        await previewSwitcher.switchTo(project, identity, { ...state.effects, force, loadTimeoutMs: live ? 125000 : 5000 });
      if (revision !== state.mediaRevision || result.cancelled) return result;
      if (!result.ok && live) {
        scenePreviewFailures.add(project.id);
        state.scenePreview = { id: project.id, phase: "failed" };
        const staticId = state.config.engineFallbacks?.[project.id]?.staticId;
        const customStatic = state.inventory.find(item => item.id === staticId && item.type === "image" && item.eligible !== false && !item.hidden);
        result = await cwbScenePreview.switchScenePreviewFallback(project, customStatic, (candidate) =>
          previewSwitcher.switchTo(candidate, previewIdentity(candidate), state.effects), () => revision === state.mediaRevision);
        if (revision !== state.mediaRevision || result.cancelled) return result;
        if (result.ok) state.scenePreview.fallbackReason = result.fallbackReason;
        updatePreviewLabel();
      }
      if (result.error) toast(() => t("wallpaperLoadFailed"), "error");
      return result;
    } finally {
      if (state.previewLoadingRevision === revision) { state.previewLoadingRevision = null; state.previewLoadingId = null; }
    }
  }

  function updatePreviewLabel() {
    const project = currentProject();
    if (!project) return;
    const preview = state.scenePreview;
    const playback = cwbMedia.resolvePlayback(state.effects, { hidden: document.hidden === true });
    if (["scene", "web"].includes(project.type) && project.scenePreviewAvailable) {
      const failed = scenePreviewFailures.has(project.id);
      const live = preview.id === project.id && preview.phase === "ready" && !failed;
      paint(elements.previewStateText, "textContent", () => failed
        ? preview.fallbackReason === "embedded_video" ? t("embeddedVideoFallback") : preview.fallbackReason ? t("staticFallback") : t("gpuPreviewFailed")
        : live ? !playback.playing ? t("previewPaused") : project.type === "web" ? t("webGpuLive") : t("sceneLive", { fps: preview.fps ?? 0 }) : t("gpuLoading"));
      paint(elements.previewStateText, "title", () => live ? t("engineFrameRate", { width: preview.width, height: preview.height }) : t("previewIndependent"));
    } else {
      paint(elements.previewStateText, "textContent", () => isProjectPlayable(project)
        ? (playback.playing ? t("previewPlaying") : t("previewPaused")) : t("staticPreview"));
      paint(elements.previewStateText, "title", "");
    }
  }

  function updateNowPlaying() {
    const project = currentProject();
    void authorPanel.select(project);
    updateWelcomeCard(project);
    elements.nowPlaying.hidden = !project;
    elements.injectButton.disabled = !project || state.libraryBusy || project.eligible === false;
    elements.engineRetryButton.hidden = !project || !["scene", "web"].includes(project.type);
    elements.engineRetryButton.disabled = !project || state.libraryBusy || project.eligible === false;
    if (elements.engineFallbackControl && elements.engineFallbackSelect) {
      elements.engineFallbackControl.hidden = !project || !["scene", "web"].includes(project.type);
      const select = elements.engineFallbackSelect;
      const images = state.inventory.filter(item => item.type === "image" && item.eligible !== false && !item.hidden && item.mediaUrl);
      const key = images.map(item => item.id).join("|");
      if (select.dataset.options !== key) {
        const defaultOption = new Option("", "");
        paint(defaultOption, "textContent", () => t("defaultPreview"));
        const options = images.map(item => {
          const option = new Option("", item.id);
          paint(option, "textContent", () => item.title);
          return option;
        });
        select.replaceChildren(defaultOption, ...options);
        select.dataset.options = key;
      }
      select.value = state.config.engineFallbacks?.[project?.id]?.staticId || "";
      select.disabled = !project || state.libraryBusy || project.eligible === false;
    }

    if (!project) return;
    paint(elements.currentWallpaperTitle, "textContent", () => project.title);
    paint(elements.currentWallpaperType, "textContent", () => typeLabel(project.type));
    const playable = isProjectPlayable(project);
    elements.playButton.disabled = !playable && !state.config.playlists?.enabled;
    paint(elements.playButton, "title", () => playable ? t("playPause") : t("staticPreviewOnly"));
    elements.playButton.classList.toggle("is-paused", !state.effects.playing);
    paintAttribute(elements.playButton, "aria-label", () => state.effects.playing ? t("pausePreview") : t("playPreview"));
    updatePreviewLabel();
  }

  function updateWelcomeCard(project) {
    elements.welcomeCard.hidden = Boolean(project) || state.previewMode === "codex";
  }

  function rangeProgress(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const value = Number(input.value);
    input.style.setProperty("--range-progress", `${((value - min) / (max - min)) * 100}%`);
  }

  function renderEffects() {
    for (const control of $$('[data-media]')) control.checked = state.config.media?.[control.dataset.media] === true;
    const effects = state.effects;
    elements.root.style.setProperty("--brightness", `${effects.brightness}%`);
    elements.root.style.setProperty("--saturation", `${effects.saturation}%`);
    elements.root.style.setProperty("--blur", `${effects.blur}px`);
    elements.root.style.setProperty("--dim", String(effects.darkness / 100));
    elements.root.style.setProperty("--wallpaper-fit", effects.fit);
    elements.root.style.setProperty("--wallpaper-position", effects.position ?? "50% 50%");
    elements.root.style.setProperty("--wallpaper-zoom", String((effects.zoom ?? 100) / 100));
    elements.root.style.setProperty("--wallpaper-mirror", effects.mirror ? "-1" : "1");
    elements.root.style.setProperty("--contrast", `${effects.contrast ?? 100}%`);
    elements.root.style.setProperty("--wallpaper-opacity", String((effects.opacity ?? 100) / 100));
    const { style, dataset } = elements.root;
    dataset.cwbLiquidGlass = effects.liquidGlass ? "on" : "off";
    dataset.cwbSidebarBlur = effects.sidebarBlur ? "on" : "off";
    dataset.cwbGlassComposer = effects.glassComposer ? "on" : "off";
    dataset.cwbGlassTint = effects.glassTint;
    style.setProperty("--cwb-glass-opacity", String(effects.glassOpacity / 100));
    style.setProperty("--cwb-glass-blur", `${effects.glassBlur}px`);
    style.setProperty("--cwb-glass-border-opacity", String(effects.glassBorderOpacity / 100));
    style.setProperty("--cwb-glass-saturation", `${effects.glassSaturation}%`);
    style.setProperty("--cwb-sidebar-alpha", String(effects.glassOpacity * 55 / 10000));
    $("#liquidGlassControls").disabled = !effects.liquidGlass;
    for (const button of $$("[data-glass-style]")) {
      const style = state.glassQuickStyles[button.dataset.glassStyle];
      button.disabled = !style;
      button.setAttribute("aria-pressed", String(Boolean(style)
        && Object.entries(style).every(([key, value]) => effects[key] === value)));
    }
    for (const output of $$("[data-glass-value]")) {
      output.value = `${effects[output.dataset.glassValue]}${output.dataset.unit}`;
    }
    for (const control of $$('[data-effect]')) {
      const value = effects[control.dataset.effect] ?? state.defaultEffects[control.dataset.effect];
      if (value === undefined) continue;
      if (control.type === "checkbox") control.checked = Boolean(value);
      else control.value = value;
      if (control.type === "range") rangeProgress(control);
    }
    elements.backgroundVideo.playbackRate = effects.playbackRate ?? 1;
    elements.backgroundVideo.volume = (effects.volume ?? 50) / 100;
    elements.backgroundVideo.muted = effects.audioEnabled !== true;
    previewSwitcher.update();
    if (effects.reduceMotion) previewSwitcher.finishTransition();

    elements.brightnessRange.value = effects.brightness;
    elements.darknessRange.value = effects.darkness;
    elements.blurRange.value = effects.blur;
    elements.saturationRange.value = effects.saturation;
    elements.fitSelect.value = effects.fit;
    for (const group of $$("[data-segment-select]")) {
      const value = document.getElementById(group.dataset.segmentSelect).value;
      for (const radio of group.querySelectorAll("input")) radio.checked = radio.value === value;
    }
    paint($("#glassSwatchStatus"), "value", () => effects.liquidGlass
      ? t("glassStatus", { tint: t(glassTintLabels[effects.glassTint]), blur: effects.glassBlur })
      : t("off"));
    elements.playbackToggle.checked = Boolean(effects.playing);
    elements.brightnessValue.value = `${effects.brightness}%`;
    elements.darknessValue.value = `${effects.darkness}%`;
    elements.blurValue.value = `${effects.blur}px`;
    elements.saturationValue.value = `${effects.saturation}%`;

    for (const range of [elements.brightnessRange, elements.darknessRange, elements.blurRange, elements.saturationRange]) {
      rangeProgress(range);
    }

    if (effects.playing) playVideoIfNeeded();
    else elements.backgroundVideo.pause();
    try {
      elements.backgroundWeb.contentWindow?.postMessage({
        type: "codex-wallpaper-bridge",
        action: cwbMedia.resolvePlayback(effects, { hidden: document.hidden === true }).playing ? "play" : "pause",
      }, "*");
    } catch {
      // A sandboxed third-party wallpaper may reject messages; the static preview remains usable.
    }
    updateNowPlaying();
  }

  function configPayload(extra = {}) {
    const { effects: effectPatch, ...rest } = extra;
    const effects = { ...state.effects }; delete effects.onBattery;
    if (document.documentElement.dataset.cwbDesktopEmbedded === "true") delete effects.playing;
    return {
      effects: { ...effects, ...effectPatch },
      media: { ...state.config.media },
      ...rest,
    };
  }

  function enqueueConfigWrite(write) {
    const operation = state.saveQueue.then(write);
    state.saveQueue = operation.catch(() => {});
    return operation;
  }

  async function setLibraryFlag(id, flag, enabled, pendingKey, button) {
    if (state.libraryBusy || state.pendingLibraryFlags.has(pendingKey)) return;
    state.pendingLibraryFlags.add(pendingKey);
    button.setAttribute("aria-disabled", "true");
    try {
      await enqueueConfigWrite(async () => {
        const field = libraryFlags[flag].field;
        const payload = await api("library/flag", { method: "POST", body: JSON.stringify({ id, flag, enabled }) });
        state.config.library = { ...state.config.library, [field]: payload[field] };
      });
    } catch (error) {
      toast(error.renderMessage ?? error.message, "error");
    } finally {
      state.pendingLibraryFlags.delete(pendingKey);
      renderInventory();
    }
  }

  function persistConfig(extra = {}, revision = ++state.saveRevision) {
    setSaveState("saving", () => t("saving"));
    const body = JSON.stringify(configPayload(extra));
    return enqueueConfigWrite(async () => {
      try {
        const payload = await api("config", { method: "POST", body });
        const returned = extractConfig(payload);
        if (revision === state.saveRevision) {
          setSaveState("saved", () => t("settingsSaved"));
          warnHostSync(payload);
          state.config = { ...state.config, ...returned };
          state.effectsDirty = false;
        }
        if (extra.selectedId && returned.library?.lastUsedAtById) {
          state.config.library = { ...state.config.library, lastUsedAtById: returned.library.lastUsedAtById };
          if (state.librarySort === "recent") renderInventory();
        }
        return payload;
      } catch (error) {
        if (revision === state.saveRevision) setSaveState("error", () => t("saveFailed"));
        throw error;
      }
    });
  }

  function scheduleConfigSave() {
    state.effectsDirty = true;
    window.clearTimeout(state.saveTimer);
    const revision = ++state.saveRevision;
    setSaveState("saving", () => t("saving"));
    state.saveTimer = window.setTimeout(() => {
      persistConfig({}, revision).catch((error) => toast(error.message, "error"));
    }, 260);
  }

  function savePlaybackIntent() {
    window.clearTimeout(state.saveTimer);
    state.effectsDirty = true;
    return persistConfig({ effects: { playing: state.effects.playing } })
      .catch(error => toast(error.renderMessage ?? error.message, "error"));
  }

  function selectProject(id) {
    const project = state.inventory.find((candidate) => candidate.id === id);
    const previous = window.__cwbWallpaperSelection;
    if (!project || project.hidden || project.eligible === false || state.libraryBusy
      || (project.id === state.selectedId && !state.sceneSelectingId && !previous?.error) || id === state.sceneSelectingId) return;

    window.clearTimeout(scenePreloadTimer);
    state.sceneSelectingId = id;
    const selection = { pending: true, error: null, promise: null };
    window.__cwbWallpaperSelection = selection;
    selection.promise = completeSelection(project, selection);
    return selection.promise;
  }

  async function completeSelection(project, selection) {
    // Warm Codex while the workbench loads, not only after its preview is ready.
    if (project.type === "scene") void requestScenePreload(project.id, { force: true });
    else { scenePreloadRequest = null; void requestScenePreload(null); }
    try {
      const operation = showProjectMedia(project);
      const mediaRevision = state.mediaRevision;
      const result = await operation;
      if (window.__cwbWallpaperSelection !== selection) return;
      if (mediaRevision !== state.mediaRevision || result.cancelled || !result.ok) {
        selection.error = "selectionBeforeApply";
        scenePreloadRequest = null;
        void requestScenePreload(null);
        return;
      }
      scenePreloadRequest = null;
      state.selectedId = project.id;
      renderInventory();
      updateNowPlaying();
      try { await persistConfig({ selectedId: project.id }); }
      catch (error) {
        selection.error = "saveBeforeApply";
        toast(() => t("wallpaperSelectionSaveFailed", { error: error.message }), "error");
      }
    } catch {
      selection.error = "selectionBeforeApply";
    } finally {
      selection.pending = false;
      if (window.__cwbWallpaperSelection === selection) state.sceneSelectingId = null;
    }
  }

  async function loadInventory({ showSkeleton = false } = {}) {
    if (showSkeleton) {
      state.loading = true;
      paint(elements.librarySummary, "textContent", () => t("scanningWallpapers"));
    }

    const payload = await api("inventory");
    const { projects, stats } = extractInventory(payload);
    state.inventory = projects.map(normalizeProject);
    state.stats = stats && typeof stats === "object" ? stats : {};
    state.markedIds = new Set([...state.markedIds].filter((id) => state.inventory.some((project) => project.id === id)));
    state.loading = false;

    if (state.selectedId && !state.inventory.some((project) => project.id === state.selectedId && project.eligible !== false)) {
      state.selectedId = null;
    }
    updateSourceLabel();
    renderInventory();
    updateNowPlaying();
    return payload;
  }

  async function loadConfig() {
    const payload = await api("config");
    const config = extractConfig(payload);
    if (payload.defaults) state.defaultEffects = { ...DEFAULT_EFFECTS, ...payload.defaults };
    state.glassQuickStyles = payload.glassQuickStyles ?? {};
    state.config = config;
    state.selectedId = String(
      config.selectedId
      ?? config.wallpaperId
      ?? config.selectedWallpaper?.id
      ?? state.selectedId
      ?? "",
    ) || null;
    state.effects = normalizeEffects(config.effects ?? config.appearance ?? config);
    const injected = payload.injected ?? config.injected ?? config.isInjected;
    if (typeof injected === "boolean") state.injected = injected;
    renderEffects();
    renderLibraryControls();
    return payload;
  }

  async function initialize() {
    hideError();
    setConnection("loading", () => t("connecting"), () => t("checkingBridge"));
    state.loading = true;

    const [configResult, inventoryResult] = await Promise.allSettled([
      loadConfig(),
      loadInventory({ showSkeleton: true }),
    ]);

    if (inventoryResult.status === "rejected") {
      state.loading = false;
      state.inventory = [];
      renderInventory();
      setConnection("error", () => t("bridgeOffline"), () => t("weLibraryReadFailed"));
      showError(() => t("libraryReadFailed"), () => inventoryResult.reason?.message ?? t("checkLocalService"));
      return;
    }

    if (configResult.status === "rejected") {
      state.effects = { ...DEFAULT_EFFECTS };
      renderEffects();
      toast(() => t("configReadFailed", { error: configResult.reason?.message ?? t("unknownError") }), "error");
    }

    state.connected = true;
    const selected = currentProject();
    if (selected) showProjectMedia(selected);
    else clearBackgroundMedia();
    renderInventory();
    updateNowPlaying();
    await loadLibraryDirectory().catch((error) => toast(error.message, "error"));
    await loadPlaylists().catch((error) => toast(error.message, "error"));
    await pollVideoTasks(true);
    setConnection(
      "connected",
      () => state.injected ? t("appliedToTarget") : t("localServiceConnected"),
      () => state.injected ? t("wallpaperSyncing") : t("availableWallpapers", { count: state.inventory.length }),
    );
  }

  function renderLibraryControls() {
    elements.batchHide.disabled = state.libraryBusy || state.markedIds.size === 0;
    paint(elements.batchHide, "textContent", () => {
      const label = t(state.hiddenView ? "restoreSelected" : "hideSelected");
      return state.markedIds.size ? `${label} (${state.markedIds.size})` : label;
    });
    elements.restoreAll.disabled = state.libraryBusy || !state.stats.hidden;
    for (const control of [elements.importButton, elements.importRating, elements.hiddenView,
      elements.migrateButton, elements.directoryInput, ...elements.ratingPolicy.querySelectorAll("input")]) {
      control.disabled = state.libraryBusy;
    }
    for (const input of elements.ratingPolicy.querySelectorAll("input")) {
      input.checked = (state.config.library?.allowedRatings ?? ["everyone", "pg13", "mature", "unrated"]).includes(input.value);
    }
  }

  const videoTasks = { polling: false, requesting: false, closed: false, video: null, cache: null, settingsVersion: 0, settingsSaving: 0 };
  const taskActive = job => job && !["completed", "failed", "cancelled"].includes(job.status);
  const taskLabels = { queued: "queued", probing: "probing", running: "processing", verifying: "verifying", committing: "committing",
    cancelling: "cancelling", stopping: "stopping", cancelled: "cancelled", completed: "completed", failed: "failed" };
  function renderVideoTasks() {
    const video = videoTasks.video, cache = videoTasks.cache, job = video?.job, migration = cache?.job;
    const busy = videoTasks.requesting || videoTasks.settingsSaving > 0 || taskActive(job) || cache?.busy;
    for (const control of $$('[data-video]')) {
      const value = state.config.video?.[control.dataset.video] ?? ({ faststart: true, useOptimized: false, fpsCap: 30, encoder: "auto" })[control.dataset.video];
      if (control.type === "checkbox") control.checked = Boolean(value);
      else if (document.activeElement !== control) control.value = value;
    }
    const capabilities = video?.capabilities;
    if (capabilities?.available !== null && capabilities?.available !== undefined) paint($("#videoToolsStatus"), "textContent", () => capabilities.available
      ? t("availableEncoders", { encoders: capabilities.encoders.join(t("listSeparator")) })
      : t("videoToolsUnavailable", { error: capabilities.error || "video_tool_unavailable" }));
    $("#videoJobProgress").value = job?.progress || 0;
    paint($("#videoJobStatus"), "textContent", () => job ? `${t(taskLabels[job.status] || job.status)} · ${Math.round(job.progress * 100)}%${job.encoder ? ` · ${job.encoder}` : ""}${job.fallback ? t("softwareFallback") : ""}${job.error ? ` · ${job.error}` : ""}` : t("noVideoJob"));
    $("#optimizeVideoButton").disabled = busy || currentProject()?.type !== "video" || currentProject()?.eligible === false;
    $("#probeVideoToolsButton").disabled = busy;
    $("#cancelVideoJobButton").disabled = videoTasks.requesting || !job || !["queued", "probing", "running", "verifying"].includes(job.status);
    $("#retryVideoJobButton").disabled = busy || !job || !["failed", "cancelled"].includes(job.status);
    $("#applyOptimizedVideoButton").disabled = busy || job?.status !== "completed" || currentProject()?.id !== job?.projectId;
    if (cache) paint($("#cacheDirectoryStatus"), "textContent", () => t("cacheLocations", {
      actual: cache.actualDirectory || t("default"),
      configured: cache.configuredDirectory || t("default"),
      override: cache.environmentOverride ? t("cacheOverride") : "",
    }));
    $("#cacheJobProgress").value = migration?.progress || 0;
    paint($("#cacheJobStatus"), "textContent", () => migration ? `${t(taskLabels[migration.status] || migration.status)} · ${Math.round(migration.progress * 100)}%${migration.error ? ` · ${migration.error}` : ""}` : t("noCacheJob"));
    $("#migrateCacheButton").disabled = busy || !cache || cache.environmentOverride;
    $("#cacheDirectoryInput").disabled = busy || cache?.environmentOverride;
    $("#cancelCacheJobButton").disabled = videoTasks.requesting || !migration || !["queued", "running"].includes(migration.status);
    $("#retryCacheJobButton").disabled = busy || cache?.environmentOverride || !migration || !["failed", "cancelled"].includes(migration.status);
    $("#resumeCacheJobButton").disabled = busy || cache?.environmentOverride || !cache?.recovery?.resumable;
  }
  async function pollVideoTasks(force = false) {
    if (videoTasks.closed || videoTasks.polling || document.hidden || (!force && $("#videoOptimizationPanel").parentElement.hidden
      && !taskActive(videoTasks.video?.job) && !taskActive(videoTasks.cache?.job))) return;
    videoTasks.polling = true;
    try {
      const [video, cache] = await Promise.allSettled([api("video-jobs"), api("cache")]);
      if (video.status === "fulfilled") videoTasks.video = video.value;
      else paint($("#videoToolsStatus"), "textContent", () => t("videoJobsUnavailable", { error: video.reason.message }));
      if (cache.status === "fulfilled") videoTasks.cache = cache.value;
      else paint($("#cacheDirectoryStatus"), "textContent", () => t("cacheStatusUnavailable", { error: cache.reason.message }));
      if (!videoTasks.closed) renderVideoTasks();
      // Job completion does not refresh media URLs or change the active source.
    } finally { videoTasks.polling = false; }
  }
  async function videoTaskOperation(route, body = {}) {
    if (videoTasks.requesting) return;
    videoTasks.requesting = true; renderVideoTasks();
    try {
      const result = await api(route, { method: "POST", body: JSON.stringify(body) });
      if (route.startsWith("video-")) {
        if (result.job) videoTasks.video = { ...videoTasks.video, job: result.job };
        if (result.capabilities) videoTasks.video = { ...videoTasks.video, capabilities: result.capabilities };
      } else if (result.job) videoTasks.cache = { ...videoTasks.cache, job: result.job };
      await pollVideoTasks(true);
    } catch (error) { toast(error.message, "error"); }
    finally { videoTasks.requesting = false; renderVideoTasks(); }
  }
  async function saveVideoSettings(patch) {
    const previous = state.config.video, version = ++videoTasks.settingsVersion;
    const next = { ...previous, ...patch }; state.config.video = next;
    videoTasks.settingsSaving++; renderVideoTasks();
    try {
      await persistConfig({ video: next });
      if (version !== videoTasks.settingsVersion) return;
      await loadInventory(); const project = currentProject(); if (project) await showProjectMedia(project);
    } catch (error) {
      let confirmed = null;
      if (version === videoTasks.settingsVersion) confirmed = (await api("config").catch(() => null))?.config?.video;
      if (version === videoTasks.settingsVersion) {
        state.config.video = confirmed || previous;
        const saved = confirmed && Object.entries(next).every(([key, value]) => confirmed[key] === value);
        setSaveState("error", () => saved ? t("appSaveUnconfirmed") : confirmed ? t("settingsNotSaved") : t("saveUnconfirmed"));
        toast(() => saved ? t("videoSaveUnconfirmed") : error.message, "error");
      }
    } finally { videoTasks.settingsSaving--; renderVideoTasks(); }
  }

  async function loadLibraryDirectory() {
    const payload = await api("library");
    paint(elements.directoryText, "textContent", () => t("libraryLocation", { directory: payload.directory }));
    elements.directoryText.title = payload.directory;
  }

  function activePlaylist() {
    return state.config.playlists?.items.find((item) => item.id === state.config.playlists.activeId);
  }

  function renderPlaylistStatus(status = {}) {
    const labels = { running: "rotationRunning", stopped: "rotationStopped", paused: "pausedByUser", insufficient: "notEnoughCandidates", busy: "rotationBusy", error: "rotationFailed" };
    paint($("#playlistStatusText"), "textContent", () => `${t(labels[status.state] ?? "loading")}${status.failedIds?.length ? t("skippedPlaylistEntries", { count: status.failedIds.length }) : ""}${status.error ? ` · ${status.error}` : ""}`);
  }

  function renderPlaylists() {
    const lists = state.config.playlists;
    if (!lists) return;
    for (const control of $$('#playlistTools input, #playlistTools select, #playlistTools button')) {
      control.disabled = state.playlistBusy || state.libraryBusy;
    }
    const select = $("#playlistSelect"); select.replaceChildren();
    for (const item of lists.items) {
      const option = document.createElement("option"); option.value = item.id;
      option.textContent = `${item.name} (${item.ids.length})`; select.append(option);
    }
    select.value = lists.activeId ?? "";
    $("#playlistEnabledInput").checked = lists.enabled;
    $("#playlistOrderSelect").value = lists.order;
    $("#playlistIntervalInput").value = lists.intervalSeconds;
    const entries = $("#playlistEntries"); entries.replaceChildren();
    const item = activePlaylist();
    for (const [index, id] of (item?.ids ?? []).entries()) {
      const li = document.createElement("li"); const label = document.createElement("span");
      const project = state.inventory.find((project) => project.id === id);
      paint(label, "textContent", () => `${index + 1}. ${project?.title ?? t("invalidProject")}${project?.eligible === false ? t("projectExcluded") : ""}`);
      paint(label, "title", () => label.textContent); li.append(label);
      for (const [text, delta] of [["↑", -1], ["↓", 1], ["remove", 0]]) {
        const button = document.createElement("button"); button.type = "button";
        paint(button, "textContent", () => delta === 0 ? t(text) : text);
        button.disabled = state.playlistBusy || state.libraryBusy || (delta !== 0 && (index + delta < 0 || index + delta >= item.ids.length));
        button.addEventListener("click", () => {
          const ids = [...item.ids];
          if (delta === 0) ids.splice(index, 1);
          else [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
          void playlistOperation({ action: "update", id: item.id, ids });
        }); li.append(button);
      }
      entries.append(li);
    }
    for (const button of [$("#playlistRenameButton"), $("#playlistDeleteButton"), $("#playlistAddCurrentButton"), $("#playlistAddMarkedButton"), $("#playlistNextButton")]) button.disabled = !item || state.playlistBusy || state.libraryBusy;
    $("#playlistEnabledInput").disabled ||= !item;
  }

  async function loadPlaylists() {
    const payload = await api("playlists");
    state.config.playlists = payload.config.playlists;
    renderPlaylists(); renderPlaylistStatus(payload.status);
    preloadWorkbenchScene(payload.status?.nextId);
  }

  async function playlistOperation(body, next = false) {
    if (state.playlistBusy || state.libraryBusy) return;
    state.playlistBusy = true; window.__cwbPlaylistBusy = true;
    renderPlaylists();
    try {
      window.clearTimeout(state.saveTimer);
      await persistConfig();
      if (typeof body === "function") body = await body();
      const result = await api(next ? "playlists/next" : "playlists/manage", { method: "POST", body: JSON.stringify(body) });
      state.config = { ...state.config, ...result.config };
      await syncServerPlayback(result);
      if (body.action === "import") toast(() => t("wePlaylistImported", { count: result.unmatchedCount }));
    } catch (error) { toast(error.message, "error"); await loadPlaylists().catch(() => {}); }
    finally { state.playlistBusy = false; window.__cwbPlaylistBusy = false; renderPlaylists(); }
  }

  async function syncServerPlayback(payload) {
    renderPlaylistStatus(payload.status);
    if (!state.effectsDirty) {
      state.effects = normalizeEffects({ ...payload.config.effects, onBattery: systemMediaSnapshot?.power.onBattery === true });
      // Older/lightweight responses may omit media. Absence is not a request
      // to disable a preference; merge only known, explicitly supplied booleans.
      const media = payload.config.media;
      if (media && typeof media === "object" && !Array.isArray(media)) {
        state.config.media = { ...state.config.media };
        for (const key of ["captureAudio", "nowPlaying", "allowControl", "onlineLyrics"]) {
          if (typeof media[key] === "boolean") state.config.media[key] = media[key];
        }
      }
      renderEffects();
    }
    const id = payload.config.selectedId;
    if (id === state.selectedId) { updateNowPlaying(); preloadWorkbenchScene(payload.status?.nextId); return; }
    const resultPromise = showProjectMedia(state.inventory.find((p) => p.id === id));
    const revision = state.mediaRevision;
    const result = await resultPromise;
    if (revision !== state.mediaRevision || result.cancelled) return;
    if (result.ok) {
      state.selectedId = id;
      state.config.selectedId = id;
      renderInventory(); updateNowPlaying();
      preloadWorkbenchScene(payload.status?.nextId);
    } else {
      // Never label the old frame as the newly requested selection. The server validates
      // the receipt in its write queue, so an old/ABA failure cannot undo a newer choice.
      const recovered = await api("playlists/failed", { method: "POST", body: JSON.stringify({ selectedId: id, revision: payload.revision }) });
      if (revision === state.mediaRevision) await syncServerPlayback(recovered);
    }
  }

  function systemLyricsStatusText(lyric, enabled) {
    if (!enabled) return t("lyricsEnableTrack");
    if (lyric?.state === 'ready') return t("lyricsSource", { source: lyric.source === 'local' ? t("localLrc") : lyric.source === 'online' ? t("onlineLyrics") : t("lyricsLoaded") });
    return ({ waiting: t("lyricsWaiting"), loading: t("lyricsLoading"), off: t("lyricsOffline"),
      not_found: t("lyricsNotFound"), unavailable: t("lyricsUnavailable") })[lyric?.state] || t("lyricsWaiting");
  }

  const mediaSourceLabels = { off: "off", starting: "mediaStarting", ready: "sourceActive", unavailable: "mediaUnavailable" };

  let systemMediaSnapshot = null, systemMediaPolling = false, systemMediaClosed = false, nextSystemMediaPoll = 0;
  async function pollSystemMedia() {
    if (systemMediaPolling || systemMediaClosed || !state.connected || document.hidden) return;
    if (Date.now() < nextSystemMediaPoll) return;
    nextSystemMediaPoll = Date.now() + (state.config.media?.captureAudio ? 100 : 1000);
    systemMediaPolling = true; const revision = state.mediaRevision;
    try {
      const snapshot = await api("media", { signal: AbortSignal.timeout(3000) });
      if (systemMediaClosed) return;
      const powerChanged = state.effects.onBattery !== (snapshot.power.onBattery === true);
      systemMediaSnapshot = snapshot;
      state.effects.onBattery = snapshot.power.onBattery === true;
      if (powerChanged) { previewSwitcher.update(); playVideoIfNeeded(); updateNowPlaying(); }
      const policy = cwbMedia.resolvePlayback(state.effects, { hidden: document.hidden === true, occluded: snapshot.occluded === true });
      const pauseReasons = { user: "userPause", hidden: "hiddenWindow", occluded: "coveredWindow", battery: "batteryPower" };
      paint($("#playbackPolicyStatus"), "textContent", () => policy.playing
        ? t("wallpaperPlaying")
        : t("wallpaperPaused", { reasons: policy.reasons.map(value => t(pauseReasons[value] ?? value)).join(t("listSeparator")) }));
      paint($("#systemMediaStatus"), "textContent", () => t("systemMediaSources", {
        audio: t(mediaSourceLabels[snapshot.sources.audio] ?? "mediaUnavailable"),
        media: t(mediaSourceLabels[snapshot.sources.media] ?? "mediaUnavailable"),
      }));
      paint($("#systemMediaTrack"), "textContent", () => snapshot.track ? t("trackTiming", { title: snapshot.track.title, artist: snapshot.track.artist, position: Math.floor(snapshot.track.position), duration: Math.floor(snapshot.track.duration) }) : t("noTrack"));
      $("#systemMediaLyrics").textContent = snapshot.lyric.text;
      paint($("#systemLyricsStatus"), "textContent", () => systemLyricsStatusText(snapshot.lyric, state.config.media?.nowPlaying === true));
      const cover = $("#systemMediaCover"), thumbnail = snapshot.inputs.find(input => input.op === "mediaThumbnail")?.value.thumbnail;
      if (thumbnail) { if (cover.getAttribute("src") !== thumbnail) cover.src = thumbnail; cover.hidden = false; }
      else { cover.removeAttribute("src"); cover.hidden = true; }
      for (const button of $$('[data-media-command]')) button.disabled = !snapshot.commands.includes(button.dataset.mediaCommand);
      if (revision !== state.mediaRevision || !policy.playing || document.hidden) return;
      const slot = activeSceneSlot?.projectId === state.selectedId ? activeSceneSlot : null;
      for (const input of snapshot.inputs) slot?.input?.(input);
      slot?.input?.({ op: "mediaStatus", value: { enabled: Boolean(snapshot.track) } });
      slot?.input?.({ op: "mediaCapabilities", value: { sessionId: snapshot.sessionId, commands: snapshot.commands } });
      slot?.input?.({ op: "lyrics", value: { text: snapshot.lyric.text, next: snapshot.lyric.next } });
    } catch { /* A media source may be unavailable; never substitute fixture music. */ }
    finally { systemMediaPolling = false; }
  }

  async function pollPlayback() {
    if (state.playbackPolling || !state.connected || state.libraryBusy || state.playlistBusy || state.effectsDirty
      || state.sceneSelectingId || state.previewLoadingRevision !== null) return;
    state.playbackPolling = true;
    const mediaRevision = state.mediaRevision, saveRevision = state.saveRevision;
    try {
      const payload = await api("playlists?state=1");
      if (state.libraryBusy || state.playlistBusy || state.effectsDirty || state.sceneSelectingId
        || mediaRevision !== state.mediaRevision || saveRevision !== state.saveRevision) return;
      await syncServerPlayback(payload);
    } catch { /* A disconnected service is surfaced by actions; do not spam polling errors. */ }
    finally { state.playbackPolling = false; }
  }

  async function libraryOperation(operation) {
    if (state.libraryBusy) return;
    state.libraryBusy = true;
    window.clearTimeout(scenePreloadTimer); forgetWorkbenchPreload(true);
    scenePreloadRequest = null; void requestScenePreload(null);
    hideError();
    state.cancelBatch = false;
    window.clearTimeout(state.saveTimer);
    renderInventory();
    updateNowPlaying();
    try {
      await persistConfig();
      setSaveState("saving", () => t("libraryTaskRunning"));
      await operation();
      state.markedIds.clear();
      await loadConfig();
      await loadInventory();
      showProjectMedia(currentProject());
      await loadLibraryDirectory();
      setSaveState("saved", () => t("librarySaved"));
    } catch (error) {
      // A host-sync error can happen after a disk commit; re-read, never assume rollback.
      await loadConfig().catch(() => {});
      await loadInventory().catch(() => {});
      showProjectMedia(currentProject());
      setSaveState("error", () => t("libraryOperationFailed"));
      showError(() => t("libraryOperationFailed"), error.renderMessage ?? error.message);
    } finally {
      state.libraryBusy = false;
      state.activeJobId = null;
      elements.cancelTask.disabled = true;
      renderInventory();
      updateNowPlaying();
    }
  }

  function manageLibrary(action, ids = [], extra = {}) {
    return libraryOperation(async () => {
      const payload = await api("library/manage", { method: "POST", body: JSON.stringify({ action, ids, ...extra }) });
      const warned = warnHostSync(payload);
      if (payload.cleanupPending || !warned) toast(() => payload.cleanupPending ? t("cleanupPending") : t("librarySaved"));
    });
  }

  function confirmLibrary(message) {
    // Native window.confirm is blocked by the desktop iframe's sandbox.
    const dialog = elements.confirmDialog;
    if (dialog.open) return Promise.resolve(false);
    paint(elements.confirmMessage, "textContent", message);
    dialog.returnValue = "cancel";
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
      dialog.showModal();
    });
  }

  function paintJob(job, label) {
    elements.assetTask.hidden = false;
    elements.taskProgress.max = Math.max(job.total, 1);
    elements.taskProgress.value = job.bytes;
    paint(elements.taskText, "textContent", () => {
      const status = t(taskLabels[job.status] || job.status);
      const detail = job.status === "failed" ? libraryError(job.errorCode, job.error) : null;
      return `${resolveText(label)} · ${Math.round(job.bytes / Math.max(job.total, 1) * 100)}% · ${status}${detail ? ` · ${detail}` : ""}`;
    });
    elements.cancelTask.disabled = !job.cancellable;
  }

  async function importFiles(files) {
    if (!files.length) return;
    const rating = elements.importRating.value;
    return libraryOperation(async () => {
      let completed = 0;
      for (const file of files) {
        if (state.cancelBatch) break;
        const { job } = await api("library/jobs", { method: "POST",
          body: JSON.stringify({ kind: "import", filename: file.name, size: file.size, rating }) });
        state.activeJobId = job.id;
        paintJob(job, file.name);
        let polling = false;
        const timer = window.setInterval(async () => {
          if (polling) return;
          polling = true;
          try { const payload = await api(`library/jobs/${job.id}`); if (state.activeJobId === job.id) paintJob(payload.job, file.name); }
          catch { /* Upload response remains authoritative if a progress read fails. */ }
          finally { polling = false; }
        }, 500);
        try {
          if (state.cancelBatch) await api(`library/jobs/${job.id}/cancel`, { method: "POST", body: "{}" });
          // File/Blob is streamed by Chromium; no arrayBuffer/Base64 is created.
          const payload = await api(`library/jobs/${job.id}/content`, {
            method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file,
          });
          paintJob(payload.job, file.name);
          if (payload.job.status === "cancelled") { state.cancelBatch = true; break; }
          if (payload.job.status !== "completed") throw localizedError(() =>
            libraryError(payload.job.errorCode, payload.job.error || t("importFailed")));
          completed += 1;
        } catch (error) {
          await api(`library/jobs/${job.id}/cancel`, { method: "POST", body: "{}" }).catch(() => {});
          if (state.cancelBatch) {
            const payload = await api(`library/jobs/${job.id}`).catch(() => null);
            if (payload) paintJob(payload.job, file.name);
            break;
          }
          throw localizedError(() => t("importFileFailed", {
            completed, total: files.length, file: file.name, error: error.renderMessage?.() ?? error.message,
          }));
        } finally {
          window.clearInterval(timer);
          state.activeJobId = null;
        }
      }
      toast(() => t("importResult", { status: state.cancelBatch ? t("importCancelled") : t("importComplete"), completed, total: files.length }));
    });
  }

  async function migrateLibrary() {
    const directory = elements.directoryInput.value.trim();
    if (!directory || !await confirmLibrary(() => t("confirmMoveLibrary"))) return;
    return libraryOperation(async () => {
      const { job } = await api("library/jobs", { method: "POST", body: JSON.stringify({ kind: "migrate", directory }) });
      state.activeJobId = job.id;
      let current = job;
      const deadline = Date.now() + 24 * 60 * 60 * 1000;
      while (!["completed", "failed", "cancelled"].includes(current.status) && Date.now() < deadline) {
        paintJob(current, () => t("libraryMigration"));
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        current = (await api(`library/jobs/${job.id}`)).job;
      }
      paintJob(current, () => t("libraryMigration"));
      if (current.status !== "completed") {
        await api(`library/jobs/${job.id}/cancel`, { method: "POST", body: "{}" }).catch(() => {});
        throw localizedError(() => libraryError(current.errorCode, current.error || t("libraryMigrationInterrupted")));
      }
      toast(() => t("libraryMigrationDone"));
    });
  }

  async function invokeAction(action, extra = {}) {
    return api("action", {
      method: "POST",
      body: JSON.stringify({ action, ...extra }),
    });
  }

  async function rescan() {
    window.clearTimeout(scenePreloadTimer); forgetWorkbenchPreload(true);
    scenePreloadRequest = null;
    setBusy(elements.rescanButton, true);
    elements.refreshLibraryButton.classList.add("is-spinning");
    elements.refreshLibraryButton.disabled = true;
    hideError();
    try {
      const payload = await invokeAction("rescan");
      await loadInventory({ showSkeleton: true });
      const selected = currentProject();
      if (selected) showProjectMedia(selected);
      setConnection("connected", () => t("scanComplete"), () => t("availableWallpapers", { count: state.inventory.length }));
      toast(() => responseMessage(payload, t("wallpapersFound", { count: state.inventory.length })));
    } catch (error) {
      setConnection("error", () => t("scanFailed"), () => t("cannotAccessWe"));
      showError(() => t("rescanFailed"), error.message);
    } finally {
      setBusy(elements.rescanButton, false);
      elements.refreshLibraryButton.classList.remove("is-spinning");
      elements.refreshLibraryButton.disabled = false;
    }
  }

  async function injectCodex() {
    const project = currentProject();
    if (!project) {
      toast(() => t("chooseFirst"), "error");
      return;
    }

    setBusy(elements.injectButton, true);
    setConnection("loading", () => t("injecting"), () => t("injectingDetail"));
    try {
      await persistConfig();
      const payload = await invokeAction("inject", { selectedId: project.id });
      state.injected = true;
      setConnection("connected", () => t("injected"), () => t("liveSyncWallpaper", { title: project.title }));
      toast(() => responseMessage(payload, t("injectionSuccess")));
    } catch (error) {
      setConnection("error", () => t("injectionFailed"), () => t("targetDisconnected"));
      showError(() => t("cannotInject"), error.message);
    } finally {
      setBusy(elements.injectButton, false);
      elements.injectButton.disabled = !currentProject();
    }
  }

  async function retryEngine() {
    const project = currentProject(); if (!project || !["scene", "web"].includes(project.type) || state.sceneSelectingId || state.previewLoadingRevision !== null) return;
    setBusy(elements.engineRetryButton, true);
    try {
      const preview = project.scenePreviewAvailable ? await showProjectMedia(project, { force: true }) : null;
      if (preview && !preview.ok) throw new Error(t("scenePreviewRetryFailed"));
      // A local preview retry must not implicitly attach to an unrelated host.
      let payload = null;
      if (state.injected) {
        try { payload = await invokeAction("retry-engine", { projectId: project.id }); }
        catch (error) {
          if (error.message === "gpu_source_not_failed") {
            toast(() => t("sceneReloadedHostHealthy"));
            return;
          }
          throw error;
        }
      }
      toast(() => responseMessage(payload, t("sceneReloaded")));
    } catch (error) { showError(() => t("sceneRetryIncomplete"), error.message); }
    finally { setBusy(elements.engineRetryButton, false); }
  }

  async function restoreCodex() {
    setBusy(elements.restoreButton, true);
    setConnection("loading", () => t("restoring"), () => t("removingEffects"));
    try {
      const payload = await invokeAction("restore");
      state.injected = false;
      await loadPlaylists();
      setConnection("connected", () => t("appearanceRestored"), () => t("keepsLocalPreview"));
      toast(() => responseMessage(payload, t("appearanceRestored")));
    } catch (error) {
      setConnection("error", () => t("restoreFailed"), () => t("effectsRemain"));
      showError(() => t("cannotRestore"), error.message);
    } finally {
      setBusy(elements.restoreButton, false);
    }
  }

  function readEffectsFromControls() {
    state.effects = {
      ...state.effects,
      brightness: Number(elements.brightnessRange.value),
      darkness: Number(elements.darknessRange.value),
      blur: Number(elements.blurRange.value),
      saturation: Number(elements.saturationRange.value),
      fit: elements.fitSelect.value,
      playing: elements.playbackToggle.checked,
    };
    renderEffects();
    scheduleConfigSave();
  }

  async function togglePlayback(forceValue = null) {
    state.effects.playing = forceValue == null ? !state.effects.playing : Boolean(forceValue);
    renderEffects();
    if (document.documentElement.dataset.cwbDesktopEmbedded === "true") return savePlaybackIntent();
    scheduleConfigSave();
    try {
      await invokeAction(state.effects.playing ? "play" : "pause", { selectedId: state.selectedId });
    } catch {
      // Preview playback works without a connected Codex renderer, so action failure is non-fatal.
    }
  }

  function bindEvents() {
    for (const button of $$("[data-glass-style]")) button.addEventListener("click", () => {
      const style = state.glassQuickStyles[button.dataset.glassStyle];
      if (!style || button.getAttribute("aria-pressed") === "true") return;
      Object.assign(state.effects, style);
      renderEffects();
      window.clearTimeout(state.saveTimer);
      state.effectsDirty = true;
      void persistConfig().catch((error) => toast(error.message, "error"));
    });
    elements.favoritesFilter.addEventListener("click", () => {
      state.favoritesOnly = !state.favoritesOnly;
      elements.favoritesFilter.setAttribute("aria-pressed", String(state.favoritesOnly));
      elements.favoritesFilter.classList.toggle("is-active", state.favoritesOnly);
      state.libraryPage = 1;
      renderInventory();
    });
    elements.librarySort.value = state.librarySort;
    elements.librarySort.addEventListener("change", () => {
      state.librarySort = elements.librarySort.value;
      try { window.localStorage.setItem(librarySortKey, state.librarySort); } catch { /* Keep the session choice. */ }
      state.libraryPage = 1;
      renderInventory();
    });
    window.addEventListener("cwb-workbench-locale-change", () => {
      if (["name", "type"].includes(state.librarySort)) renderInventory();
    });
    window.setInterval(() => void pollVideoTasks(), 1000);
    for (const control of $$('[data-video]')) control.addEventListener("change", () => {
      const value = control.type === "checkbox" ? control.checked : control.dataset.video === "fpsCap" ? Number(control.value) : control.value;
      void saveVideoSettings({ [control.dataset.video]: value });
    });
    $("#probeVideoToolsButton").addEventListener("click", () => void videoTaskOperation("video-tools/probe"));
    $("#optimizeVideoButton").addEventListener("click", () => {
      const project = currentProject(); if (project?.type !== "video") return;
      void videoTaskOperation("video-jobs", { id: project.id, options: { fpsCap: state.config.video?.fpsCap ?? 30, encoder: state.config.video?.encoder ?? "auto" } });
    });
    for (const [id, kind, action] of [["cancelVideoJobButton", "video-jobs", "cancel"], ["retryVideoJobButton", "video-jobs", "retry"],
      ["cancelCacheJobButton", "cache/jobs", "cancel"], ["retryCacheJobButton", "cache/jobs", "retry"]]) $("#" + id).addEventListener("click", () => {
      const job = (kind === "video-jobs" ? videoTasks.video : videoTasks.cache)?.job;
      if (job) void videoTaskOperation(`${kind}/${job.id}/${action}`);
    });
    $("#applyOptimizedVideoButton").addEventListener("click", () => {
      const job = videoTasks.video?.job;
      if (job?.status === "completed" && job.projectId === currentProject()?.id) void saveVideoSettings({ ...job.options, useOptimized: true });
    });
    $("#migrateCacheButton").addEventListener("click", async () => {
      const directory = $("#cacheDirectoryInput").value.trim();
      if (directory && await confirmLibrary(() => t("confirmMoveCache"))) void videoTaskOperation("cache/jobs", { directory });
    });
    $("#resumeCacheJobButton").addEventListener("click", () => void videoTaskOperation("cache/resume"));
    $("#playlistCreateButton").addEventListener("click", () => playlistOperation({ action: "create", name: $("#playlistNameInput").value || t("newPlaylist") }));
    $("#playlistRenameButton").addEventListener("click", () => playlistOperation({ action: "update", id: activePlaylist()?.id, name: $("#playlistNameInput").value }));
    $("#playlistDeleteButton").addEventListener("click", async () => {
      if (await confirmLibrary(() => t("confirmDeletePlaylist"))) await playlistOperation({ action: "delete", id: activePlaylist()?.id });
    });
    for (const [id, marked] of [["playlistAddCurrentButton", false], ["playlistAddMarkedButton", true]]) $("#" + id).addEventListener("click", () => {
      const item = activePlaylist(); if (!item) return;
      const added = marked ? [...state.markedIds] : [state.selectedId].filter(Boolean);
      void playlistOperation({ action: "update", id: item.id, ids: [...new Set([...item.ids, ...added])] });
    });
    $("#playlistSelect").addEventListener("change", () => playlistOperation({ action: "settings", activeId: $("#playlistSelect").value }));
    $("#playlistEnabledInput").addEventListener("change", () => playlistOperation({ action: "settings", enabled: $("#playlistEnabledInput").checked }));
    $("#playlistOrderSelect").addEventListener("change", () => playlistOperation({ action: "settings", order: $("#playlistOrderSelect").value }));
    $("#playlistIntervalInput").addEventListener("change", () => playlistOperation({ action: "settings", intervalSeconds: Number($("#playlistIntervalInput").value) }));
    $("#playlistNextButton").addEventListener("click", () => playlistOperation({}, true));
    $("#playlistRetryButton").addEventListener("click", () => playlistOperation({ action: "retry" }));
    $("#playlistImportButton").addEventListener("click", () => $("#playlistImportInput").click());
    $("#playlistImportInput").addEventListener("change", async () => {
      const file = $("#playlistImportInput").files[0]; $("#playlistImportInput").value = "";
      if (!file) return;
      if (file.size > 512 * 1024) { toast(() => t("playlistFileTooLarge"), "error"); return; }
      await playlistOperation(async () => ({ action: "import", value: await file.text() }));
    });
    window.setInterval(() => void pollPlayback(), 1500);
    window.setInterval(() => void pollSystemMedia(), 100);
    for (const control of $$('[data-media]')) control.addEventListener("change", () => {
      state.config.media = { ...state.config.media, [control.dataset.media]: control.checked }; scheduleConfigSave();
    });
    for (const button of $$('[data-media-command]')) button.addEventListener("click", async () => {
      const sessionId = systemMediaSnapshot?.sessionId; button.disabled = true;
      try { await api("media/control", { method: "POST", body: JSON.stringify({ command: button.dataset.mediaCommand, sessionId }) }); }
      catch { toast(() => t("mediaControlUnavailable"), "error"); }
      finally { void pollSystemMedia(); }
    });
    $("#systemLyricsInput")?.addEventListener("change", async () => {
      const input = $("#systemLyricsInput"), file = input.files[0], snapshot = systemMediaSnapshot; input.value = "";
      if (!file || !snapshot?.trackKey) return;
      if (file.size > 131072) { toast(() => t("lyricFileTooLarge"), "error"); return; }
      try { await api("media/lyrics", { method: "POST", body: JSON.stringify({ lrc: await file.text(), sessionId: snapshot.sessionId, trackKey: snapshot.trackKey }) }); toast(() => t("lyricsSaved")); }
      catch { toast(() => t("lyricsSaveFailed"), "error"); }
    });
    for (const control of $$('[data-effect]')) {
      const update = () => {
        const key = control.dataset.effect;
        if (control.type === "checkbox") state.effects[key] = control.checked;
        else if (control.tagName === "SELECT") {
          if (key === "glassTint" && (control.selectedIndex < 0 || state.effects[key] === control.value)) return;
          state.effects[key] = control.value;
        }
        else {
          if (control.value === "" || !Number.isFinite(Number(control.value))) return;
          state.effects[key] = clamp(control.value, Number(control.min), Number(control.max), state.effects[key]);
        }
        if (key === "positionX" || key === "positionY") {
          state.effects.position = `${state.effects.positionX}% ${state.effects.positionY}%`;
        }
        state.playRejectedRevision = -1;
        renderEffects();
        scheduleConfigSave();
      };
      control.addEventListener(control.type === "checkbox" ? "change" : "input", update);
      if (control.id === "glassTintSelect") control.addEventListener("change", update);
    }
    for (const group of $$("[data-segment-select]")) {
      const select = document.getElementById(group.dataset.segmentSelect);
      select.hidden = true;
      group.hidden = false;
      group.addEventListener("change", (event) => {
        select.value = event.target.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    elements.searchInput.addEventListener("input", () => {
      state.query = elements.searchInput.value;
      state.libraryPage = 1;
      renderInventory();
    });

    elements.typeFilters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      state.filter = button.dataset.filter;
      state.libraryPage = 1;
      elements.typeFilters.querySelectorAll("[data-filter]").forEach((chip) => chip.classList.toggle("is-active", chip === button));
      renderInventory();
    });

    elements.importButton.addEventListener("click", () => elements.importInput.click());
    elements.importInput.addEventListener("change", () => {
      const files = [...elements.importInput.files];
      elements.importInput.value = "";
      void importFiles(files);
    });
    elements.hiddenView.addEventListener("change", () => {
      state.hiddenView = elements.hiddenView.checked;
      state.libraryPage = 1;
      state.markedIds.clear();
      renderInventory();
    });
    elements.batchHide.addEventListener("click", () => manageLibrary(state.hiddenView ? "restore" : "hide", [...state.markedIds]));
    elements.restoreAll.addEventListener("click", () => manageLibrary("restore-all"));
    elements.ratingPolicy.addEventListener("change", () => {
      const allowedRatings = [...elements.ratingPolicy.querySelectorAll("input:checked")].map((input) => input.value);
      void libraryOperation(() => api("config", { method: "POST", body: JSON.stringify({ library: { allowedRatings } }) }));
    });
    elements.migrateButton.addEventListener("click", migrateLibrary);
    elements.cancelTask.addEventListener("click", async () => {
      state.cancelBatch = true;
      elements.cancelTask.disabled = true;
      if (state.activeJobId) {
        try { const payload = await api(`library/jobs/${state.activeJobId}/cancel`, { method: "POST", body: "{}" }); paintJob(payload.job, () => t("cancelTask")); }
        catch (error) { toast(error.message, "error"); }
      }
    });
    elements.moreWallpapers.addEventListener("click", () => { state.libraryPage += 1; renderInventory(); });

    for (const input of [
      elements.brightnessRange,
      elements.darknessRange,
      elements.blurRange,
      elements.saturationRange,
    ]) {
      input.addEventListener("input", readEffectsFromControls);
    }
    elements.fitSelect.addEventListener("change", readEffectsFromControls);
    elements.playbackToggle.addEventListener("change", () => togglePlayback(elements.playbackToggle.checked));
    elements.playButton.addEventListener("click", () => togglePlayback());

    elements.resetEffectsButton.addEventListener("click", () => {
      state.effects = normalizeEffects(state.defaultEffects);
      renderEffects();
      if (document.documentElement.dataset.cwbDesktopEmbedded === "true") void savePlaybackIntent();
      else scheduleConfigSave();
      toast(() => t("displayReset"));
    });

    elements.injectButton.addEventListener("click", injectCodex);
    elements.engineRetryButton.addEventListener("click", retryEngine);
    elements.engineFallbackSelect?.addEventListener("change", async () => {
      const project = currentProject(), select = elements.engineFallbackSelect;
      if (!project || !["scene", "web"].includes(project.type) || state.libraryBusy) return;
      const map = { ...state.config.engineFallbacks };
      if (select.value) map[project.id] = { staticId: select.value }; else delete map[project.id];
      select.disabled = true;
      try { await persistConfig({ engineFallbacks: map }); toast(() => t("staticFallbackSaved")); }
      catch (error) { toast(error.message, "error"); }
      finally { updateNowPlaying(); }
    });
    elements.restoreButton.addEventListener("click", restoreCodex);
    elements.rescanButton.addEventListener("click", rescan);
    elements.refreshLibraryButton.addEventListener("click", rescan);
    elements.emptyRescanButton.addEventListener("click", rescan);
    elements.retryButton.addEventListener("click", initialize);
    elements.dismissErrorButton.addEventListener("click", hideError);

    elements.openHelpButton.addEventListener("click", () => {
      if (typeof elements.helpDialog.showModal === "function") elements.helpDialog.showModal();
      else elements.helpDialog.setAttribute("open", "");
    });

    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        elements.searchInput.focus();
        elements.searchInput.select();
      }
      if (event.key === "Escape" && document.activeElement === elements.searchInput && elements.searchInput.value) {
        elements.searchInput.value = "";
        state.query = "";
        renderInventory();
      }
    });

    document.addEventListener("visibilitychange", () => {
      void pollSystemMedia();
      if (document.hidden) window.clearTimeout(scenePreloadTimer);
      previewSwitcher.update();
      playVideoIfNeeded();
    });
    window.addEventListener("cwb-desktop-injection-change", (event) => {
      state.injected = event.detail?.injected === true;
      const hostNames = event.detail?.hostNames ?? (event.detail?.hostName ? [event.detail.hostName] : []);
      const project = currentProject();
      setConnection(
        "connected",
        () => state.injected ? t("injectedInto", { host: hostNames.join(t("listSeparator")) || t("targetApp") }) : t("appearanceRestored"),
        () => state.injected && project ? t("liveSyncWallpaper", { title: project.title }) : t("availableWallpapers", { count: state.inventory.length }),
      );
    });
    window.addEventListener("pagehide", () => {
      videoTasks.closed = true;
      systemMediaClosed = true;
      window.clearTimeout(scenePreloadTimer); forgetWorkbenchPreload(); previewSwitcher.close();
    });

    // Progressive UI enhancements: batch management toggle, 5-tab settings inspector,
    // double-click slider reset, and optional Codex readability overlay preview.
    const libraryAside = $(".library");
    const batchManageToggle = $("#batchManageToggle");
    if (libraryAside && batchManageToggle) {
      batchManageToggle.addEventListener("click", () => {
        const next = !libraryAside.classList.contains("is-managing");
        libraryAside.classList.toggle("is-managing", next);
        batchManageToggle.setAttribute("aria-pressed", String(next));
      });
    }

    const previewModeSwitch = $("#previewModeSwitch");
    const codexOverlayPreview = $("#codexOverlayPreview");
    if (previewModeSwitch && codexOverlayPreview) {
      previewModeSwitch.addEventListener("click", (event) => {
        const button = event.target.closest("[data-preview-mode]");
        if (!button) return;
        state.previewMode = button.dataset.previewMode;
        codexOverlayPreview.hidden = state.previewMode !== "codex";
        updateWelcomeCard(currentProject());
        for (const item of previewModeSwitch.querySelectorAll("[data-preview-mode]")) {
          item.setAttribute("aria-pressed", String(item === button));
        }
      });
    }

    const settingsPanel = $("#settingsPanel");
    const settingsTabs = $("#settingsTabs");
    const authorPanelNode = $("#authorPropertiesPanel");
    const authorEmptyState = $("#authorEmptyState");
    const authorTabDot = $("#authorTabDot");
    if (settingsPanel && settingsTabs) {
      const tabs = [...settingsTabs.querySelectorAll("[data-settings-tab-trigger]")];
      const panels = settingsPanel.querySelectorAll("[data-settings-tab]");
      const setActiveSettingsTab = (tabName, { scroll = true } = {}) => {
        settingsPanel.dataset.activeTab = tabName;
        for (const button of tabs) {
          const selected = button.dataset.settingsTabTrigger === tabName;
          button.setAttribute("aria-selected", String(selected));
          button.tabIndex = selected ? 0 : -1;
        }
        for (const panel of panels) panel.hidden = panel.dataset.settingsTab !== tabName;
        if (tabName === "video") void pollVideoTasks(true);
        if (scroll) settingsPanel.scrollTop = 0;
      };
      const syncAuthorTabIndicator = () => {
        const hasAuthor = Boolean(authorPanelNode && !authorPanelNode.hidden);
        if (authorTabDot) authorTabDot.hidden = !hasAuthor;
        if (authorEmptyState) authorEmptyState.hidden = hasAuthor;
      };
      settingsPanel.classList.add("has-tabs");
      setActiveSettingsTab("appearance", { scroll: false });
      syncAuthorTabIndicator();
      settingsTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-settings-tab-trigger]");
        if (button) setActiveSettingsTab(button.dataset.settingsTabTrigger);
      });
      settingsTabs.addEventListener("keydown", (event) => {
        const index = tabs.indexOf(event.target);
        if (index < 0) return;
        const destinations = { ArrowLeft: (index + tabs.length - 1) % tabs.length,
          ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
        if (!Object.hasOwn(destinations, event.key)) return;
        event.preventDefault();
        const next = tabs[destinations[event.key]];
        setActiveSettingsTab(next.dataset.settingsTabTrigger);
        next.focus();
      });
      const revealControlTab = (event) => {
        const owner = event.target instanceof Element ? event.target.closest("[data-settings-tab]") : null;
        const tabName = owner?.dataset.settingsTab;
        if (tabName && settingsPanel.dataset.activeTab !== tabName) {
          setActiveSettingsTab(tabName, { scroll: false });
        }
      };
      settingsPanel.addEventListener("input", revealControlTab, true);
      settingsPanel.addEventListener("change", revealControlTab, true);
      settingsPanel.addEventListener("focusin", revealControlTab, true);
      if (authorPanelNode && typeof MutationObserver === "function") {
        new MutationObserver(syncAuthorTabIndicator).observe(authorPanelNode, { attributes: true, attributeFilter: ["hidden"] });
      }
    }

    for (const [input, key] of [
      [elements.brightnessRange, "brightness"],
      [elements.darknessRange, "darkness"],
      [elements.blurRange, "blur"],
      [elements.saturationRange, "saturation"],
    ]) {
      input?.addEventListener("dblclick", () => {
        const fallback = state.defaultEffects[key] ?? DEFAULT_EFFECTS[key];
        if (fallback === undefined) return;
        input.value = String(fallback);
        readEffectsFromControls();
      });
    }
  }

  elements.backgroundPlaceholder.classList.add("is-visible");
  elements.injectButton.disabled = true;
  bindEvents();
  renderEffects();
  initialize();
})();
