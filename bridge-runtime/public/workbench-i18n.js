(() => {
  "use strict";

  // Each row is [Simplified Chinese, English]. Keep variable names identical in both messages.
  const messages = {
    desktopStartup: ["桌面启动与快捷键", "Desktop startup & shortcut"],
    launchAtLogin: ["开机静默启动（托盘）", "Launch at login (to tray)"],
    nextWallpaperHotkey: ["下一张壁纸热键", "Next wallpaper hotkey"],
    hotkeyOff: ["关闭", "Off"],
    hotkeyIdle: ["热键未启用", "Hotkey inactive"],
    hotkeyActive: ["热键已启用", "Hotkey active"],
    hotkeyConflict: ["热键已被占用，请选择其他组合", "Hotkey is in use. Choose another shortcut."],
    desktopStartupInvalid: ["桌面启动或热键设置无效", "Invalid desktop startup or shortcut setting"],
    desktopStartupSaveFailed: ["无法保存桌面启动与快捷键设置", "Could not save desktop startup and shortcut settings"],
    trayPause: ["暂停壁纸", "Pause Wallpaper"],
    trayResume: ["继续壁纸", "Resume Wallpaper"],
    trayNext: ["下一张壁纸", "Next Wallpaper"],
    trayFavorites: ["收藏壁纸", "Favorites"],
    trayNoFavorites: ["暂无收藏", "No favorites yet"],
    trayNextPaused: ["壁纸已手动暂停，请继续播放后再切换。", "Wallpaper is paused. Resume playback before switching."],
    trayNextBusy: ["资源库正在处理任务，请稍后再切换。", "The library is busy. Try switching again shortly."],
    trayNextUnavailable: ["没有可切换的下一张壁纸。", "No next wallpaper is available."],
    trayFavoriteUnavailable: ["该收藏壁纸已不可用。", "This favorite is no longer available."],
    trayPlaybackUnavailable: ["壁纸操作暂时不可用。", "Wallpaper playback is temporarily unavailable."],
    dynamicWallpaperPreview: ["动态壁纸预览", "Dynamic wallpaper preview"],
    isolatedScenePreview: ["隔离 Scene 实时预览", "Isolated live Scene preview"],
    targetSettings: ["目标应用设置", "Target app settings"],
    applyToTarget: ["应用到目标", "Apply to target"],
    detectingTargets: ["正在读取安装目标…", "Detecting installed apps…"],
    target: ["目标", "Target"],
    targetApp: ["目标应用", "Target app"],
    detectTargets: ["重新检测目标应用", "Detect target apps again"],
    chooseExe: ["选择 EXE", "Choose EXE"],
    chooseFile: ["选择文件", "Choose file"],
    chooseFolder: ["选择目录", "Choose folder"],
    cdpPort: ["CDP 端口", "CDP port"],
    adaptiveCompatibility: ["自适应兼容", "Adaptive compatibility"],
    compactCompatibility: ["兼容", "Compat."],
    restoreAppearance: ["恢复官方外观", "Restore official appearance"],
    restoreAppearanceShort: ["恢复官方外观", "Restore"],
    applyWallpaper: ["应用壁纸", "Apply wallpaper"],
    versionUpdate: ["版本更新", "Version update"],
    openRelease: ["打开 GitHub 发布页", "Open GitHub release"],
    dismissVersion: ["忽略此版本", "Skip this version"],
    weLibrary: ["Wallpaper Engine 壁纸库", "Wallpaper Engine library"],
    brandSubtitle: ["AI 桌面端动态壁纸工作台", "Live wallpapers for AI desktop apps"],
    searchLocal: ["搜索本机壁纸…", "Search local wallpapers…"],
    searchWallpaper: ["搜索壁纸", "Search wallpapers"],
    typeFilter: ["按类型筛选", "Filter by type"],
    favorites: ["收藏", "Favorites"],
    wallpaperSort: ["壁纸排序", "Sort wallpapers"],
    sortDefault: ["默认", "Default"],
    sortRecent: ["最近使用", "Recent"],
    sortName: ["名称", "Name"],
    sortType: ["类型", "Type"],
    favoriteWallpaper: ["收藏「{title}」", "Favorite “{title}”"],
    pinWallpaper: ["置顶「{title}」", "Pin “{title}”"],
    all: ["全部", "All"],
    video: ["视频", "Video"],
    image: ["图片", "Image"],
    web: ["网页", "Web"],
    scene: ["场景", "Scene"],
    importWallpaper: ["导入壁纸", "Import wallpapers"],
    importWallpaperShort: ["+ 导入壁纸", "+ Import"],
    batchHelp: ["显示每张壁纸的勾选与分级栏", "Show selection and rating controls for each wallpaper"],
    batchManage: ["批量管理", "Batch manage"],
    hidden: ["已隐藏", "Hidden"],
    libraryRules: ["库管理与内容规则", "Library & content rules"],
    hideSelected: ["隐藏所选", "Hide selected"],
    restoreAll: ["恢复全部隐藏", "Restore all hidden"],
    importRating: ["导入默认分级", "Default import rating"],
    unrated: ["未分级", "Unrated"],
    allowedRatings: ["允许显示与播放的分级", "Ratings allowed in the library and playback"],
    libraryRemovalHelp: ["隐藏不删除源文件。移除只对本程序导入的文件开放。", "Hiding keeps source files. Only imported files can be removed."],
    loadingLibraryPath: ["资源位置正在读取…", "Reading library location…"],
    migrationParent: ["迁移到已有目录（创建专属子目录）", "Move to an existing folder (creates a subfolder)"],
    libraryPathExample: ["例如 D:\\Wallpapers", "Example: D:\\Wallpapers"],
    copyVerifySwitch: ["复制、验证并切换目录", "Copy, verify & switch"],
    migrationKeepsSources: ["旧目录保留，不移动或删除 WE 原始项目。", "The old folder and original WE projects are kept."],
    preparingImport: ["准备导入…", "Preparing import…"],
    cancelTask: ["取消任务", "Cancel task"],
    playlistTools: ["播放列表、轮播与过场", "Playlists, rotation & transitions"],
    currentList: ["当前列表", "Current list"],
    currentPlaylist: ["当前播放列表", "Current playlist"],
    playlistName: ["列表名称", "Playlist name"],
    newPlaylistName: ["新列表名称", "New playlist name"],
    create: ["新建", "New"],
    rename: ["重命名", "Rename"],
    deletePlaylist: ["删除列表", "Delete playlist"],
    addCurrent: ["添加当前", "Add current"],
    addSelected: ["添加勾选", "Add selected"],
    importWeJson: ["导入 WE JSON", "Import WE JSON"],
    playlistEntries: ["列表顺序", "Playlist order"],
    enableRotation: ["启用轮播", "Enable rotation"],
    sequential: ["顺序", "Sequential"],
    random: ["随机（不连续重复）", "Random (no immediate repeats)"],
    intervalSeconds: ["间隔秒（5–86400）", "Interval in seconds (5–86400)"],
    nextWallpaper: ["下一张", "Next wallpaper"],
    retryInvalid: ["重试失效项", "Retry unavailable items"],
    rotationStopped: ["轮播已停止", "Rotation stopped"],
    localWallpapers: ["本机壁纸", "Local wallpapers"],
    connectingWe: ["正在连接 Wallpaper Engine…", "Connecting to Wallpaper Engine…"],
    refreshList: ["刷新列表", "Refresh list"],
    refreshWallpaperList: ["刷新壁纸列表", "Refresh wallpaper list"],
    wallpaperList: ["壁纸列表", "Wallpaper list"],
    showMore: ["显示更多壁纸", "Show more wallpapers"],
    noWallpapers: ["没有找到壁纸", "No wallpapers found"],
    emptyFiltered: ["尝试更换关键词或筛选类型。", "Try a different search or filter."],
    rescanLocal: ["重新扫描本机", "Rescan this computer"],
    weLocalLibrary: ["Wallpaper Engine 本地库", "Wallpaper Engine local library"],
    help: ["使用说明", "Help"],
    connecting: ["正在连接", "Connecting"],
    checkingBridge: ["检查本地桥接服务", "Checking local bridge service"],
    rescan: ["重新扫描", "Rescan"],
    retryScene: ["重试场景", "Retry Scene"],
    retrySceneHelp: ["仅在引擎失败后显式重新加载，不会自动循环重试", "Manually reload after an engine failure. Retries are never automatic."],
    staticFallbackHelp: ["没有已显示画面且引擎失败时，先尝试包外内嵌视频，再使用所选图片和预览图；不自动切回 VP8", "If the engine fails before displaying a frame, try the embedded video, then the chosen image and preview. VP8 is restored manually."],
    staticFallback: ["静态回退", "Static fallback"],
    fallbackImage: ["场景或网页的自定义静态回退图片", "Custom fallback image for Scene or Web wallpaper"],
    defaultPreview: ["默认预览图", "Default preview image"],
    injectApp: ["注入应用", "Inject into app"],
    liveWallpaperPreview: ["壁纸实时预览", "Live wallpaper preview"],
    livePreviewHeading: ["实时预览", "LIVE PREVIEW"],
    liveEffectSync: ["所有视觉调节都会实时同步到目标应用", "Visual adjustments sync live to the target app"],
    previewMode: ["预览视图模式", "Preview mode"],
    purePreview: ["纯壁纸", "Pure wallpaper"],
    overlayPreview: ["界面叠加预览", "Overlay preview"],
    newChat: ["+ 新对话", "+ New chat"],
    recentThreads: ["最近线程", "Recent threads"],
    mockBrightness: ["调整壁纸亮度与遮罩对比度", "Adjust wallpaper brightness and overlay contrast"],
    mockReadability: ["检查代码文本可读性", "Check code readability"],
    mockMusic: ["同步系统音乐与歌词联动", "Sync system music and lyrics"],
    mockQuestion: ["当前亮度和暗化遮罩下，文字和代码块的对比度够清晰吗？", "Are the text and code blocks readable at this brightness and overlay level?"],
    mockAnswerStart: ["拖动右侧「亮度」「暗化遮罩」或「背景模糊」会实时作用于背后壁纸，方便直接评估", "Adjust brightness, dark overlay, or background blur to see how the wallpaper affects readability in"],
    mockAnswerEnd: ["实际阅读体验。", "with those settings."],
    mockComposer: ["向 AI 提问，@ 引用文件…", "Ask AI, or type @ to reference files…"],
    chooseWallpaper: ["选择一张壁纸开始预览", "Choose a wallpaper to preview"],
    previewHelp: ["视频、Web 与静态预览将在这里实时显示。", "Video, Web, and still previews appear here."],
    pausePreview: ["暂停预览", "Pause preview"],
    playPause: ["播放/暂停", "Play/Pause"],
    currentWallpaper: ["当前壁纸", "Current wallpaper"],
    previewPlaying: ["本地预览中", "Local preview playing"],
    wallpaperSettings: ["壁纸显示设置", "Wallpaper display settings"],
    displaySettings: ["显示设置", "Settings"],
    theme: ["工作台主题", "Workbench theme"],
    lightTheme: ["浅色主题", "Light theme"],
    darkTheme: ["深色主题", "Dark theme"],
    resetDisplay: ["重置显示设置", "Reset display settings"],
    settingsCategories: ["设置分类", "Settings categories"],
    appearance: ["画面", "Appearance"],
    glass: ["玻璃", "Glass"],
    playback: ["播放", "Playback"],
    author: ["作者", "Author"],
    music: ["音乐", "Music"],
    imageQuality: ["画质与遮罩", "Image quality & overlay"],
    brightness: ["亮度", "Brightness"],
    darkOverlay: ["暗化遮罩", "Dark overlay"],
    backgroundBlur: ["背景模糊", "Background blur"],
    saturation: ["色彩饱和度", "Saturation"],
    fitMode: ["填充方式", "Fit mode"],
    cover: ["填充", "Cover"],
    contain: ["适应", "Contain"],
    stretch: ["拉伸", "Stretch"],
    framing: ["取景与精细色彩", "Framing & color"],
    horizontalPositionPercent: ["水平位置 %", "Horizontal position %"],
    horizontalPosition: ["水平位置", "Horizontal position"],
    verticalPositionPercent: ["垂直位置 %", "Vertical position %"],
    verticalPosition: ["垂直位置", "Vertical position"],
    zoomPercent: ["缩放 %", "Zoom %"],
    zoom: ["缩放", "Zoom"],
    contrastPercent: ["对比度 %", "Contrast %"],
    contrast: ["对比度", "Contrast"],
    wallpaperOpacityPercent: ["壁纸不透明度 %", "Wallpaper opacity %"],
    wallpaperOpacity: ["壁纸不透明度", "Wallpaper opacity"],
    mirrorHorizontally: ["水平镜像", "Mirror horizontally"],
    liquidGlass: ["液态玻璃", "Liquid Glass"],
    materialPreview: ["材质预览", "Material preview"],
    glassQuickStyles: ["玻璃快捷样式", "Glass quick styles"],
    glassMinimalClear: ["极简透明", "Minimal Clear"],
    glassDeepFrosted: ["深邃磨砂", "Deep Frosted"],
    glassFrostCrystal: ["冰霜通透", "Frost Crystal"],
    liquidGlassSettings: ["液态玻璃参数", "Liquid Glass settings"],
    sidebar: ["左侧栏", "Sidebar"],
    composerAndBubbles: ["输入框/气泡", "Composer & bubbles"],
    glassTint: ["玻璃色调", "Glass tint"],
    glassDark: ["深邃", "Dark"],
    glassNeutral: ["中性", "Neutral"],
    glassFrost: ["冰霜", "Frost"],
    materialSettings: ["材质参数", "Material settings"],
    glassOpacity: ["玻璃透明度", "Glass opacity"],
    glassBlur: ["玻璃模糊", "Glass blur"],
    borderHighlight: ["边框高光", "Border highlight"],
    autoplay: ["自动播放", "Autoplay"],
    wallpaperAudio: ["壁纸声音", "Wallpaper audio"],
    pauseHidden: ["隐藏暂停", "Pause when hidden"],
    pauseBattery: ["电池暂停", "Pause on battery"],
    pauseOccluded: ["遮挡暂停", "Pause when covered"],
    pauseOccludedHelp: ["被其他窗口盖住时省电", "Save power when covered by other windows"],
    playbackControls: ["播放控制", "Playback controls"],
    playbackRate: ["播放倍速", "Playback speed"],
    volumePercent: ["音量 %", "Volume %"],
    volume: ["音量", "Volume"],
    webLoopSettings: ["Web 壁纸循环设置", "Web wallpaper loop settings"],
    webLoopHold: ["Web 单套循环停留", "Web single-loop pause"],
    webLoopHoldHelp: ["播完停 N 秒再继续；0 关闭。仅对支持单套循环的 Web 壁纸生效。", "Pause N seconds after a loop. Set 0 to disable. Requires a compatible Web wallpaper."],
    webSingleLoop: ["Web 壁纸自动单套循环", "Automatically use a single Web loop"],
    webSingleLoopHelp: ["切换穿搭或重新加载后自动恢复，不需要点击壁纸内的按钮", "Resume automatically after a wallpaper variation change or reload."],
    transitions: ["切换过场", "Transitions"],
    transitionHelp: ["手动选择和轮播共用过场；新媒体就绪后切换。系统减少动态效果时自动硬切。", "Applies to manual selection and rotation when the new media is ready. With reduced motion, the wallpaper switches instantly."],
    transitionEffect: ["过场效果", "Transition effect"],
    cut: ["硬切", "Cut"],
    fade: ["淡化", "Fade"],
    push: ["推移", "Push"],
    wipe: ["擦除", "Wipe"],
    iris: ["光圈", "Iris"],
    stripes: ["条带", "Stripes"],
    transitionDirection: ["切换方向", "Transition direction"],
    left: ["向左", "Left"],
    right: ["向右", "Right"],
    up: ["向上", "Up"],
    down: ["向下", "Down"],
    durationMs: ["时长 ms", "Duration (ms)"],
    transitionDuration: ["过场时长", "Transition duration"],
    reduceMotion: ["减少动态效果", "Reduce motion"],
    reduceMotionHelp: ["关闭过场动画，直接切换壁纸", "Switch wallpapers without transition animations"],
    noAuthorProperties: ["当前壁纸无作者属性", "No author properties for this wallpaper"],
    authorPropertiesHelp: ["支持自定义参数的 Wallpaper Engine 场景或网页壁纸会在这里显示专属调节项。", "Compatible Wallpaper Engine Scene and Web wallpapers show their custom controls here."],
    systemMusic: ["系统音乐联动", "System music integration"],
    systemAudioSpectrum: ["系统音频频谱", "System audio spectrum"],
    audioCaptureHelp: ["采集系统输出，不使用麦克风", "Capture system output without using the microphone"],
    readCurrentTrack: ["读取当前歌曲", "Read current track"],
    currentTrackHelp: ["同步歌名、封面与播放时间线", "Sync track title, artwork, and timing"],
    allowPlayerControl: ["允许壁纸控制播放器", "Allow wallpaper to control the player"],
    supportedWallpapersOnly: ["仅对受支持的壁纸生效", "Works with supported wallpapers"],
    onlineLyrics: ["在线同步歌词", "Online synced lyrics"],
    onlineLyricsHelp: ["发送歌名 / 歌手查询，本地歌词优先", "Search by song title and artist. Local lyrics take priority."],
    systemMediaDisabled: ["系统媒体尚未启用", "System media is disabled"],
    trackArtwork: ["当前歌曲封面", "Current track artwork"],
    noTrack: ["没有当前歌曲", "No current track"],
    lyricsEnableTrack: ["歌词：先启用歌曲读取", "Lyrics: enable current track first"],
    mediaTransport: ["系统媒体播放控制", "System media playback controls"],
    previousTrack: ["上一首", "Previous"],
    pause: ["暂停", "Pause"],
    nextTrack: ["下一首", "Next"],
    importLyrics: ["导入本地歌词", "Import local lyrics"],
    importLyricsHelp: ["LRC 格式 · 最大 128 KiB · 应用到当前歌曲", "LRC format · Up to 128 KiB · Applies to the current track"],
    videoOptimization: ["视频优化与缓存", "Video optimization & cache"],
    videoOptimizationHelp: ["转码期间继续播放原片；完成后由你应用优化版。Faststart 使用虚拟布局，不复制整份原片，也不保证任意视频一秒首帧。", "The original keeps playing during encoding. Apply the optimized copy when ready. Faststart uses a virtual layout without copying the full original. Time to first frame varies by video."],
    virtualFaststart: ["Faststart 虚拟前置", "Virtual Faststart"],
    faststartHelp: ["不支持的 MP4 布局保留原样", "Unsupported MP4 layouts are left as-is"],
    preferOptimized: ["优先使用已校验的优化版本", "Prefer verified optimized versions"],
    preferOptimizedHelp: ["没有可用版本时继续播放原片", "Play the original when no optimized copy is available"],
    frameRateLimit: ["帧率上限", "Frame rate cap"],
    videoEncoder: ["视频编码器", "Video encoder"],
    encoderAuto: ["自动硬件 → 软件回退", "Automatic hardware → software fallback"],
    encoderSoftware: ["软件 libx264", "Software libx264"],
    encoderNvenc: ["NVENC → 软件回退", "NVENC → software fallback"],
    encoderQsv: ["QSV → 软件回退", "QSV → software fallback"],
    encoderAmf: ["AMF → 软件回退", "AMF → software fallback"],
    probeVideoTools: ["探测本机 ffmpeg / ffprobe", "Detect local ffmpeg / ffprobe"],
    probeVideoToolsHelp: ["未探测；缺少工具时原片播放不受影响。可设置 CWB_FFMPEG_PATH / CWB_FFPROBE_PATH 后重新启动桥。", "Tools have yet to be checked. Originals play without them. You can set CWB_FFMPEG_PATH / CWB_FFPROBE_PATH and restart the bridge."],
    optimizeCurrent: ["优化当前视频", "Optimize current video"],
    cancel: ["取消", "Cancel"],
    retry: ["重试", "Retry"],
    videoProgress: ["视频优化进度", "Video optimization progress"],
    noVideoJob: ["没有视频任务", "No video jobs"],
    applyOptimized: ["应用已验证优化版", "Apply verified optimized copy"],
    cachePathPending: ["缓存路径尚未读取", "Cache path has yet to be read"],
    migrateCache: ["迁移缓存目录", "Move cache folder"],
    cachePathPlaceholder: ["已存在父目录的绝对路径", "Absolute path to an existing parent folder"],
    migrateCacheHelp: ["复制到 CodexWallpaperBridge-cache 子目录，校验后切换路径。保留源缓存和未知文件，不移动 WE 原件、自定义库或本地歌词。环境覆盖启用时不允许迁移。", "Copy to CodexWallpaperBridge-cache and switch after verification. The source cache, unknown files, WE originals, custom library, and local lyrics stay in place. An environment override prevents migration."],
    copyVerifyMigrate: ["复制、校验并迁移", "Copy, verify & move"],
    resumeMigration: ["恢复中断迁移", "Resume interrupted migration"],
    cacheProgress: ["缓存迁移进度", "Cache migration progress"],
    noCacheJob: ["没有缓存迁移任务", "No cache migration jobs"],
    projectEffectsHelp: ["Web 与场景壁纸的实时效果取决于项目类型；不支持时会自动使用预览图。", "Live effects depend on the Web or Scene project. Unsupported projects use the preview image."],
    settingsSaved: ["设置已保存", "Settings saved"],
    hostSyncWarning: ["设置已保存，但未能同步到 {hosts}。请重新应用壁纸。", "Settings saved. Sync failed for {hosts}. Reapply the wallpaper to try again."],
    localOnly: ["仅在本机生效", "Applies locally only"],
    connectionFailed: ["连接失败", "Connection failed"],
    bridgeUnavailable: ["无法连接本地桥接服务。", "Unable to reach the local bridge service."],
    dismissNotice: ["关闭提示", "Dismiss notice"],
    gettingStarted: ["如何使用", "Getting started"],
    quickStart: ["快速上手", "QUICK START"],
    close: ["关闭", "Close"],
    chooseLocalWallpaper: ["选择本机壁纸", "Choose a local wallpaper"],
    chooseLocalWallpaperHelp: ["从左侧库中挑选视频、网页或场景壁纸。", "Pick a video, Web, or Scene wallpaper from the library on the left."],
    adjustDisplay: ["调整显示效果", "Adjust display effects"],
    adjustDisplayHelp: ["设置亮度、模糊和暗化，让文字保持清晰。", "Tune brightness, blur, and the dark overlay to keep text readable."],
    applyToTargetApp: ["应用到目标应用", "Apply to the target app"],
    applyToTargetHelp: ["在顶部选择 Codex 或 Antigravity，点击应用即可生效。", "Select Codex or Antigravity at the top, then click Apply."],
    restoreTip: ["你可以随时点击「恢复官方外观」完整移除背景效果。", "Use Restore official appearance at any time to remove the background effects."],
    confirmResourceOperation: ["确认资源操作", "Confirm library operation"],
    confirm: ["确认", "Confirm"],
    manage: ["管理", "Manage"],
    wallpaperRating: ["壁纸内容分级", "Wallpaper content rating"],
    restore: ["恢复", "Restore"],
    remove: ["移除", "Remove"],
    unnamedWallpaper: ["未命名壁纸 {number}", "Untitled wallpaper {number}"],
    bridgeOfflineError: ["无法连接本地桥接服务，请确认程序仍在运行。", "Unable to reach the local bridge service. Check that Lumina is running."],
    httpError: ["请求失败（HTTP {status}）", "Request failed (HTTP {status})"],
    filteredCount: ["匹配 {count} / {total} 张 · 隐藏 {hidden} 张", "{count} of {total} shown · {hidden} hidden"],
    wallpaperCounts: ["{count} 张壁纸 · {live} 张可动态预览", "Wallpapers: {count} · Live previews: {live}"],
    noScannedProjects: ["未扫描到可用项目", "No compatible projects found"],
    selectWallpaper: ["选择壁纸：{title}", "Select wallpaper: {title}"],
    livePreview: ["动态预览", "Live preview"],
    stillImage: ["静态图片", "Still image"],
    previewImage: ["预览图", "Preview image"],
    wallpaperPreviewAlt: ["{title} 预览图", "Preview of {title}"],
    selectToManage: ["选择管理：{title}", "Select for batch management: {title}"],
    batchLimit: ["每批最多管理 100 张壁纸", "Select up to 100 wallpapers per batch"],
    projectRating: ["{title} 的内容分级", "Content rating for {title}"],
    confirmRemoveWallpaper: ["移除库索引和当前目录的「{title}」文件？迁移保留的旧副本与 WE 源文件不会删除。", "Remove “{title}” from the library and delete its file in the current folder? Earlier copies and WE source files are preserved."],
    emptyUnfiltered: ["可以导入 JPG、PNG 或 MP4，也可以扫描 Wallpaper Engine 本地库。", "Import JPG, PNG, or MP4 files, or scan your local Wallpaper Engine library."],
    autoplayRejected: ["浏览器拒绝自动播放，请点击播放；有声壁纸可能需要在目标应用中交互后重新应用。", "The browser blocked autoplay. Click Play. For wallpaper audio, interact with the target app and apply again if needed."],
    wallpaperLoadFailed: ["壁纸加载失败，已保留旧画面；可选择其他壁纸或重新扫描。", "Could not load the wallpaper. The previous image is still displayed. Try another wallpaper or rescan."],
    embeddedVideoFallback: ["内嵌视频回退", "Embedded video fallback"],
    gpuPreviewFailed: ["GPU 预览失败", "GPU preview failed"],
    previewPaused: ["预览已暂停", "Preview paused"],
    webGpuLive: ["Web GPU 实时", "Live Web GPU preview"],
    sceneLive: ["Scene 实时 · {fps} FPS", "Live Scene · {fps} FPS"],
    gpuLoading: ["GPU 加载中", "Loading GPU preview"],
    engineFrameRate: ["实际画布 {width}×{height}；这里是引擎帧率，不是物理屏幕帧率。", "Canvas: {width}×{height}. FPS measures engine frames, independent of the display refresh rate."],
    previewIndependent: ["工作台预览与目标应用宿主验收相互独立。", "Workbench preview and target app validation run separately."],
    staticPreview: ["静态预览", "Static preview"],
    staticPreviewOnly: ["此项目仅支持静态预览", "This project supports still previews only"],
    playPreview: ["播放预览", "Play preview"],
    off: ["已关闭", "Off"],
    saving: ["正在保存…", "Saving…"],
    saveFailed: ["保存失败", "Save failed"],
    wallpaperSelectionSaveFailed: ["壁纸已预览，但无法保存选择：{error}", "Wallpaper preview started, but selection could not be saved: {error}"],
    scanningWallpapers: ["正在扫描本机壁纸…", "Scanning local wallpapers…"],
    bridgeOffline: ["桥接服务离线", "Bridge service offline"],
    weLibraryReadFailed: ["无法读取 Wallpaper Engine 库", "Could not read the Wallpaper Engine library"],
    libraryReadFailed: ["无法读取壁纸库", "Could not read the wallpaper library"],
    checkLocalService: ["请确认本地服务仍在运行。", "Check that the local service is running."],
    configReadFailed: ["设置读取失败，已使用默认值：{error}", "Could not load settings. Using defaults: {error}"],
    unknownError: ["未知错误", "Unknown error"],
    unknownVersion: ["未知", "Unknown"],
    appliedToTarget: ["已应用到目标", "Applied to target"],
    localServiceConnected: ["本地服务已连接", "Local service connected"],
    wallpaperSyncing: ["当前背景正在与目标应用同步", "Wallpaper is syncing with the target app"],
    availableWallpapers: ["{count} 张壁纸可用", "Wallpapers available: {count}"],
    queued: ["排队", "Queued"],
    probing: ["探测", "Checking"],
    processing: ["处理中", "Processing"],
    verifying: ["校验", "Verifying"],
    committing: ["提交", "Committing"],
    cancelling: ["等待取消并收尾", "Finishing cancellation"],
    stopping: ["等待子进程退出", "Waiting for child process to exit"],
    cancelled: ["已取消", "Cancelled"],
    completed: ["已完成", "Completed"],
    failed: ["失败", "Failed"],
    availableEncoders: ["可用编码器：{encoders}。列出硬件编码器不代表驱动可用，实际失败会尝试软件。", "Available encoders: {encoders}. Hardware encoders may fail with some drivers. Software encoding is used as a fallback."],
    videoToolsUnavailable: ["工具不可用：{error}；继续播放原片，不自动下载。", "Tools unavailable: {error}. Originals keep playing without an automatic tool download."],
    softwareFallback: [" · 已回退软件", " · Software fallback used"],
    cacheLocations: ["实际缓存：{actual}；配置路径：{configured}{override}。源目录始终保留。", "Cache: {actual} · Configured path: {configured}{override}. The source folder is preserved."],
    default: ["默认", "Default"],
    cacheOverride: ["；CWB_CACHE_ROOT 环境覆盖生效，不能迁移", " · CWB_CACHE_ROOT overrides the cache path and prevents migration"],
    videoJobsUnavailable: ["视频任务不可用：{error}", "Video jobs unavailable: {error}"],
    cacheStatusUnavailable: ["缓存状态不可用：{error}", "Cache status unavailable: {error}"],
    appSaveUnconfirmed: ["设置已落盘，应用未确认", "Settings saved. Target app confirmation pending"],
    settingsNotSaved: ["设置未保存", "Settings not saved"],
    saveUnconfirmed: ["保存状态未确认", "Save status unconfirmed"],
    videoSaveUnconfirmed: ["视频设置已保存，但宿主应用未确认；原播放不会因转码任务自动切换。", "Video settings were saved. The target app has yet to confirm them. Encoding jobs do not switch the playing copy."],
    libraryLocation: ["实际资源目录：{directory}", "Library folder: {directory}"],
    rotationRunning: ["轮播运行中", "Rotation running"],
    pausedByUser: ["用户已暂停", "Paused by user"],
    notEnoughCandidates: ["合法候选不足两张，保留当前画面", "Fewer than two eligible wallpapers. Keeping the current wallpaper"],
    rotationBusy: ["资源任务进行中，暂缓轮播", "Library task in progress. Rotation is paused"],
    rotationFailed: ["轮播未完成，请重试", "Rotation did not complete. Try again"],
    loading: ["正在读取", "Loading"],
    skippedPlaylistEntries: [" · 跳过 {count} 项", " · Skipped: {count}"],
    invalidProject: ["已失效项目", "Unavailable project"],
    projectExcluded: ["（规则排除）", " (excluded by rules)"],
    wePlaylistImported: ["WE 列表已导入，未匹配 {count} 项", "WE playlist imported. Unmatched entries: {count}"],
    lyricsSource: ["歌词：{source}", "Lyrics: {source}"],
    localLrc: ["本地 LRC", "Local LRC"],
    lyricsLoaded: ["已加载", "Loaded"],
    lyricsWaiting: ["歌词：等待当前歌曲", "Lyrics: waiting for the current track"],
    lyricsLoading: ["歌词：读取中", "Lyrics: loading"],
    lyricsOffline: ["歌词：在线查询未启用，可导入本地 LRC", "Lyrics: online lookup disabled. You can import a local LRC file."],
    lyricsNotFound: ["歌词：未找到同步歌词，可导入本地 LRC", "Lyrics: no synced lyrics found. You can import a local LRC file."],
    lyricsUnavailable: ["歌词：读取失败，可导入本地 LRC", "Lyrics: could not load. You can import a local LRC file."],
    wallpaperPlaying: ["壁纸播放中", "Wallpaper playing"],
    wallpaperPaused: ["壁纸暂停：{reasons}", "Wallpaper paused: {reasons}"],
    userPause: ["手动", "Manually paused"],
    hiddenWindow: ["窗口隐藏", "Window hidden"],
    coveredWindow: ["窗口被遮挡", "Window covered"],
    batteryPower: ["电池供电", "On battery power"],
    systemMediaSources: ["频谱：{audio}；媒体：{media}", "Spectrum: {audio} · Media: {media}"],
    mediaStarting: ["正在启动", "Starting"],
    mediaUnavailable: ["不可用", "Unavailable"],
    trackTiming: ["{title} — {artist} ({position}/{duration}秒)", "{title} — {artist} ({position}/{duration}s)"],
    libraryTaskRunning: ["资源任务进行中…", "Library task in progress…"],
    librarySaved: ["资源设置已保存", "Library settings saved"],
    libraryOperationFailed: ["资源操作未完成", "Library operation did not complete"],
    cleanupPending: ["已移除索引，磁盘清理未完成；保留文件待处理", "Removed from the library. File cleanup is pending."],
    importFailed: ["导入失败", "Import failed"],
    libraryError_library_reparse_dir: ["资源目录不能是链接或重解析目录", "The library folder cannot be a link or reparse point."],
    libraryError_invalid_png: ["PNG 文件签名、尺寸或结尾无效", "The PNG signature, dimensions, or file ending are invalid."],
    libraryError_invalid_jpg: ["JPG 文件签名或结尾无效", "The JPG signature or file ending is invalid."],
    libraryError_invalid_mp4: ["MP4 文件签名无效", "The MP4 signature is invalid."],
    libraryError_mp4_truncated: ["MP4 容器被截断", "The MP4 container is truncated."],
    libraryError_mp4_box_truncated: ["MP4 大文件块被截断", "An extended MP4 box is truncated."],
    libraryError_mp4_box_too_large: ["MP4 文件块过大", "An MP4 box exceeds the supported size."],
    libraryError_mp4_extended_box_invalid: ["MP4 大文件块无效", "An extended MP4 box is invalid."],
    libraryError_mp4_box_length_invalid: ["MP4 文件块长度无效", "An MP4 box has an invalid length."],
    libraryError_mp4_incomplete: ["MP4 缺少完整媒体或索引块", "The MP4 is missing complete media or index data."],
    libraryError_library_closing: ["资源库正在退出", "The library is shutting down."],
    libraryError_library_busy: ["资源任务正在进行，请等待或取消后重试", "A library task is running. Wait for it to finish or cancel it and retry."],
    libraryError_library_job_limit: ["待处理任务过多，请先取消旧任务", "Too many tasks are queued. Cancel an older task first."],
    libraryError_library_job_missing: ["资源任务不存在", "The library task could not be found."],
    libraryError_library_asset_missing: ["导入资源不存在", "The imported asset could not be found."],
    libraryError_library_flag_invalid: ["无效的壁纸标记", "Invalid wallpaper flag."],
    libraryError_library_flag_missing: ["找不到该壁纸", "The wallpaper could not be found."],
    libraryError_library_flag_limit: ["壁纸标记已达到上限", "The wallpaper flag limit has been reached."],
    libraryError_invalid_filename: ["文件名无效", "The file name is invalid."],
    libraryError_unsupported_type: ["只允许导入 JPG、PNG 或 MP4", "Only JPG, PNG, and MP4 files can be imported."],
    libraryError_file_too_large: ["文件为空或超过 20 GiB 上限", "The file is empty or exceeds the 20 GiB limit."],
    libraryError_invalid_rating: ["内容分级无效", "The content rating is invalid."],
    libraryError_library_marker_invalid: ["资源目录归属标记无效", "The library folder ownership marker is invalid."],
    libraryError_library_owner_mismatch: ["不能使用其他配置管理的资源目录", "The library folder belongs to another configuration."],
    libraryError_library_unmanaged_dir: ["目录不是本程序管理的空目录或资源库", "Choose an empty folder or a library managed by this app."],
    libraryError_library_file_changed: ["资源文件已变化或不是受管普通文件", "The library file has changed or is outside the managed file set."],
    libraryError_upload_too_long: ["实际文件长度超过声明大小", "The upload exceeded the declared file size."],
    libraryError_upload_incomplete: ["文件未完整传输", "The file upload was incomplete."],
    libraryError_library_job_inactive: ["任务已结束、过期或已经开始传输", "The task ended, expired, or has already started uploading."],
    libraryError_library_asset_changed: ["已存在的资源内容已变化", "The contents of the existing asset have changed."],
    libraryError_library_asset_limit: ["资源库已达到数量上限", "The library has reached its asset limit."],
    libraryError_library_remove_not_imported: ["只能移除本程序导入的资源", "Only assets imported by this app can be removed."],
    libraryError_library_remove_file_changed: ["资源内容已变化，未执行删除", "The asset contents have changed. Removal stopped."],
    libraryError_library_invalid_destination: ["请选择已存在的绝对目录", "Choose an existing folder with an absolute path."],
    libraryError_library_migration_conflict: ["目标目录存在同名不同内容的文件", "The destination contains a file with the same name and different contents."],
    libraryError_library_migration_source_changed: ["源资源内容已变化，迁移未提交", "The source asset changed. The migration stopped."],
    libraryError_library_write_failed: ["文件操作或配置保存失败，原配置已保留", "The file operation or settings save failed. The previous settings were kept."],
    importFileFailed: ["已完成 {completed} / {total} 个；{file} 未完成：{error}", "Imported {completed} of {total}. Could not import {file}: {error}"],
    importResult: ["{status}：{completed} / {total} 个", "{status}: {completed}/{total}"],
    importCancelled: ["已取消后续导入", "Remaining imports cancelled"],
    importComplete: ["导入完成", "Import complete"],
    confirmMoveLibrary: ["复制已导入资源并切换目录？旧目录保留用于回退，未知文件和 WE 源文件不动。", "Copy imported assets and switch folders? The old folder, unknown files, and WE source files are preserved."],
    libraryMigration: ["资源目录迁移", "Library folder migration"],
    libraryMigrationInterrupted: ["迁移已取消或超时，原目录仍有效", "Migration was cancelled or timed out. The original folder is still active"],
    libraryMigrationDone: ["目录已切换；旧文件保留供回退", "Folder switched. The old files are available for rollback"],
    scanComplete: ["扫描完成", "Scan complete"],
    wallpapersFound: ["已找到 {count} 张壁纸", "Wallpapers found: {count}"],
    scanFailed: ["扫描失败", "Scan failed"],
    cannotAccessWe: ["无法访问 Wallpaper Engine 本地库", "Unable to access the local Wallpaper Engine library"],
    rescanFailed: ["重新扫描失败", "Rescan failed"],
    chooseFirst: ["请先选择一张壁纸", "Choose a wallpaper first"],
    injecting: ["正在注入目标应用", "Applying to target app"],
    injectingDetail: ["连接桌面窗口并应用背景", "Connecting to the desktop app and applying the background"],
    injected: ["已注入目标应用", "Applied to target app"],
    liveSyncWallpaper: ["{title} · 效果实时同步", "{title} · Live effects syncing"],
    injectionSuccess: ["背景已成功注入目标应用", "Wallpaper applied to target app"],
    injectionDegraded: ["引擎失败，已应用降级背景。请手动重试场景。", "The engine failed and a fallback background was applied. Retry the scene manually."],
    injectionDeferred: ["将在 {count} 个隐藏页面重新显示时应用壁纸。", "Wallpaper will apply to {count} hidden pages when they become visible."],
    injectionFailed: ["注入失败", "Could not apply wallpaper"],
    targetDisconnected: ["目标应用窗口未连接", "Target app window is disconnected"],
    cannotInject: ["无法注入目标应用", "Unable to apply wallpaper to target app"],
    scenePreviewRetryFailed: ["工作台 Scene 预览重试未就绪，已保留原画面。", "The Scene preview did not restart. The previous image is still displayed."],
    sceneReloadedHostHealthy: ["工作台场景已重新加载；当前宿主场景未发生故障，无需重试", "Workbench Scene reloaded. The target app's Scene is healthy."],
    sceneReloaded: ["工作台场景已重新加载；目标宿主状态单独验收", "Workbench Scene reloaded. Target app status is checked separately."],
    sceneRetryIncomplete: ["场景重试未完成", "Scene retry did not complete"],
    restoring: ["正在恢复", "Restoring"],
    removingEffects: ["移除目标应用背景与视觉效果", "Removing the background and visual effects from the target app"],
    appearanceRestored: ["已恢复官方外观", "Official appearance restored"],
    keepsLocalPreview: ["本地预览仍会保留", "The local preview is kept"],
    restoreFailed: ["恢复失败", "Could not restore appearance"],
    effectsRemain: ["未能移除已注入效果", "Could not remove the applied effects"],
    cannotRestore: ["无法恢复官方外观", "Unable to restore official appearance"],
    confirmMoveCache: ["仅复制受管缓存并校验、切换目录，保留源缓存及未知文件。继续？", "Copy and verify the managed cache before switching folders? The source cache and unknown files are preserved."],
    newPlaylist: ["新列表", "New playlist"],
    confirmDeletePlaylist: ["仅删除播放列表，不删除任何壁纸文件。继续？", "Delete this playlist? All wallpaper files are kept."],
    playlistFileTooLarge: ["WE JSON 超过 512 KiB 上限", "WE JSON exceeds the 512 KiB limit"],
    mediaControlUnavailable: ["播放器控制不可用或当前播放器已切换", "Player controls are unavailable or the active player changed"],
    lyricFileTooLarge: ["歌词超过 128 KiB 上限", "Lyrics exceed the 128 KiB limit"],
    lyricsSaved: ["本地歌词已保存", "Local lyrics saved"],
    lyricsSaveFailed: ["歌词保存失败或歌曲已切换", "Could not save lyrics or the track changed"],
    displayReset: ["显示设置已重置", "Display settings reset"],
    staticFallbackSaved: ["静态回退已保存", "Static fallback saved"],
    injectedInto: ["已注入 {host}", "Applied to {host}"],
    updateAvailable: ["发现新版 v{version}", "Update v{version}"],
    saveBeforeApply: ["壁纸设置保存失败，请重试后再应用", "Wallpaper settings could not be saved. Save again before applying"],
    selectionBeforeApply: ["所选壁纸预览未能加载，请重新选择后再应用", "The selected wallpaper preview could not load. Select a wallpaper again before applying"],
    applySaveTimeout: ["壁纸设置保存超时，请确认控制页没有显示“保存失败”", "Timed out saving wallpaper settings. Check the save indicator"],
    desktopRequestTimeout: ["桌面操作等待超时，详情请查看本地日志", "Desktop operation timed out. See the local logs for details"],
    applyToHost: ["应用到 {host}", "Apply to {host}"],
    applyShort: ["应用", "Apply"],
    desktopProcessing: ["正在处理", "Working…"],
    runningTargetSuffix: [" · 正在运行", " · Running"],
    noTargetExe: ["未检测到 Codex / Antigravity，请选择本地 EXE", "Codex / Antigravity was not detected. Choose a local EXE"],
    applyTip: ["选择壁纸后应用到目标应用", "Choose a wallpaper, then apply it to the target app"],
    portOccupied: ["CDP 端口 {port} 已被 {host} 占用，请为当前安装选择不同的端口", "CDP port {port} is in use by {host}. Choose a different port for this installation"],
    operationFailed: ["操作失败", "Operation failed"],
    authorReset: ["恢复作者默认值", "Restore author defaults"],
    authorRefresh: ["重新读取", "Reload properties"],
    cancelFolderImport: ["取消目录导入", "Cancel folder import"],
    authorProperties: ["WE 作者属性", "WE author properties"],
    authorLiveFailed: ["设置已保存，但实时引擎应用失败；尚未取得实际读回。", "Settings saved. The live engine failed to apply them and returned no readback."],
    authorLiveUnsupported: ["该作者未实现属性回调；保存值不代表实际效果支持。", "The author did not implement property callbacks. Live effects for these values are unverified."],
    authorReadbackPending: ["每张壁纸独立保存；当前未取得有效引擎读回，不将保存值视为实际读回。", "Settings are saved per wallpaper. Live engine readback is pending."],
    authorWorkbenchReadback: ["已取得工作台 Scene 引擎实际属性读回；不代表 Codex 宿主验收。", "The workbench Scene engine returned actual values. Target app verification runs separately."],
    authorSceneReadback: ["已取得场景引擎实际属性读回。", "The Scene engine returned actual values."],
    authorCallbackDone: ["已交付作者回调；不等同于实际效果读回。", "Values were delivered to the author's callback. Live effect readback is pending."],
    savingAuthor: ["正在保存作者属性…", "Saving author properties…"],
    folderImportProgress: ["目录导入 {completed}/{total}；原设置尚未替换。", "Importing folder {completed}/{total}. The original settings are still active."],
    folderImportCommit: ["正在提交目录选择…", "Saving folder selection…"],
    folderImportCancelled: ["目录导入已取消，原设置已保留。", "Folder import cancelled. Original settings preserved."],
    authorSaveFailed: ["保存失败，已恢复上次确认值。", "Save failed. Last confirmed values restored."],
    authorChooseFile: ["请选择受支持且不超过 64 MiB 的文件", "Choose a supported file up to 64 MiB"],
    authorChooseFolder: ["请选择包含受支持媒体的有界目录", "Choose a folder with supported media within the size limits"],
    authorFolderLimit: ["目录最多128个媒体文件、合计256 MiB，单文件不超过64 MiB", "Up to 128 media files, 256 MiB total, and 64 MiB per file"],
    authorSchemaChanged: [" 作者定义已变化，失效旧值已忽略。", " The author changed the property definitions. Invalid saved values were ignored."],
    authorSchemaEmpty: ["此壁纸没有受支持的作者属性。", "This wallpaper has no supported author properties."],
    actualValue: ["实际：{value}", "Actual: {value}"],
    readbackUnavailable: ["实际读回：未取得", "Actual value unavailable"],
    clear: ["清空", "Clear"],
    selectedManaged: ["已选受管{kind}：…", "Selected managed {kind}: …"],
    folder: ["目录", "folder"],
    file: ["文件", "file"],
    authorDefaultFile: ["作者默认{kind}：", "Author's default {kind}: "],
    noAuthorFile: ["未选择{kind}", "No {kind} selected"],
    loadingAuthor: ["正在读取作者属性…", "Reading author properties…"],
    authorLoadFailed: ["作者属性读取失败。", "Could not read author properties."],
    switchLanguage: ["切换工作台语言", "Switch workbench language"],
    restoreSelected: ["恢复所选", "Restore selected"],
    appType: ["应用", "App"],
    otherType: ["其他", "Other"],
    listSeparator: ["、", ", "],
    localeSaveFailed: ["无法保存语言设置", "Could not save language preference"],
    play: ["播放", "Play"],
    sourceActive: ["已启用", "Active"],
    glassStatus: ["{tint} · {blur}px", "{tint} · {blur}px"],
  };

  const dictionaries = Object.freeze({
    "zh-CN": Object.freeze(Object.fromEntries(Object.entries(messages).map(([key, [zh]]) => [key, zh]))),
    "en-US": Object.freeze(Object.fromEntries(Object.entries(messages).map(([key, [, en]]) => [key, en]))),
  });
  const storageKey = "lumina.workbench.locale";
  const changeEvent = "cwb-workbench-locale-change";
  const isLocale = value => value === "zh-CN" || value === "en-US";

  function normalizeLocale(value, fallback = "zh-CN") {
    const language = typeof value === "string" ? value.trim() : "";
    if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{1,8})*$/i.test(language)) return fallback;
    return /^zh(?:[-_]|$)/i.test(language) ? "zh-CN" : "en-US";
  }

  const host = typeof window === "undefined" ? null : window;
  const doc = host?.document;
  const query = new URLSearchParams(host?.location?.search);
  // Embedded workbenches are served from changing loopback ports. The desktop owns their preference.
  const desktopLocale = query.get("workbenchLocale");
  const embedded = host && host.parent !== host && isLocale(desktopLocale);
  let preference = null;
  try {
    const saved = host?.localStorage.getItem(storageKey);
    if (isLocale(saved)) preference = saved;
  } catch { /* Storage may be unavailable. */ }
  let locale = embedded ? desktopLocale : preference ?? normalizeLocale(host?.navigator?.language);
  const bindings = new WeakMap();
  const attrs = ["aria-label", "title", "placeholder", "alt", "data-compact-label"];
  const selector = ["[data-i18n]", ...attrs.map(attr => `[data-i18n-${attr}]`)].join(",");

  function t(key, params = {}) {
    if (typeof key !== "string") return "";
    const message = Object.hasOwn(dictionaries[locale], key) ? dictionaries[locale][key] : key;
    return message.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(params, name) ? String(params[name]) : token);
  }

  function libraryError(errorCode, fallback) {
    const key = `libraryError_${errorCode}`;
    return Object.hasOwn(dictionaries[locale], key) ? t(key) : fallback;
  }

  function bind(node, key, update) {
    if (!node) return;
    let updates = bindings.get(node);
    if (!updates) bindings.set(node, updates = new Map());
    updates.set(key, update);
    update();
  }

  function paint(node, property, render) {
    bind(node, property, () => {
      const value = typeof render === "function" ? render() : render;
      if (node[property] !== value) node[property] = value;
    });
  }

  function unbind(node, key) {
    bindings.get(node)?.delete(key);
  }

  function paintAttribute(node, name, render) {
    bind(node, "@" + name, () => {
      const value = render();
      if (node.getAttribute?.(name) !== value) node.setAttribute(name, value);
    });
  }

  function localize(root) {
    for (const element of root.querySelectorAll(selector)) {
      const keys = element.dataset.i18n?.split(" ") ?? [];
      const nodes = [...element.childNodes].filter(node => node.nodeType === 3 && node.data.trim());
      keys.forEach((key, index) => {
        const node = nodes[index];
        if (!node || key === "-") return;
        const leading = node.data.match(/^\s*/)[0];
        const trailing = node.data.match(/\s*$/)[0];
        paint(node, "textContent", () => leading + t(key) + trailing);
      });
      for (const attr of attrs) {
        const key = element.getAttribute("data-i18n-" + attr);
        if (key) paintAttribute(element, attr, () => t(key));
      }
    }
  }

  function apply(next) {
    if (!isLocale(next) || next === locale) return;
    locale = next;
    if (doc) {
      doc.documentElement.lang = locale;
      const walker = doc.createTreeWalker(doc.documentElement);
      for (let node = walker.currentNode; node; node = walker.nextNode()) {
        for (const update of bindings.get(node)?.values() ?? []) {
          try {
            update();
          } catch (error) {
            console.error("Failed to refresh workbench translation", error);
          }
        }
      }
    }
  }

  function remember(next) {
    try { host?.localStorage.setItem(storageKey, next); } catch { /* The current session still switches. */ }
  }

  function choose(next) {
    if (!isLocale(next) || next === locale) return;
    remember(next);
    apply(next);
    host?.dispatchEvent(new CustomEvent(changeEvent, { detail: { locale } }));
  }

  function restore(next, preference) {
    if (!isLocale(next)) return;
    if (isLocale(preference)) remember(preference);
    else {
      try { host?.localStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ }
    }
    apply(next);
  }

  globalThis.cwbWorkbenchI18n = Object.freeze({
    dictionaries, normalizeLocale, t, libraryError, paint, paintAttribute, unbind, localize, choose, restore, current: () => locale,
  });
  if (!doc) return;

  doc.documentElement.lang = locale;
  localize(doc);
  const toggle = doc.getElementById("workbenchLocaleToggle");
  paintAttribute(toggle, "aria-pressed", () => String(locale === "en-US"));
  toggle?.addEventListener("click", () => choose(locale === "en-US" ? "zh-CN" : "en-US"));
  host.addEventListener("storage", event => {
    if (embedded || event.key !== storageKey) return;
    if (event.newValue === null) apply(normalizeLocale(host.navigator.language));
    else if (isLocale(event.newValue)) apply(event.newValue);
  });
})();

