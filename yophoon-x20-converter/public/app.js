const { t, setLanguage, applyDomTranslations } = window.i18n;

const state = {
  deviceId: 'x20',
  pendingOperations: 0,
  healthData: null,
  lastJob: null,
  lastPdfJob: null,
  lastComicJob: null,
  lastSocialJob: null,
  lastPrinterJob: null,
  activeAppTab: 'video',
  scanResult: null,
  activeFilter: 'all',
  selectedPaths: new Set(),
  currentBrowsePath: '',
  parentBrowsePath: null,
  browseTargetInput: null,
  browseOptions: null,
  activeJobId: null,
  activeJobOutputFolder: null,
  eventSource: null,
  pollTimer: null,

  mangaScanResult: null,
  mangaFilter: 'all',
  selectedMangaFolders: new Set(),
  selectedMangaSubfolders: new Set(),
  expandedMangaFolders: new Set(),

  pdfScanResult: null,
  selectedPdfPaths: new Set(),
  activePdfJobId: null,
  activePdfOutputFolder: null,
  pdfEventSource: null,
  pdfPollTimer: null,

  comicScanResult: null,
  selectedComicPaths: new Set(),
  activeComicJobId: null,
  activeComicOutputFolder: null,
  comicEventSource: null,
  comicPollTimer: null,

  activeSocialJobId: null,
  activeSocialOutputFolder: null,

  printerScanResult: null,
  selectedPrinterPaths: new Set(),
  activePrinterJobId: null,
  activePrinterOutputFolder: null,
  printerEventSource: null,
  printerPollTimer: null,
  socialEventSource: null,
  socialPollTimer: null,

  dupScanResult: null,
  selectedDupPaths: new Set(),

  vaultUnlocked: false,
  lastVaultJob: null,
  activeVaultJobId: null,
  activeVaultOutputFolder: null,
  vaultEventSource: null,
  vaultPollTimer: null,

  lastGdriveJob: null,
  activeGdriveJobId: null,
  gdriveSyncType: 'local_to_drive',
  gdriveEventSource: null,
  gdrivePollTimer: null
};

const els = {
  appTabBtns: document.querySelectorAll('.app-tab-btn'),
  videoTabPanel: document.getElementById('videoTabPanel'),
  mangaTabPanel: document.getElementById('mangaTabPanel'),
  pdfTabPanel: document.getElementById('pdfTabPanel'),

  toolingBadge: document.getElementById('toolingBadge'),
  scanForm: document.getElementById('scanForm'),
  folderInput: document.getElementById('folderInput'),
  browseBtn: document.getElementById('browseBtn'),
  scanBtn: document.getElementById('scanBtn'),
  profileSelect: document.getElementById('profileSelect'),
  k8FormatOptions: document.getElementById('k8FormatOptions'),
  k8FormatSelect: document.getElementById('k8FormatSelect'),
  k8SplitOptions: document.getElementById('k8SplitOptions'),
  k8SplitEnabled: document.getElementById('k8SplitEnabled'),
  k8SplitCount: document.getElementById('k8SplitCount'),
  k8SplitCountWrap: document.getElementById('k8SplitCountWrap'),
  outputModeSelect: document.getElementById('outputModeSelect'),
  includeSubfolders: document.getElementById('includeSubfolders'),
  normalizeNames: document.getElementById('normalizeNames'),
  strictAsciiNames: document.getElementById('strictAsciiNames'),
  alertBanner: document.getElementById('alertBanner'),

  progressCard: document.getElementById('progressCard'),
  jobSummaryText: document.getElementById('jobSummaryText'),
  openOutputFolderBtn: document.getElementById('openOutputFolderBtn'),
  rescanAfterJobBtn: document.getElementById('rescanAfterJobBtn'),
  cancelJobBtn: document.getElementById('cancelJobBtn'),
  overallProgressBar: document.getElementById('overallProgressBar'),
  overallProgressLabel: document.getElementById('overallProgressLabel'),
  jobItemsList: document.getElementById('jobItemsList'),

  resultsSection: document.getElementById('resultsSection'),
  kpiTotal: document.getElementById('kpiTotal'),
  kpiCompatible: document.getElementById('kpiCompatible'),
  kpiIncompatible: document.getElementById('kpiIncompatible'),
  kpiErrors: document.getElementById('kpiErrors'),
  filesTableBody: document.getElementById('filesTableBody'),
  reopenConfirmBtn: document.getElementById('reopenConfirmBtn'),
  reopenCount: document.getElementById('reopenCount'),
  filterTabs: document.querySelectorAll('.tab-btn:not(.manga-tab-btn)'),

  confirmModal: document.getElementById('confirmModal'),
  confirmModalTitle: document.getElementById('confirmModalTitle'),
  confirmModalSubtitle: document.getElementById('confirmModalSubtitle'),
  closeConfirmModalX: document.getElementById('closeConfirmModalX'),
  cancelConfirmModalBtn: document.getElementById('cancelConfirmModalBtn'),
  confirmConvertBtn: document.getElementById('confirmConvertBtn'),
  replaceWarningBox: document.getElementById('replaceWarningBox'),
  selectAllIncompatible: document.getElementById('selectAllIncompatible'),
  selectedCountLabel: document.getElementById('selectedCountLabel'),
  totalIncompatibleLabel: document.getElementById('totalIncompatibleLabel'),
  targetSpecSummary: document.getElementById('targetSpecSummary'),
  incompatibleList: document.getElementById('incompatibleList'),

  mangaScanForm: document.getElementById('mangaScanForm'),
  mangaFolderInput: document.getElementById('mangaFolderInput'),
  mangaBrowseBtn: document.getElementById('mangaBrowseBtn'),
  mangaScanBtn: document.getElementById('mangaScanBtn'),
  mangaPadMode: document.getElementById('mangaPadMode'),
  mangaIncludeSubfolders: document.getElementById('mangaIncludeSubfolders'),
  mangaRenameFolders: document.getElementById('mangaRenameFolders'),
  mangaNormalizeNames: document.getElementById('mangaNormalizeNames'),
  mangaAlertBanner: document.getElementById('mangaAlertBanner'),
  mangaResultsSection: document.getElementById('mangaResultsSection'),
  mangaKpiFolders: document.getElementById('mangaKpiFolders'),
  mangaKpiImages: document.getElementById('mangaKpiImages'),
  mangaKpiRenameFiles: document.getElementById('mangaKpiRenameFiles'),
  mangaKpiRenameSubfolders: document.getElementById('mangaKpiRenameSubfolders'),
  mangaKpiConflicts: document.getElementById('mangaKpiConflicts'),
  mangaFilterTabs: document.querySelectorAll('.manga-tab-btn'),
  mangaOpenFolderBtn: document.getElementById('mangaOpenFolderBtn'),
  reopenMangaModalBtn: document.getElementById('reopenMangaModalBtn'),
  reopenMangaCount: document.getElementById('reopenMangaCount'),
  mangaSubfoldersCard: document.getElementById('mangaSubfoldersCard'),
  mangaSubfoldersList: document.getElementById('mangaSubfoldersList'),
  mangaGroupsList: document.getElementById('mangaGroupsList'),

  mangaConfirmModal: document.getElementById('mangaConfirmModal'),
  mangaConfirmModalTitle: document.getElementById('mangaConfirmModalTitle'),
  mangaConfirmModalSubtitle: document.getElementById('mangaConfirmModalSubtitle'),
  closeMangaModalX: document.getElementById('closeMangaModalX'),
  cancelMangaModalBtn: document.getElementById('cancelMangaModalBtn'),
  confirmMangaRenameBtn: document.getElementById('confirmMangaRenameBtn'),
  selectAllMangaTargets: document.getElementById('selectAllMangaTargets'),
  mangaSelectedCountLabel: document.getElementById('mangaSelectedCountLabel'),
  mangaTotalTargetLabel: document.getElementById('mangaTotalTargetLabel'),
  mangaModalSummaryPill: document.getElementById('mangaModalSummaryPill'),
  mangaConfirmList: document.getElementById('mangaConfirmList'),

  pdfScanForm: document.getElementById('pdfScanForm'),
  pdfPathInput: document.getElementById('pdfPathInput'),
  pdfBrowseBtn: document.getElementById('pdfBrowseBtn'),
  pdfScanBtn: document.getElementById('pdfScanBtn'),
  pdfPadMode: document.getElementById('pdfPadMode'),
  pdfImageFormat: document.getElementById('pdfImageFormat'),
  pdfDpi: document.getElementById('pdfDpi'),
  pdfOutputMode: document.getElementById('pdfOutputMode'),
  pdfCustomOutputWrap: document.getElementById('pdfCustomOutputWrap'),
  pdfCustomOutputInput: document.getElementById('pdfCustomOutputInput'),
  pdfCustomBrowseBtn: document.getElementById('pdfCustomBrowseBtn'),
  pdfIncludeSubfolders: document.getElementById('pdfIncludeSubfolders'),
  pdfNormalizeNames: document.getElementById('pdfNormalizeNames'),
  pdfAlertBanner: document.getElementById('pdfAlertBanner'),
  pdfProgressCard: document.getElementById('pdfProgressCard'),
  pdfJobSummaryText: document.getElementById('pdfJobSummaryText'),
  pdfOpenOutputFolderBtn: document.getElementById('pdfOpenOutputFolderBtn'),
  pdfCancelJobBtn: document.getElementById('pdfCancelJobBtn'),
  pdfOverallProgressBar: document.getElementById('pdfOverallProgressBar'),
  pdfOverallProgressLabel: document.getElementById('pdfOverallProgressLabel'),
  pdfJobItemsList: document.getElementById('pdfJobItemsList'),
  pdfResultsSection: document.getElementById('pdfResultsSection'),
  pdfKpiTotal: document.getElementById('pdfKpiTotal'),
  pdfKpiReady: document.getElementById('pdfKpiReady'),
  pdfKpiPages: document.getElementById('pdfKpiPages'),
  pdfKpiErrors: document.getElementById('pdfKpiErrors'),
  pdfTableBody: document.getElementById('pdfTableBody'),
  reopenPdfModalBtn: document.getElementById('reopenPdfModalBtn'),
  reopenPdfCount: document.getElementById('reopenPdfCount'),
  pdfConfirmModal: document.getElementById('pdfConfirmModal'),
  pdfConfirmModalTitle: document.getElementById('pdfConfirmModalTitle'),
  pdfConfirmModalSubtitle: document.getElementById('pdfConfirmModalSubtitle'),
  closePdfModalX: document.getElementById('closePdfModalX'),
  cancelPdfModalBtn: document.getElementById('cancelPdfModalBtn'),
  confirmPdfConvertBtn: document.getElementById('confirmPdfConvertBtn'),
  selectAllPdfTargets: document.getElementById('selectAllPdfTargets'),
  pdfSelectedCountLabel: document.getElementById('pdfSelectedCountLabel'),
  pdfTotalTargetLabel: document.getElementById('pdfTotalTargetLabel'),
  pdfModalSummaryPill: document.getElementById('pdfModalSummaryPill'),
  pdfConfirmList: document.getElementById('pdfConfirmList'),

  comicTabPanel: document.getElementById('comicTabPanel'),
  comicScanForm: document.getElementById('comicScanForm'),
  comicPathInput: document.getElementById('comicPathInput'),
  comicBrowseBtn: document.getElementById('comicBrowseBtn'),
  comicScanBtn: document.getElementById('comicScanBtn'),
  comicOptimizeMode: document.getElementById('comicOptimizeMode'),
  comicImageFormat: document.getElementById('comicImageFormat'),
  comicPadMode: document.getElementById('comicPadMode'),
  comicOutputMode: document.getElementById('comicOutputMode'),
  comicSplitDirectionWrap: document.getElementById('comicSplitDirectionWrap'),
  comicSplitDirection: document.getElementById('comicSplitDirection'),
  comicCustomOutputWrap: document.getElementById('comicCustomOutputWrap'),
  comicCustomOutputInput: document.getElementById('comicCustomOutputInput'),
  comicCustomBrowseBtn: document.getElementById('comicCustomBrowseBtn'),
  comicSplitDoublePages: document.getElementById('comicSplitDoublePages'),
  comicIncludeSubfolders: document.getElementById('comicIncludeSubfolders'),
  comicNormalizeNames: document.getElementById('comicNormalizeNames'),
  comicAlertBanner: document.getElementById('comicAlertBanner'),
  comicProgressCard: document.getElementById('comicProgressCard'),
  comicJobSummaryText: document.getElementById('comicJobSummaryText'),
  comicOpenOutputFolderBtn: document.getElementById('comicOpenOutputFolderBtn'),
  comicCancelJobBtn: document.getElementById('comicCancelJobBtn'),
  comicOverallProgressBar: document.getElementById('comicOverallProgressBar'),
  comicOverallProgressLabel: document.getElementById('comicOverallProgressLabel'),
  comicJobItemsList: document.getElementById('comicJobItemsList'),
  comicResultsSection: document.getElementById('comicResultsSection'),
  comicKpiTotal: document.getElementById('comicKpiTotal'),
  comicKpiReady: document.getElementById('comicKpiReady'),
  comicKpiImages: document.getElementById('comicKpiImages'),
  comicKpiErrors: document.getElementById('comicKpiErrors'),
  comicTableBody: document.getElementById('comicTableBody'),
  reopenComicModalBtn: document.getElementById('reopenComicModalBtn'),
  reopenComicCount: document.getElementById('reopenComicCount'),
  comicConfirmModal: document.getElementById('comicConfirmModal'),
  comicConfirmModalTitle: document.getElementById('comicConfirmModalTitle'),
  comicConfirmModalSubtitle: document.getElementById('comicConfirmModalSubtitle'),
  closeComicModalX: document.getElementById('closeComicModalX'),
  cancelComicModalBtn: document.getElementById('cancelComicModalBtn'),
  confirmComicConvertBtn: document.getElementById('confirmComicConvertBtn'),
  selectAllComicTargets: document.getElementById('selectAllComicTargets'),
  comicSelectedCountLabel: document.getElementById('comicSelectedCountLabel'),
  comicTotalTargetLabel: document.getElementById('comicTotalTargetLabel'),
  comicModalSummaryPill: document.getElementById('comicModalSummaryPill'),
  comicConfirmList: document.getElementById('comicConfirmList'),

  socialTabPanel: document.getElementById('socialTabPanel'),
  socialToolingBadge: document.getElementById('socialToolingBadge'),
  socialDownloadForm: document.getElementById('socialDownloadForm'),
  socialUrlsInput: document.getElementById('socialUrlsInput'),
  socialOutputInput: document.getElementById('socialOutputInput'),
  socialBrowseBtn: document.getElementById('socialBrowseBtn'),
  socialDownloadBtn: document.getElementById('socialDownloadBtn'),
  socialConvertForX20: document.getElementById('socialConvertForX20'),
  socialMediaType: document.getElementById('socialMediaType'),
  socialAudioFormatWrap: document.getElementById('socialAudioFormatWrap'),
  socialAudioFormat: document.getElementById('socialAudioFormat'),
  socialMaxItems: document.getElementById('socialMaxItems'),
  socialConcurrency: document.getElementById('socialConcurrency'),
  socialCookieMode: document.getElementById('socialCookieMode'),
  socialCookieBrowserWrap: document.getElementById('socialCookieBrowserWrap'),
  socialCookieBrowser: document.getElementById('socialCookieBrowser'),
  socialCookieFileWrap: document.getElementById('socialCookieFileWrap'),
  socialCookieFileInput: document.getElementById('socialCookieFileInput'),
  socialCookieBrowseBtn: document.getElementById('socialCookieBrowseBtn'),
  socialCookiePasteWrap: document.getElementById('socialCookiePasteWrap'),
  socialCookiePasteInput: document.getElementById('socialCookiePasteInput'),
  socialAlertBanner: document.getElementById('socialAlertBanner'),
  socialProgressCard: document.getElementById('socialProgressCard'),
  socialJobSummaryText: document.getElementById('socialJobSummaryText'),
  socialOpenOutputFolderBtn: document.getElementById('socialOpenOutputFolderBtn'),
  socialCancelJobBtn: document.getElementById('socialCancelJobBtn'),
  socialOverallProgressBar: document.getElementById('socialOverallProgressBar'),
  socialOverallProgressLabel: document.getElementById('socialOverallProgressLabel'),
  socialJobItemsList: document.getElementById('socialJobItemsList'),

  duplicatesTabPanel: document.getElementById('duplicatesTabPanel'),
  dupScanForm: document.getElementById('dupScanForm'),
  dupFolderInput: document.getElementById('dupFolderInput'),
  dupBrowseBtn: document.getElementById('dupBrowseBtn'),
  dupScanBtn: document.getElementById('dupScanBtn'),
  dupMediaFilter: document.getElementById('dupMediaFilter'),
  dupIncludeSubfolders: document.getElementById('dupIncludeSubfolders'),
  dupAlertBanner: document.getElementById('dupAlertBanner'),
  dupResultsSection: document.getElementById('dupResultsSection'),
  dupKpiScanned: document.getElementById('dupKpiScanned'),
  dupKpiGroups: document.getElementById('dupKpiGroups'),
  dupKpiExtra: document.getElementById('dupKpiExtra'),
  dupKpiReclaimable: document.getElementById('dupKpiReclaimable'),
  dupSelectExtrasBtn: document.getElementById('dupSelectExtrasBtn'),
  dupClearSelectionBtn: document.getElementById('dupClearSelectionBtn'),
  dupDeleteSelectedBtn: document.getElementById('dupDeleteSelectedBtn'),
  dupGroupsList: document.getElementById('dupGroupsList'),

  brandIcon: document.querySelector('.brand-icon'),
  failedTabBtn: document.getElementById('failedTabBtn'),
  failedTabPanel: document.getElementById('failedTabPanel'),
  failedRefreshBtn: document.getElementById('failedRefreshBtn'),
  failedClearBtn: document.getElementById('failedClearBtn'),
  failedHistoryPathHint: document.getElementById('failedHistoryPathHint'),
  failedSearchInput: document.getElementById('failedSearchInput'),
  failedPlatformFilter: document.getElementById('failedPlatformFilter'),
  failedSourceFilter: document.getElementById('failedSourceFilter'),
  failedResetFiltersBtn: document.getElementById('failedResetFiltersBtn'),
  failedFilterStatus: document.getElementById('failedFilterStatus'),
  failedAlertBanner: document.getElementById('failedAlertBanner'),
  failedListWrap: document.getElementById('failedListWrap'),
  videoToolsTabPanel: document.getElementById('videoToolsTabPanel'),
  compressTabPanel: document.getElementById('compressTabPanel'),
  compressScanForm: document.getElementById('compressScanForm'),
  compressTargetInput: document.getElementById('compressTargetInput'),
  compressBrowseBtn: document.getElementById('compressBrowseBtn'),
  compressScanBtn: document.getElementById('compressScanBtn'),
  compressMediaFilter: document.getElementById('compressMediaFilter'),
  compressVideoMode: document.getElementById('compressVideoMode'),
  compressTargetMbWrap: document.getElementById('compressTargetMbWrap'),
  compressTargetMb: document.getElementById('compressTargetMb'),
  compressVideoMaxHeight: document.getElementById('compressVideoMaxHeight'),
  compressImageQuality: document.getElementById('compressImageQuality'),
  compressImageFormat: document.getElementById('compressImageFormat'),
  compressImageMaxSide: document.getElementById('compressImageMaxSide'),
  compressOutputMode: document.getElementById('compressOutputMode'),
  compressCustomOutputWrap: document.getElementById('compressCustomOutputWrap'),
  compressCustomOutputDir: document.getElementById('compressCustomOutputDir'),
  compressCustomOutputBrowseBtn: document.getElementById('compressCustomOutputBrowseBtn'),
  compressIncludeSubfolders: document.getElementById('compressIncludeSubfolders'),
  compressNormalizeNames: document.getElementById('compressNormalizeNames'),
  compressAlertBanner: document.getElementById('compressAlertBanner'),
  compressResultsSection: document.getElementById('compressResultsSection'),
  compressSummaryStats: document.getElementById('compressSummaryStats'),
  compressSelectAllBtn: document.getElementById('compressSelectAllBtn'),
  compressClearSelBtn: document.getElementById('compressClearSelBtn'),
  compressStartBtn: document.getElementById('compressStartBtn'),
  compressMasterCheckbox: document.getElementById('compressMasterCheckbox'),
  compressTableBody: document.getElementById('compressTableBody'),
  compressProgressCard: document.getElementById('compressProgressCard'),
  compressOpenFolderBtn: document.getElementById('compressOpenFolderBtn'),
  compressCancelBtn: document.getElementById('compressCancelBtn'),
  compressOverallBar: document.getElementById('compressOverallBar'),
  compressOverallLabel: document.getElementById('compressOverallLabel'),
  compressJobItemsList: document.getElementById('compressJobItemsList'),
  vtoolsModeSplitBtn: document.getElementById('vtoolsModeSplitBtn'),
  vtoolsModeMergeBtn: document.getElementById('vtoolsModeMergeBtn'),
  vtoolsModeAudioSplitBtn: document.getElementById('vtoolsModeAudioSplitBtn'),
  vtoolsModeAudioMergeBtn: document.getElementById('vtoolsModeAudioMergeBtn'),
  vtoolsModeSlideshowBtn: document.getElementById('vtoolsModeSlideshowBtn'),
  vtoolsModeSpeedBtn: document.getElementById('vtoolsModeSpeedBtn'),
  vtoolsSplitForm: document.getElementById('vtoolsSplitForm'),
  vtoolsSplitFileInput: document.getElementById('vtoolsSplitFileInput'),
  vtoolsSplitBrowseBtn: document.getElementById('vtoolsSplitBrowseBtn'),
  vtoolsSplitLoadPreviewBtn: document.getElementById('vtoolsSplitLoadPreviewBtn'),
  vtoolsSplitStartBtn: document.getElementById('vtoolsSplitStartBtn'),
  vtoolsEditorCard: document.getElementById('vtoolsEditorCard'),
  vtoolsPreviewVideo: document.getElementById('vtoolsPreviewVideo'),
  vtoolsPreviewAudio: document.getElementById('vtoolsPreviewAudio'),
  vtoolsPlayheadLabel: document.getElementById('vtoolsPlayheadLabel'),
  vtoolsAddCutHereBtn: document.getElementById('vtoolsAddCutHereBtn'),
  vtoolsSetInBtn: document.getElementById('vtoolsSetInBtn'),
  vtoolsSetOutBtn: document.getElementById('vtoolsSetOutBtn'),
  vtoolsClearCutsBtn: document.getElementById('vtoolsClearCutsBtn'),
  vtoolsTimelineTrack: document.getElementById('vtoolsTimelineTrack'),
  vtoolsTimelineSegments: document.getElementById('vtoolsTimelineSegments'),
  vtoolsTimelineMarkers: document.getElementById('vtoolsTimelineMarkers'),
  vtoolsTimelinePlayhead: document.getElementById('vtoolsTimelinePlayhead'),
  vtoolsManualCutInput: document.getElementById('vtoolsManualCutInput'),
  vtoolsAddManualCutBtn: document.getElementById('vtoolsAddManualCutBtn'),
  vtoolsSplitMethodWrap: document.getElementById('vtoolsSplitMethodWrap'),
  vtoolsSplitMethod: document.getElementById('vtoolsSplitMethod'),
  vtoolsSplitCountWrap: document.getElementById('vtoolsSplitCountWrap'),
  vtoolsSplitCount: document.getElementById('vtoolsSplitCount'),
  vtoolsSpeedPreset: document.getElementById('vtoolsSpeedPreset'),
  vtoolsSpeedCustom: document.getElementById('vtoolsSpeedCustom'),
  vtoolsSegmentsList: document.getElementById('vtoolsSegmentsList'),
  vtoolsSplitAudioFormatWrap: document.getElementById('vtoolsSplitAudioFormatWrap'),
  vtoolsSplitAudioFormat: document.getElementById('vtoolsSplitAudioFormat'),
  vtoolsSplitOutputDir: document.getElementById('vtoolsSplitOutputDir'),
  vtoolsSplitOutBrowseBtn: document.getElementById('vtoolsSplitOutBrowseBtn'),
  vtoolsSplitFastCopy: document.getElementById('vtoolsSplitFastCopy'),
  vtoolsSplitPreviewHint: document.getElementById('vtoolsSplitPreviewHint'),
  vtoolsMergePane: document.getElementById('vtoolsMergePane'),
  vtoolsMergeFolderInput: document.getElementById('vtoolsMergeFolderInput'),
  vtoolsMergeBrowseBtn: document.getElementById('vtoolsMergeBrowseBtn'),
  vtoolsMergeScanBtn: document.getElementById('vtoolsMergeScanBtn'),
  vtoolsMergeAddFileBtn: document.getElementById('vtoolsMergeAddFileBtn'),
  vtoolsMergeOutName: document.getElementById('vtoolsMergeOutName'),
  vtoolsMergeAudioFormatWrap: document.getElementById('vtoolsMergeAudioFormatWrap'),
  vtoolsMergeAudioFormat: document.getElementById('vtoolsMergeAudioFormat'),
  vtoolsMergeOutDir: document.getElementById('vtoolsMergeOutDir'),
  vtoolsMergeOutBrowseBtn: document.getElementById('vtoolsMergeOutBrowseBtn'),
  vtoolsMergeSummary: document.getElementById('vtoolsMergeSummary'),
  vtoolsMergeClearBtn: document.getElementById('vtoolsMergeClearBtn'),
  vtoolsMergeStartBtn: document.getElementById('vtoolsMergeStartBtn'),
  vtoolsMergeList: document.getElementById('vtoolsMergeList'),
  vtoolsSlideshowPane: document.getElementById('vtoolsSlideshowPane'),
  vtoolsSlideFolderInput: document.getElementById('vtoolsSlideFolderInput'),
  vtoolsSlideBrowseBtn: document.getElementById('vtoolsSlideBrowseBtn'),
  vtoolsSlideScanBtn: document.getElementById('vtoolsSlideScanBtn'),
  vtoolsSlideAddFileBtn: document.getElementById('vtoolsSlideAddFileBtn'),
  vtoolsSlideSecPerImg: document.getElementById('vtoolsSlideSecPerImg'),
  vtoolsSlideTransSec: document.getElementById('vtoolsSlideTransSec'),
  vtoolsSlideResolution: document.getElementById('vtoolsSlideResolution'),
  vtoolsSlideAudioInput: document.getElementById('vtoolsSlideAudioInput'),
  vtoolsSlideAudioBrowseBtn: document.getElementById('vtoolsSlideAudioBrowseBtn'),
  vtoolsSlideOutName: document.getElementById('vtoolsSlideOutName'),
  vtoolsSlideOutDir: document.getElementById('vtoolsSlideOutDir'),
  vtoolsSlideOutBrowseBtn: document.getElementById('vtoolsSlideOutBrowseBtn'),
  vtoolsSlideSummary: document.getElementById('vtoolsSlideSummary'),
  vtoolsSlideClearBtn: document.getElementById('vtoolsSlideClearBtn'),
  vtoolsSlideStartBtn: document.getElementById('vtoolsSlideStartBtn'),
  vtoolsSlideList: document.getElementById('vtoolsSlideList'),
  vtoolsAlertBanner: document.getElementById('vtoolsAlertBanner'),
  vtoolsProgressCard: document.getElementById('vtoolsProgressCard'),
  vtoolsProgressTitle: document.getElementById('vtoolsProgressTitle'),
  vtoolsOpenFolderBtn: document.getElementById('vtoolsOpenFolderBtn'),
  vtoolsCancelBtn: document.getElementById('vtoolsCancelBtn'),
  vtoolsProgressBar: document.getElementById('vtoolsProgressBar'),
  vtoolsProgressLabel: document.getElementById('vtoolsProgressLabel'),
  vtoolsResultList: document.getElementById('vtoolsResultList'),
  vaultTabBtn: document.getElementById('vaultTabBtn'),
  vaultTabPanel: document.getElementById('vaultTabPanel'),
  vaultToolingBadge: document.getElementById('vaultToolingBadge'),
  vaultDownloadForm: document.getElementById('vaultDownloadForm'),
  vaultUrlsInput: document.getElementById('vaultUrlsInput'),
  vaultOutputInput: document.getElementById('vaultOutputInput'),
  vaultBrowseBtn: document.getElementById('vaultBrowseBtn'),
  vaultDownloadBtn: document.getElementById('vaultDownloadBtn'),
  vaultMediaType: document.getElementById('vaultMediaType'),
  vaultMaxItems: document.getElementById('vaultMaxItems'),
  vaultConcurrency: document.getElementById('vaultConcurrency'),
  vaultCookieMode: document.getElementById('vaultCookieMode'),
  vaultCookieBrowserWrap: document.getElementById('vaultCookieBrowserWrap'),
  vaultCookieBrowser: document.getElementById('vaultCookieBrowser'),
  vaultCookieFileWrap: document.getElementById('vaultCookieFileWrap'),
  vaultCookieFileInput: document.getElementById('vaultCookieFileInput'),
  vaultCookieBrowseBtn: document.getElementById('vaultCookieBrowseBtn'),
  vaultCookiePasteWrap: document.getElementById('vaultCookiePasteWrap'),
  vaultCookiePasteInput: document.getElementById('vaultCookiePasteInput'),
  vaultAlertBanner: document.getElementById('vaultAlertBanner'),
  vaultProgressCard: document.getElementById('vaultProgressCard'),
  vaultJobSummaryText: document.getElementById('vaultJobSummaryText'),
  vaultOpenOutputFolderBtn: document.getElementById('vaultOpenOutputFolderBtn'),
  vaultCancelJobBtn: document.getElementById('vaultCancelJobBtn'),
  vaultOverallProgressBar: document.getElementById('vaultOverallProgressBar'),
  vaultOverallProgressLabel: document.getElementById('vaultOverallProgressLabel'),
  vaultJobItemsList: document.getElementById('vaultJobItemsList'),

  openGdriveModalBtn: document.getElementById('openGdriveModalBtn'),
  gdriveModal: document.getElementById('gdriveModal'),
  closeGdriveModalX: document.getElementById('closeGdriveModalX'),
  cancelGdriveModalBtn: document.getElementById('cancelGdriveModalBtn'),
  gdriveAlertBanner: document.getElementById('gdriveAlertBanner'),
  gdriveSyncForm: document.getElementById('gdriveSyncForm'),
  gdriveSyncTypeBtns: document.querySelectorAll('[data-gdrive-sync-type]'),
  gdriveNewRemoteNameInput: document.getElementById('gdriveNewRemoteNameInput'),
  gdriveLocalSourceWrap: document.getElementById('gdriveLocalSourceWrap'),
  gdriveRemoteSourceWrap: document.getElementById('gdriveRemoteSourceWrap'),
  gdriveD2dOptionsWrap: document.getElementById('gdriveD2dOptionsWrap'),
  gdriveLocalFolderInput: document.getElementById('gdriveLocalFolderInput'),
  gdriveBrowseBtn: document.getElementById('gdriveBrowseBtn'),
  gdriveSourceRemoteSelect: document.getElementById('gdriveSourceRemoteSelect'),
  gdriveSourceFolderInput: document.getElementById('gdriveSourceFolderInput'),
  gdriveBrowseSourceBtn: document.getElementById('gdriveBrowseSourceBtn'),
  gdriveSourceIsFolderId: document.getElementById('gdriveSourceIsFolderId'),
  gdriveSharedWithMe: document.getElementById('gdriveSharedWithMe'),
  gdriveSourceFoldersBox: document.getElementById('gdriveSourceFoldersBox'),
  gdriveRemoteSelect: document.getElementById('gdriveRemoteSelect'),
  gdriveConnectBtn: document.getElementById('gdriveConnectBtn'),
  gdriveRemoteFolderInput: document.getElementById('gdriveRemoteFolderInput'),
  gdriveBrowseDestBtn: document.getElementById('gdriveBrowseDestBtn'),
  gdriveDestFoldersBox: document.getElementById('gdriveDestFoldersBox'),
  gdriveModeSelect: document.getElementById('gdriveModeSelect'),
  gdriveServerSide: document.getElementById('gdriveServerSide'),
  gdriveSkipGdocs: document.getElementById('gdriveSkipGdocs'),
  gdriveProgressWrap: document.getElementById('gdriveProgressWrap'),
  gdriveStatusText: document.getElementById('gdriveStatusText'),
  gdriveProgressBar: document.getElementById('gdriveProgressBar'),
  gdriveProgressLabel: document.getElementById('gdriveProgressLabel'),
  gdriveCancelJobBtn: document.getElementById('gdriveCancelJobBtn'),
  gdriveStartBtn: document.getElementById('gdriveStartBtn'),

  folderModal: document.getElementById('folderModal'),
  closeFolderModalX: document.getElementById('closeFolderModalX'),
  cancelFolderModalBtn: document.getElementById('cancelFolderModalBtn'),
  quickLocationsBar: document.getElementById('quickLocationsBar'),
  browseUpBtn: document.getElementById('browseUpBtn'),
  currentBrowsePath: document.getElementById('currentBrowsePath'),
  folderEntriesList: document.getElementById('folderEntriesList'),
  chooseCurrentFolderBtn: document.getElementById('chooseCurrentFolderBtn'),

  printerTabPanel: document.getElementById('printerTabPanel'),
  printerDeviceSelect: document.getElementById('printerDeviceSelect'),
  printerRefreshBtn: document.getElementById('printerRefreshBtn'),
  printerConnectedOnly: document.getElementById('printerConnectedOnly'),
  printerListStatus: document.getElementById('printerListStatus'),
  printerCopiesInput: document.getElementById('printerCopiesInput'),
  printerScanForm: document.getElementById('printerScanForm'),
  printerTargetInput: document.getElementById('printerTargetInput'),
  printerBrowseBtn: document.getElementById('printerBrowseBtn'),
  printerScanBtn: document.getElementById('printerScanBtn'),
  printerPaperSizeSelect: document.getElementById('printerPaperSizeSelect'),
  printerOrientationSelect: document.getElementById('printerOrientationSelect'),
  printerCustomSizeRow: document.getElementById('printerCustomSizeRow'),
  printerCustomWidthMm: document.getElementById('printerCustomWidthMm'),
  printerCustomHeightMm: document.getElementById('printerCustomHeightMm'),
  printerFitModeSelect: document.getElementById('printerFitModeSelect'),
  printerMarginMm: document.getElementById('printerMarginMm'),
  printerDpiSelect: document.getElementById('printerDpiSelect'),
  printerOutputFormatSelect: document.getElementById('printerOutputFormatSelect'),
  printerOutputModeSelect: document.getElementById('printerOutputModeSelect'),
  printerCustomOutputWrap: document.getElementById('printerCustomOutputWrap'),
  printerCustomOutputDir: document.getElementById('printerCustomOutputDir'),
  printerCustomOutputBrowseBtn: document.getElementById('printerCustomOutputBrowseBtn'),
  printerIncludeSubfolders: document.getElementById('printerIncludeSubfolders'),
  printerNormalizeNames: document.getElementById('printerNormalizeNames'),
  printerAlertBanner: document.getElementById('printerAlertBanner'),
  printerResultsSection: document.getElementById('printerResultsSection'),
  printerSummaryStats: document.getElementById('printerSummaryStats'),
  printerSelectAllBtn: document.getElementById('printerSelectAllBtn'),
  printerClearSelBtn: document.getElementById('printerClearSelBtn'),
  printerDirectPrintBtn: document.getElementById('printerDirectPrintBtn'),
  printerBrowserPrintBtn: document.getElementById('printerBrowserPrintBtn'),
  printerExportBtn: document.getElementById('printerExportBtn'),
  printerMasterCheckbox: document.getElementById('printerMasterCheckbox'),
  printerTableBody: document.getElementById('printerTableBody'),
  printerProgressCard: document.getElementById('printerProgressCard'),
  printerOpenFolderBtn: document.getElementById('printerOpenFolderBtn'),
  printerCancelJobBtn: document.getElementById('printerCancelJobBtn'),
  printerOverallProgressBar: document.getElementById('printerOverallProgressBar'),
  printerOverallProgressLabel: document.getElementById('printerOverallProgressLabel'),
  printerJobItemsList: document.getElementById('printerJobItemsList'),
  printSheetContainer: document.getElementById('printSheetContainer')
};

function deviceIsBusy() {
  return state.pendingOperations > 0 || [state.lastJob, state.lastPdfJob, state.lastComicJob, state.lastPrinterJob]
    .some((job) => job && ['running', 'cancelling'].includes(job.status));
}

function updateDeviceLock() {
  const busy = deviceIsBusy();
  document.querySelectorAll('[data-device]').forEach((button) => { button.disabled = busy; });
  document.getElementById('deviceSwitchHint').textContent = t(busy ? 'device.busy' : 'device.switchHint');
}

function renderDevice() {
  const k8 = state.deviceId === 'k8';
  const isPrinter = state.deviceId === 'printer';
  window.i18n.setDevice(state.deviceId);
  window.i18n.setVideoFormat(els.k8FormatSelect.value);
  els.k8FormatOptions.classList.toggle('hidden', !k8);
  applyDomTranslations();
  document.getElementById('downloadProxyStatus').textContent = t(document.getElementById('downloadProxyEnabled').checked ? 'proxy.pending' : 'proxy.off');
  document.getElementById('appHeading').textContent = isPrinter ? t('printer.toolkitTitle') : `${k8 ? 'Benjie K8' : 'Yophoon X20'} Toolkit`;
  document.querySelector('.brand-icon').textContent = isPrinter ? 'PRT' : (k8 ? 'K8' : 'X20');
  document.querySelectorAll('[data-device]').forEach((button) => {
    const active = button.dataset.device === state.deviceId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const selectedProfile = els.profileSelect.value;
  const profiles = k8
    ? (els.k8FormatSelect.value === 'avi'
      ? [['k8_avi', 'device.k8Native'], ['k8_avi_portrait', 'device.k8Portrait']]
      : [['k8_native', 'device.k8Native'], ['k8_portrait', 'device.k8Portrait']])
    : [['x20_native', 'video.profileNative'], ['x20_720p', 'video.profile720p']];
  els.profileSelect.replaceChildren(...profiles.map(([id, key]) => new Option(t(key), id)));
  if (profiles.some(([id]) => id === selectedProfile)) els.profileSelect.value = selectedProfile;
  const selectedOptimize = els.comicOptimizeMode.value;
  const presets = k8
    ? [['k8_256', 'device.k8ComicBalanced'], ['k8_128', 'device.k8ComicNative'], ['none', 'comic.optimizeNone']]
    : [['x20_800', 'comic.optimize800'], ['x20_480', 'comic.optimize480'], ['none', 'comic.optimizeNone']];
  els.comicOptimizeMode.replaceChildren(...presets.map(([id, key]) => new Option(t(key), id)));
  if (presets.some(([id]) => id === selectedOptimize)) els.comicOptimizeMode.value = selectedOptimize;
  document.getElementById('deviceNotice').classList.toggle('hidden', !k8);
  document.getElementById('x20ImagePolicy').classList.toggle('hidden', k8 || isPrinter);
  document.querySelector('.app-tabs').classList.toggle('hidden', isPrinter);
  if (isPrinter) {
    for (const key of ['videoTabPanel', 'videoToolsTabPanel', 'compressTabPanel', 'mangaTabPanel', 'pdfTabPanel', 'comicTabPanel', 'socialTabPanel', 'duplicatesTabPanel', 'failedTabPanel', 'vaultTabPanel']) {
      els[key].classList.add('hidden');
    }
    els.printerTabPanel.classList.remove('hidden');
    if (typeof loadSystemPrinters === 'function') void loadSystemPrinters();
  } else {
    els.printerTabPanel.classList.add('hidden');
    switchAppTab(state.activeAppTab);
  }
  updateSplitOptions();
  renderHealthBadge();
  updateDeviceLock();
}

function updateSplitOptions() {
  const enabled = state.deviceId === 'k8' && els.k8SplitEnabled.checked;
  els.k8SplitOptions.classList.toggle('hidden', state.deviceId !== 'k8');
  els.k8SplitCountWrap.classList.toggle('hidden', !enabled);
  els.k8SplitCount.disabled = !enabled;
  els.outputModeSelect.disabled = enabled;
  if (enabled) els.outputModeSelect.value = 'subfolder';
}

function getSplitParts() {
  return state.deviceId === 'k8' && els.k8SplitEnabled.checked ? Number(els.k8SplitCount.value) : 0;
}

function invalidateVideoScan() {
  updateSplitOptions();
  state.scanResult = null;
  state.selectedPaths.clear();
  els.resultsSection.classList.add('hidden');
  closeConfirmModal();
  hideBanner();
}

function selectDevice(deviceId) {
  if (!['x20', 'k8', 'printer'].includes(deviceId) || deviceId === state.deviceId || deviceIsBusy()) return;
  state.deviceId = deviceId;
  try { localStorage.setItem('player-toolkit-device', deviceId); } catch { /* Storage can be disabled. */ }
  // Invalidate old scans and confirmations so results cannot target the other player.
  for (const key of ['scanResult', 'mangaScanResult', 'pdfScanResult', 'comicScanResult', 'printerScanResult', 'lastJob', 'lastPdfJob', 'lastComicJob', 'lastPrinterJob']) state[key] = null;
  for (const key of ['selectedPaths', 'selectedMangaFolders', 'selectedMangaSubfolders', 'expandedMangaFolders', 'selectedPdfPaths', 'selectedComicPaths', 'selectedPrinterPaths']) state[key].clear();
  for (const key of ['activeJobId', 'activePdfJobId', 'activeComicJobId', 'activePrinterJobId', 'activeJobOutputFolder', 'activePdfOutputFolder', 'activeComicOutputFolder', 'activePrinterOutputFolder']) state[key] = null;
  for (const key of ['resultsSection', 'mangaResultsSection', 'pdfResultsSection', 'comicResultsSection', 'printerResultsSection', 'progressCard', 'pdfProgressCard', 'comicProgressCard', 'printerProgressCard', 'alertBanner', 'mangaAlertBanner', 'pdfAlertBanner', 'comicAlertBanner', 'printerAlertBanner', 'confirmModal', 'mangaConfirmModal', 'pdfConfirmModal', 'comicConfirmModal', 'folderModal']) els[key].classList.add('hidden');
  renderDevice();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDuration(sec) {
  if (!sec || sec <= 0) return '--';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function showBanner(kind, message, actionHtml = '') {
  els.alertBanner.className = `alert-banner ${kind}`;
  els.alertBanner.innerHTML = `<div>${escapeHtml(message)}</div>${actionHtml}`;
  els.alertBanner.classList.remove('hidden');
}

function hideBanner() {
  els.alertBanner.classList.add('hidden');
  els.alertBanner.innerHTML = '';
}

async function apiJson(url, options = {}) {
  const operation = options.method === 'POST' && !url.includes('open-folder');
  if (operation) { state.pendingOperations += 1; updateDeviceLock(); }
  try {
    const res = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || t('common.serverError', { status: res.status }));
    return data;
  } finally {
    if (operation) { state.pendingOperations -= 1; updateDeviceLock(); }
  }
}

function proxySelectionChanged() {
  const enabled = document.getElementById('downloadProxyEnabled').checked;
  const proxyUrl = document.getElementById('downloadProxyUrl').value.trim();
  try { localStorage.setItem('download-proxy', JSON.stringify({ enabled, proxyUrl })); } catch { /* Storage may be disabled. */ }
  document.getElementById('downloadProxyStatus').textContent = t(enabled ? 'proxy.pending' : 'proxy.off');
}

document.getElementById('downloadProxyEnabled').addEventListener('change', proxySelectionChanged);
document.getElementById('downloadProxyUrl').addEventListener('input', proxySelectionChanged);
document.getElementById('checkDownloadProxyBtn').addEventListener('click', async () => {
  const button = document.getElementById('checkDownloadProxyBtn');
  const status = document.getElementById('downloadProxyStatus');
  const proxyUrl = document.getElementById('downloadProxyUrl').value.trim();
  button.disabled = true;
  status.textContent = t('proxy.checking');
  try {
    const result = await apiJson('/api/proxy/check', { method: 'POST', body: JSON.stringify({ proxyUrl }) });
    if (proxyUrl === document.getElementById('downloadProxyUrl').value.trim()) status.textContent = t('proxy.ready', { ip: result.egressIp || '—' });
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
try {
  const saved = JSON.parse(localStorage.getItem('download-proxy') || 'null');
  if (saved) {
    document.getElementById('downloadProxyEnabled').checked = saved.enabled === true;
    if (typeof saved.proxyUrl === 'string') document.getElementById('downloadProxyUrl').value = saved.proxyUrl;
  }
} catch { /* Ignore unavailable or invalid local preferences. */ }

function renderHealthBadge() {
  if (!state.healthData) return;
  if (state.healthData.tooling?.ready) {
    els.toolingBadge.textContent = t('health.ready');
    els.toolingBadge.className = 'status-pill status-ok';
  } else {
    els.toolingBadge.textContent = t('health.missing');
    els.toolingBadge.className = 'status-pill status-err';
  }

  const st = state.healthData.socialTooling;
  if (st) {
    for (const badge of [els.socialToolingBadge, els.vaultToolingBadge]) {
      if (!badge) continue;
      if (st.ytDlp?.available && st.galleryDl?.available) {
        badge.textContent = t('social.toolingReady');
        badge.className = 'status-pill status-ok';
      } else if (st.ytDlp?.available || st.galleryDl?.available) {
        const tool = st.ytDlp?.available ? 'yt-dlp' : 'gallery-dl';
        badge.textContent = t('social.toolingPartial', { tool });
        badge.className = 'status-pill status-warn';
      } else {
        badge.textContent = t('social.toolingMissing');
        badge.className = 'status-pill status-err';
      }
    }
  }
}

async function loadHealth() {
  try {
    const data = await apiJson('/api/health');
    state.healthData = data;
    const histHint = document.getElementById('socialHistoryFileHint');
    if (histHint && data.downloadHistoryFile) {
      histHint.textContent = `${t('social.historyFileLabel')} ${data.downloadHistoryFile}`;
    }
    renderHealthBadge();
    if (!data.tooling?.ready) {
      showBanner('err', t('health.missingBanner'));
    }
  } catch (err) {
    els.toolingBadge.textContent = t('health.unreachable');
    els.toolingBadge.className = 'status-pill status-err';
    showBanner('err', err.message);
  }
}

function getIncompatibleFiles() {
  if (!state.scanResult) return [];
  return state.scanResult.files.filter((f) => f.status === 'incompatible');
}

function renderMetadata(file) {
  const m = file.metadata;
  if (!m) return `<span class="hint-text">${escapeHtml(t('video.noMetadata'))}</span>`;
  const res = m.width && m.height ? `${m.width}×${m.height}` : '?';
  const fps = m.fps ? `${m.fps} fps` : '? fps';
  const vCodec = m.videoCodec ? m.videoCodec.toUpperCase() : '?';
  const aCodec = m.hasAudio ? (m.audioCodec ? m.audioCodec.toUpperCase() : '?') : t('video.noAudio');
  const dur = formatDuration(m.durationSec);
  return `
    <div class="mono-text">${escapeHtml(res)} • ${escapeHtml(fps)} • ${escapeHtml(dur)}</div>
    <div class="file-sub">Video: ${escapeHtml(vCodec)}${m.pixFmt ? ` (${escapeHtml(m.pixFmt)})` : ''} • Audio: ${escapeHtml(aCodec)}</div>
  `;
}

function renderScanTable() {
  const scan = state.scanResult;
  if (!scan) return;

  els.resultsSection.classList.remove('hidden');
  els.kpiTotal.textContent = scan.summary.total;
  els.kpiCompatible.textContent = scan.summary.compatible;
  els.kpiIncompatible.textContent = scan.summary.incompatible;
  els.kpiErrors.textContent = scan.summary.errors;

  const incompatibleFiles = getIncompatibleFiles();
  if (incompatibleFiles.length > 0) {
    els.reopenConfirmBtn.classList.remove('hidden');
    els.reopenCount.textContent = incompatibleFiles.length;
  } else {
    els.reopenConfirmBtn.classList.add('hidden');
  }

  const filtered = scan.files.filter((file) => {
    if (state.activeFilter === 'incompatible') return file.status !== 'compatible';
    if (state.activeFilter === 'compatible') return file.status === 'compatible';
    return true;
  });

  if (filtered.length === 0) {
    els.filesTableBody.innerHTML = `
      <tr>
        <td colspan="4" class="hint-text">${escapeHtml(t('video.emptyFilter'))}</td>
      </tr>
    `;
    return;
  }

  els.filesTableBody.innerHTML = filtered
    .map((file) => {
      let badgeHtml = `<span class="status-pill status-ok">${escapeHtml(t('video.statusCompatible'))}</span>`;
      if (file.status === 'incompatible') {
        badgeHtml = `<span class="status-pill status-warn">${escapeHtml(t('video.statusIncompatible'))}</span>`;
      } else if (file.status === 'error') {
        badgeHtml = `<span class="status-pill status-err">${escapeHtml(t('video.statusError'))}</span>`;
      }

      const reasonsHtml = file.reasons?.length
        ? `<div class="reason-list">${file.reasons
            .map(
              (r) =>
                `<span class="reason-chip ${file.status === 'error' ? 'error' : ''}">${escapeHtml(r)}</span>`
            )
            .join('')}</div>`
        : '';

      const outputHtml =
        file.status === 'incompatible' && file.outputRelativePath
          ? `<div class="output-preview">${escapeHtml(t('video.outputPreview', { path: file.outputRelativePath }))}</div>`
          : '';

      return `
        <tr>
          <td>
            <div class="file-name">${escapeHtml(file.fileName)}</div>
            <div class="file-sub mono-text">${escapeHtml(file.relativePath)}</div>
          </td>
          <td class="mono-text">${escapeHtml(formatBytes(file.sizeBytes))}</td>
          <td>${renderMetadata(file)}</td>
          <td>${badgeHtml}${reasonsHtml}${outputHtml}</td>
        </tr>
      `;
    })
    .join('');
}

function updateConfirmSelectionUI() {
  const incompatible = getIncompatibleFiles();
  const total = incompatible.length;
  const selectedCount = state.selectedPaths.size;

  els.selectedCountLabel.textContent = selectedCount;
  els.totalIncompatibleLabel.textContent = total;
  els.selectAllIncompatible.checked = total > 0 && selectedCount === total;
  els.selectAllIncompatible.indeterminate = selectedCount > 0 && selectedCount < total;

  els.confirmConvertBtn.disabled = selectedCount === 0;
  els.confirmConvertBtn.textContent = t('video.confirmBtnCount', { count: selectedCount });
}

function getClientOutputPreview(file) {
  const mode = els.outputModeSelect.value;
  const normalize = els.normalizeNames.checked;
  const rawName = file.relativePath || file.fileName;
  const lastSlash = Math.max(rawName.lastIndexOf('\\'), rawName.lastIndexOf('/'));
  const dirPart = lastSlash >= 0 ? rawName.slice(0, lastSlash + 1) : '';
  const baseWithNoDir = rawName.slice(dirPart.length);
  const lastDot = baseWithNoDir.lastIndexOf('.');
  const stem = lastDot > 0 ? baseWithNoDir.slice(0, lastDot) : baseWithNoDir;

  const cleanStem = normalize
    ? stem
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^[_.-]+|[_.-]+$/g, '') || 'video'
    : stem;

  const suffix = state.deviceId;
  const ext = suffix === 'k8' ? (state.scanResult?.profile.extension?.slice(1) || els.k8FormatSelect.value) : 'mp4';
  if (state.scanResult?.splitParts) return `converted_k8/${dirPart}${cleanStem}_parts/01.${ext} … (${state.scanResult.splitParts})`;
  if (mode === 'replace') return `${dirPart}${cleanStem}.${ext}`;
  if (mode === 'alongside') return `${dirPart}${cleanStem}_${suffix}.${ext}`;
  return `converted_${suffix}/${dirPart}${cleanStem}.${ext}`;
}

function openConfirmModal() {
  const scan = state.scanResult;
  const incompatible = getIncompatibleFiles();
  if (!scan || incompatible.length === 0) return;

  state.selectedPaths = new Set(incompatible.map((f) => f.filePath));

  const profile = scan.profile;
  els.confirmModalTitle.textContent = t(scan.splitParts ? 'video.splitTitle' : 'video.modalTitleCount', { count: incompatible.length });
  els.confirmModalSubtitle.textContent = t('video.modalSubtitle', { folder: scan.folderPath });
  els.targetSpecSummary.textContent = `${profile.extension === '.avi' ? 'AVI • MJPEG • PCM mono' : profile.deviceId === 'k8' ? 'AMV • ADPCM mono' : 'MP4 • H.264 8-bit • AAC'} • ≤ ${profile.maxWidth}×${profile.maxHeight} • ≤ ${profile.maxFps}fps`;

  if (scan.splitParts) els.targetSpecSummary.textContent += ` • ${t('video.splitSpec', { count: scan.splitParts })}`;
  const outputMode = els.outputModeSelect.value;
  els.replaceWarningBox.classList.toggle('hidden', outputMode !== 'replace');

  els.incompatibleList.innerHTML = incompatible
    .map((file, idx) => {
      const id = `chk_${idx}`;
      const reasons = file.reasons
        .map((r) => `<span class="reason-chip">${escapeHtml(r)}</span>`)
        .join('');
      return `
        <label class="incompatible-item" for="${id}">
          <input
            id="${id}"
            type="checkbox"
            class="incompat-file-checkbox"
            data-filepath="${escapeHtml(file.filePath)}"
            checked
          />
          <div class="incompatible-content">
            <div class="incompatible-title-row">
              <span class="file-name">${escapeHtml(file.fileName)}</span>
              <span class="mono-text">${escapeHtml(formatBytes(file.sizeBytes))}</span>
            </div>
            <div class="file-sub mono-text">${escapeHtml(file.relativePath)}</div>
            <div class="reason-list">${reasons}</div>
            <div class="output-preview">→ ${escapeHtml(getClientOutputPreview(file))}</div>
          </div>
        </label>
      `;
    })
    .join('');

  els.incompatibleList.querySelectorAll('.incompat-file-checkbox').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const fp = e.target.dataset.filepath;
      if (e.target.checked) state.selectedPaths.add(fp);
      else state.selectedPaths.delete(fp);
      updateConfirmSelectionUI();
    });
  });

  updateConfirmSelectionUI();
  els.confirmModal.classList.remove('hidden');
}

function closeConfirmModal() {
  els.confirmModal.classList.add('hidden');
}

async function runScan() {
  const folderPath = els.folderInput.value.trim();
  if (!folderPath) {
    showBanner('warn', t('video.enterFolderWarn'));
    return;
  }

  const splitParts = getSplitParts();
  if (els.k8SplitEnabled.checked && state.deviceId === 'k8' && (!Number.isInteger(splitParts) || splitParts < 2 || splitParts > 1000)) {
    showBanner('warn', t('video.splitInvalid'));
    return;
  }
  hideBanner();
  els.scanBtn.disabled = true;
  els.scanBtn.textContent = t('video.scanningBtn');

  try {
    const result = await apiJson('/api/scan', {
      method: 'POST',
      body: JSON.stringify({
        folderPath,
        profileId: els.profileSelect.value,
        splitParts,
        outputMode: els.outputModeSelect.value,
        includeSubfolders: els.includeSubfolders.checked,
        normalizeNames: els.normalizeNames.checked,
        strictAsciiNames: els.strictAsciiNames.checked
      })
    });

    if (result.splitParts) {
      result.files.forEach((file) => { file.reasons = file.reasons.map((reason) => /^Chia thành \d+ phần bằng nhau$/.test(reason) ? t('video.splitReason', { count: result.splitParts }) : reason); });
    }
    state.scanResult = result;
    els.folderInput.value = result.folderPath;
    renderScanTable();

    if (result.summary.total === 0) {
      showBanner('warn', t('video.noVideosWarn'));
    } else if (result.summary.incompatible > 0) {
      openConfirmModal();
    } else if (result.summary.errors > 0) {
      showBanner('warn', t('video.readErrorsWarn', { count: result.summary.errors }));
    } else {
      showBanner('ok', t('video.allCompatibleOk', { count: result.summary.compatible }));
    }
  } catch (err) {
    showBanner('err', err.message);
  } finally {
    els.scanBtn.disabled = false;
    els.scanBtn.textContent = t('video.scanBtn');
  }
}

function renderJobState(job) {
  if (!job) return;
  state.lastJob = job;
  updateDeviceLock();
  if (job.outputFolder) {
    state.activeJobOutputFolder = job.outputFolder;
  }
  els.progressCard.classList.remove('hidden');

  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));

  els.overallProgressBar.style.width = `${overall}%`;
  els.overallProgressLabel.textContent = `${overall}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.cancelJobBtn.classList.toggle('hidden', !isRunning);
  els.cancelJobBtn.disabled = job.status === 'cancelling';
  els.openOutputFolderBtn.classList.toggle('hidden', isRunning);
  els.rescanAfterJobBtn.classList.toggle('hidden', isRunning);

  if (job.status === 'running') {
    const activeIdx = job.items.findIndex((i) => i.status === 'converting');
    const stepNum = activeIdx >= 0 ? activeIdx + 1 : job.completedCount + 1;
    els.jobSummaryText.textContent = t('video.jobRunning', {
      step: stepNum,
      total,
      done: job.completedCount
    });
  } else if (job.status === 'cancelling') {
    els.jobSummaryText.textContent = t('video.jobCancelling');
  } else if (job.status === 'completed') {
    els.jobSummaryText.textContent = t('video.jobCompleted', { done: job.completedCount, total });
    showBanner('ok', t('video.jobCompletedBanner', { done: job.completedCount }));
  } else if (job.status === 'cancelled') {
    els.jobSummaryText.textContent = t('video.jobCancelled', { done: job.completedCount, total });
    showBanner('warn', t('video.jobCancelledBanner'));
  } else {
    els.jobSummaryText.textContent = t('video.jobEnded', {
      done: job.completedCount,
      failed: job.failedCount
    });
    showBanner('warn', t('video.jobFailedBanner', { failed: job.failedCount }));
  }

  els.jobItemsList.innerHTML = job.items
    .map((item) => {
      let pillClass = 'status-neutral';
      let statusText = t('common.pending');
      if (item.status === 'converting') {
        pillClass = 'status-info';
        statusText = item.speed ? t('video.convertingSpeed', { speed: item.speed }) : t('video.converting');
      } else if (item.status === 'done') {
        pillClass = 'status-ok';
        statusText = item.parts?.length
          ? t('video.splitDone', { count: item.parts.length, size: formatBytes(item.outputSize || 0) })
          : t('video.itemDone', { size: formatBytes(item.outputSize || 0) });
      } else if (item.status === 'failed') {
        pillClass = 'status-err';
        statusText = t('common.failed');
      } else if (item.status === 'cancelled') {
        pillClass = 'status-warn';
        statusText = t('common.cancelled');
      }

      const pct = item.status === 'done' ? 100 : item.percent || 0;
      return `
        <div class="job-item" data-filepath="${escapeHtml(item.filePath)}">
          <div class="job-item-top">
            <div>
              <div class="file-name">${escapeHtml(item.fileName)}</div>
              <div class="file-sub mono-text">→ ${escapeHtml(item.outputRelativePath)}</div>
            </div>
            <span class="status-pill ${pillClass}" data-role="status">${escapeHtml(statusText)}</span>
          </div>
          <div class="job-item-progress-row">
            <div class="progress-bar-track">
              <div class="progress-bar-fill" data-role="bar" style="width: ${pct}%"></div>
            </div>
            <span class="mono-text" data-role="pct">${pct}%</span>
          </div>
          ${item.error ? `<div class="file-sub" style="color:#fca5a5;">${escapeHtml(item.error)}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function updateJobItemProgressInPlace(job, prog) {
  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));
  els.overallProgressBar.style.width = `${overall}%`;
  els.overallProgressLabel.textContent = `${overall}%`;

  const row = Array.from(els.jobItemsList.querySelectorAll('.job-item')).find(
    (el) => el.dataset.filepath === prog.filePath
  );
  if (!row) return;
  const bar = row.querySelector('[data-role="bar"]');
  const pct = row.querySelector('[data-role="pct"]');
  const statusEl = row.querySelector('[data-role="status"]');
  if (bar) bar.style.width = `${prog.percent}%`;
  if (pct) pct.textContent = `${prog.percent}%`;
  if (statusEl) {
    statusEl.textContent = prog.speed ? t('video.convertingSpeed', { speed: prog.speed }) : t('video.converting');
  }
}

function stopJobListeners() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function subscribeToJob(jobId) {
  stopJobListeners();

  let currentJob = null;

  const es = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
  state.eventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    if (!currentJob) return;
    const item = currentJob.items.find((i) => i.filePath === prog.filePath);
    if (item) {
      item.percent = prog.percent;
      item.speed = prog.speed;
      updateJobItemProgressInPlace(currentJob, prog);
    }
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderJobState(currentJob);
    stopJobListeners();
  });

  es.onerror = () => {
    if (!state.pollTimer) {
      state.pollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopJobListeners();
          }
        } catch {
          stopJobListeners();
        }
      }, 1500);
    }
  };
}

async function startConversion() {
  if (!state.scanResult || state.selectedPaths.size === 0) return;

  els.confirmConvertBtn.disabled = true;
  els.confirmConvertBtn.textContent = t('common.initializing');

  try {
    const job = await apiJson('/api/convert', {
      method: 'POST',
      body: JSON.stringify({
        folderPath: state.scanResult.folderPath,
        filePaths: Array.from(state.selectedPaths),
        profileId: state.scanResult.profile.id,
        splitParts: state.scanResult.splitParts,
        outputMode: els.outputModeSelect.value,
        normalizeNames: els.normalizeNames.checked
      })
    });

    closeConfirmModal();
    state.activeJobId = job.id;
    renderJobState(job);
    subscribeToJob(job.id);
    els.progressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showBanner('err', err.message);
    updateConfirmSelectionUI();
  }
}

/* Folder Browser Modal */
async function loadBrowsePath(targetPath = '') {
  try {
    const ext = state.browseOptions?.extensions?.join(',') || '';
    const qs = `path=${encodeURIComponent(targetPath)}${ext ? `&ext=${encodeURIComponent(ext)}` : ''}`;
    const data = await apiJson(`/api/browse?${qs}`);
    state.currentBrowsePath = data.currentPath;
    state.parentBrowsePath = data.parentPath;

    els.currentBrowsePath.textContent = data.currentPath || t('folderModal.selectDriveOrFolder');
    els.browseUpBtn.disabled = data.parentPath === null;
    els.chooseCurrentFolderBtn.disabled = !data.currentPath;

    els.quickLocationsBar.innerHTML = (data.quickLocations || [])
      .map(
        (loc) =>
          `<button type="button" class="btn btn-secondary btn-sm quick-loc-btn" data-path="${escapeHtml(
            loc.path
          )}">${escapeHtml(loc.name)}</button>`
      )
      .join('');

    els.quickLocationsBar.querySelectorAll('.quick-loc-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadBrowsePath(btn.dataset.path));
    });

    const dirItemsHtml = (data.directories || [])
      .map(
        (dir) => `
          <button type="button" class="folder-entry-btn" data-kind="dir" data-path="${escapeHtml(dir.path)}">
            <span>📁</span>
            <span>${escapeHtml(dir.name)}</span>
          </button>
        `
      )
      .join('');

    const fileItemsHtml = (data.files || [])
      .map(
        (f) => `
          <button type="button" class="folder-entry-btn" data-kind="file" data-path="${escapeHtml(f.path)}">
            <span>📄</span>
            <span>${escapeHtml(f.name)}</span>
          </button>
        `
      )
      .join('');

    if (!dirItemsHtml && !fileItemsHtml) {
      els.folderEntriesList.innerHTML = `<div class="hint-text">${escapeHtml(t('folderModal.empty'))}</div>`;
    } else {
      els.folderEntriesList.innerHTML = `${dirItemsHtml}${fileItemsHtml}`;
      els.folderEntriesList.querySelectorAll('.folder-entry-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.kind === 'file') {
            if (typeof state.browseOptions?.onSelectFile === 'function') {
              state.browseOptions.onSelectFile(btn.dataset.path);
            } else {
              const target = state.browseTargetInput || els.folderInput;
              target.value = btn.dataset.path;
            }
            closeFolderModal();
          } else {
            loadBrowsePath(btn.dataset.path);
          }
        });
      });
    }
  } catch (err) {
    els.folderEntriesList.innerHTML = `<div class="hint-text" style="color:#fca5a5;">${escapeHtml(
      err.message
    )}</div>`;
  }
}

function openFolderModal(targetInput = els.folderInput, browseOptions = null) {
  state.browseTargetInput = targetInput;
  state.browseOptions = browseOptions;
  els.folderModal.classList.remove('hidden');
  loadBrowsePath(targetInput.value.trim() || '');
}

function closeFolderModal() {
  els.folderModal.classList.add('hidden');
}

/* Manga / Image Renamer Logic */
function showMangaBanner(kind, message) {
  els.mangaAlertBanner.className = `alert-banner ${kind}`;
  els.mangaAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.mangaAlertBanner.classList.remove('hidden');
}

function hideMangaBanner() {
  els.mangaAlertBanner.classList.add('hidden');
  els.mangaAlertBanner.innerHTML = '';
}

function getMangaActionableTargets() {
  if (!state.mangaScanResult) return { groups: [], subfolders: [] };
  const groups = state.mangaScanResult.groups.filter((g) => g.renameCount > 0);
  const subfolders = state.mangaScanResult.folderRenames.filter((f) => !f.conflict);
  return { groups, subfolders };
}

function renderMangaResults() {
  const scan = state.mangaScanResult;
  if (!scan) return;

  els.mangaResultsSection.classList.remove('hidden');
  els.mangaKpiFolders.textContent = scan.summary.mangaFoldersWithImages;
  els.mangaKpiImages.textContent = scan.summary.totalImages;
  els.mangaKpiRenameFiles.textContent = scan.summary.filesToRename;
  els.mangaKpiRenameSubfolders.textContent = scan.summary.foldersToRename;
  els.mangaKpiConflicts.textContent = scan.summary.conflicts;

  const { groups: actionableGroups, subfolders: actionableSubfolders } = getMangaActionableTargets();
  const totalTargets = actionableGroups.length + actionableSubfolders.length;
  if (totalTargets > 0) {
    els.reopenMangaModalBtn.classList.remove('hidden');
    els.reopenMangaCount.textContent = totalTargets;
  } else {
    els.reopenMangaModalBtn.classList.add('hidden');
  }

  const validSubfolders = scan.folderRenames.filter((f) => !f.conflict);
  if (validSubfolders.length > 0) {
    els.mangaSubfoldersCard.classList.remove('hidden');
    els.mangaSubfoldersList.innerHTML = validSubfolders
      .map(
        (f) =>
          `<span class="rename-pair-chip">${escapeHtml(f.relativePath)} → ${escapeHtml(f.newName)}</span>`
      )
      .join('');
  } else {
    els.mangaSubfoldersCard.classList.add('hidden');
    els.mangaSubfoldersList.innerHTML = '';
  }

  const filtered = scan.groups.filter((g) => {
    if (state.mangaFilter === 'needs_rename') return g.needsChange;
    if (state.mangaFilter === 'clean') return !g.needsChange;
    return true;
  });

  if (filtered.length === 0) {
    els.mangaGroupsList.innerHTML = `<div class="hint-text">${escapeHtml(t('manga.emptyFilter'))}</div>`;
    return;
  }

  els.mangaGroupsList.innerHTML = filtered
    .map((group) => {
      const isExpanded = state.expandedMangaFolders.has(group.folderPath);
      const statusBadge =
        group.renameCount > 0
          ? `<span class="status-pill status-warn">${escapeHtml(
              t('manga.badgeNeedsRename', { rename: group.renameCount, total: group.totalImages })
            )}</span>`
          : group.conflictCount > 0
            ? `<span class="status-pill status-err">${escapeHtml(
                t('manga.badgeConflicts', { count: group.conflictCount })
              )}</span>`
            : `<span class="status-pill status-ok">${escapeHtml(
                t('manga.badgeClean', { total: group.totalImages })
              )}</span>`;

      const previewSource = group.renameItems.length > 0 ? group.renameItems.slice(0, 4) : [];
      const previewChips = previewSource
        .map(
          (item) =>
            `<span class="rename-pair-chip">${escapeHtml(item.oldName)} → ${escapeHtml(item.newName)}</span>`
        )
        .join('');

      const unchangedSample =
        group.renameItems.length === 0 && group.sampleUnchanged?.length
          ? `<div class="file-sub mono-text">${escapeHtml(
              t('manga.sampleCurrent', { sample: group.sampleUnchanged.join(', ') })
            )}</div>`
          : '';

      const conflictChips = group.conflictItems?.length
        ? `<div class="reason-list">${group.conflictItems
            .map(
              (c) =>
                `<span class="reason-chip error">${escapeHtml(c.oldName)}: ${escapeHtml(c.conflict)}</span>`
            )
            .join('')}</div>`
        : '';

      const detailsPreviewLimit = 500;
      const detailsHtml =
        isExpanded && group.renameItems.length > 0
          ? `<div class="rename-details-list">${group.renameItems
              .slice(0, detailsPreviewLimit)
              .map(
                (item) =>
                  `<div class="rename-pair-chip">${escapeHtml(item.oldName)} → ${escapeHtml(item.newName)}</div>`
              )
              .join('')}</div>${
              group.renameItems.length > detailsPreviewLimit
                ? `<div class="file-sub">${escapeHtml(
                    t('manga.previewLimitNote', {
                      limit: detailsPreviewLimit,
                      total: group.renameItems.length
                    })
                  )}</div>`
                : ''
            }`
          : '';

      const toggleBtn =
        group.renameItems.length > 4
          ? `<button type="button" class="btn btn-secondary btn-sm toggle-manga-details-btn" data-folder="${escapeHtml(
              group.folderPath
            )}">${escapeHtml(
              isExpanded ? t('manga.collapse') : t('manga.expandAll', { count: group.renameItems.length })
            )}</button>`
          : '';

      return `
        <div class="manga-group-card">
          <div class="manga-group-top">
            <div>
              <div class="file-name">${escapeHtml(group.relativePath === '.' ? group.folderName : group.relativePath)}</div>
              <div class="file-sub mono-text">${escapeHtml(
                t('manga.groupMeta', { pad: group.padWidth, total: group.totalImages })
              )}</div>
            </div>
            <div class="header-actions">
              ${statusBadge}
              ${toggleBtn}
            </div>
          </div>
          ${previewChips ? `<div class="reason-list">${previewChips}</div>` : ''}
          ${unchangedSample}
          ${conflictChips}
          ${detailsHtml}
        </div>
      `;
    })
    .join('');

  els.mangaGroupsList.querySelectorAll('.toggle-manga-details-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fp = btn.dataset.folder;
      if (state.expandedMangaFolders.has(fp)) {
        state.expandedMangaFolders.delete(fp);
      } else {
        state.expandedMangaFolders.add(fp);
      }
      renderMangaResults();
    });
  });
}

function updateMangaModalSelectionUI() {
  const { groups, subfolders } = getMangaActionableTargets();
  const totalTargets = groups.length + subfolders.length;
  const selectedTargets = state.selectedMangaFolders.size + state.selectedMangaSubfolders.size;

  els.mangaSelectedCountLabel.textContent = selectedTargets;
  els.mangaTotalTargetLabel.textContent = totalTargets;
  els.selectAllMangaTargets.checked = totalTargets > 0 && selectedTargets === totalTargets;
  els.selectAllMangaTargets.indeterminate = selectedTargets > 0 && selectedTargets < totalTargets;

  let selectedFileCount = 0;
  for (const g of groups) {
    if (state.selectedMangaFolders.has(g.folderPath)) {
      selectedFileCount += g.renameCount;
    }
  }
  const selectedSubCount = state.selectedMangaSubfolders.size;
  els.confirmMangaRenameBtn.disabled = selectedTargets === 0;
  els.confirmMangaRenameBtn.textContent = t('manga.confirmBtn', {
    files: selectedFileCount,
    folders: selectedSubCount
  });
}

function openMangaConfirmModal() {
  const scan = state.mangaScanResult;
  const { groups, subfolders } = getMangaActionableTargets();
  if (!scan || groups.length + subfolders.length === 0) return;

  state.selectedMangaFolders = new Set(groups.map((g) => g.folderPath));
  state.selectedMangaSubfolders = new Set(subfolders.map((s) => s.oldPath));

  els.mangaConfirmModalTitle.textContent = t('manga.modalTitleCount', {
    groups: groups.length,
    subfolders: subfolders.length
  });
  els.mangaConfirmModalSubtitle.textContent = t('manga.modalSubtitle', { root: scan.rootPath });
  els.mangaModalSummaryPill.textContent = t('manga.modalSummaryPill', {
    files: scan.summary.filesToRename,
    folders: scan.summary.foldersToRename
  });

  const groupsHtml = groups.length
    ? `
      <div class="manga-section-label">${escapeHtml(t('manga.sectionGroups'))}</div>
      ${groups
        .map((g, idx) => {
          const id = `mg_grp_${idx}`;
          const previews = g.renameItems
            .slice(0, 4)
            .map(
              (item) =>
                `<span class="rename-pair-chip">${escapeHtml(item.oldName)} → ${escapeHtml(item.newName)}</span>`
            )
            .join('');
          const moreCount =
            g.renameItems.length > 4 ? t('manga.moreImages', { count: g.renameItems.length - 4 }) : '';
          return `
            <label class="incompatible-item" for="${id}">
              <input
                id="${id}"
                type="checkbox"
                class="manga-folder-chk"
                data-folderpath="${escapeHtml(g.folderPath)}"
                checked
              />
              <div class="incompatible-content">
                <div class="incompatible-title-row">
                  <span class="file-name">${escapeHtml(g.relativePath === '.' ? g.folderName : g.relativePath)}</span>
                  <span class="mono-text">${escapeHtml(
                    t('manga.groupCountPad', { count: g.renameCount, pad: g.padWidth })
                  )}</span>
                </div>
                <div class="reason-list">${previews}</div>
                ${moreCount ? `<div class="file-sub">${escapeHtml(moreCount)}</div>` : ''}
              </div>
            </label>
          `;
        })
        .join('')}
    `
    : '';

  const subfoldersHtml = subfolders.length
    ? `
      <div class="manga-section-label">${escapeHtml(t('manga.sectionSubfolders'))}</div>
      ${subfolders
        .map((sub, idx) => {
          const id = `mg_sub_${idx}`;
          return `
            <label class="incompatible-item" for="${id}">
              <input
                id="${id}"
                type="checkbox"
                class="manga-subfolder-chk"
                data-oldpath="${escapeHtml(sub.oldPath)}"
                checked
              />
              <div class="incompatible-content">
                <div class="incompatible-title-row">
                  <span class="file-name">${escapeHtml(sub.oldName)} → ${escapeHtml(sub.newName)}</span>
                  <span class="mono-text">${escapeHtml(t('manga.padDigits', { pad: sub.padWidth }))}</span>
                </div>
                <div class="file-sub mono-text">${escapeHtml(sub.relativePath)}</div>
              </div>
            </label>
          `;
        })
        .join('')}
    `
    : '';

  els.mangaConfirmList.innerHTML = `${groupsHtml}${subfoldersHtml}`;

  els.mangaConfirmList.querySelectorAll('.manga-folder-chk').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const fp = e.target.dataset.folderpath;
      if (e.target.checked) state.selectedMangaFolders.add(fp);
      else state.selectedMangaFolders.delete(fp);
      updateMangaModalSelectionUI();
    });
  });

  els.mangaConfirmList.querySelectorAll('.manga-subfolder-chk').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const op = e.target.dataset.oldpath;
      if (e.target.checked) state.selectedMangaSubfolders.add(op);
      else state.selectedMangaSubfolders.delete(op);
      updateMangaModalSelectionUI();
    });
  });

  updateMangaModalSelectionUI();
  els.mangaConfirmModal.classList.remove('hidden');
}

function closeMangaConfirmModal() {
  els.mangaConfirmModal.classList.add('hidden');
}

async function runMangaScan(openModalOnChanges = true) {
  const rootPath = els.mangaFolderInput.value.trim();
  if (!rootPath) {
    showMangaBanner('warn', t('manga.enterFolderWarn'));
    return;
  }

  hideMangaBanner();
  els.mangaScanBtn.disabled = true;
  els.mangaScanBtn.textContent = t('manga.scanningBtn');

  try {
    const result = await apiJson('/api/manga/scan', {
      method: 'POST',
      body: JSON.stringify({
        rootPath,
        padMode: els.mangaPadMode.value,
        deviceId: state.deviceId,
        includeSubfolders: els.mangaIncludeSubfolders.checked,
        renameFolders: els.mangaRenameFolders.checked,
        normalizeNames: els.mangaNormalizeNames.checked
      })
    });

    state.mangaScanResult = result;
    els.mangaFolderInput.value = result.rootPath;
    renderMangaResults();

    if (result.summary.totalImages === 0 && result.summary.foldersToRename === 0) {
      showMangaBanner('warn', t('manga.noImagesWarn'));
    } else if (result.summary.filesToRename > 0 || result.summary.foldersToRename > 0) {
      if (openModalOnChanges) {
        openMangaConfirmModal();
      }
    } else if (result.summary.conflicts > 0) {
      showMangaBanner('warn', t('manga.conflictsWarn', { count: result.summary.conflicts }));
    } else {
      showMangaBanner(
        'ok',
        t('manga.allCleanOk', {
          images: result.summary.totalImages,
          folders: result.summary.mangaFoldersWithImages
        })
      );
    }
  } catch (err) {
    showMangaBanner('err', err.message);
  } finally {
    els.mangaScanBtn.disabled = false;
    els.mangaScanBtn.textContent = t('manga.scanBtn');
  }
}

async function executeMangaRenameAction() {
  if (!state.mangaScanResult) return;

  els.confirmMangaRenameBtn.disabled = true;
  els.confirmMangaRenameBtn.textContent = t('manga.renamingBtn');

  try {
    const res = await apiJson('/api/manga/rename', {
      method: 'POST',
      body: JSON.stringify({
        rootPath: state.mangaScanResult.rootPath,
        padMode: els.mangaPadMode.value,
        deviceId: state.deviceId,
        includeSubfolders: els.mangaIncludeSubfolders.checked,
        renameFolders: els.mangaRenameFolders.checked,
        normalizeNames: els.mangaNormalizeNames.checked,
        selectedFolderPaths: Array.from(state.selectedMangaFolders),
        selectedSubfolderPaths: Array.from(state.selectedMangaSubfolders),
        applyFolderRenames: els.mangaRenameFolders.checked
      })
    });

    closeMangaConfirmModal();
    await runMangaScan(false);

    if (res.errors?.length > 0) {
      showMangaBanner(
        'warn',
        t('manga.doneWithErrors', {
          files: res.renamedFiles,
          folders: res.renamedFolders,
          errors: res.errors.length
        })
      );
    } else {
      showMangaBanner(
        'ok',
        t('manga.doneOk', {
          files: res.renamedFiles,
          folders: res.renamedFolders
        })
      );
    }
  } catch (err) {
    showMangaBanner('err', err.message);
    updateMangaModalSelectionUI();
  }
}

/* PDF to Ordered Images Logic */
function showPdfBanner(kind, message) {
  els.pdfAlertBanner.className = `alert-banner ${kind}`;
  els.pdfAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.pdfAlertBanner.classList.remove('hidden');
}

function hidePdfBanner() {
  els.pdfAlertBanner.classList.add('hidden');
  els.pdfAlertBanner.innerHTML = '';
}

function getReadyPdfItems() {
  if (!state.pdfScanResult) return [];
  return state.pdfScanResult.items.filter((i) => i.status === 'ready');
}

function renderPdfResults() {
  const scan = state.pdfScanResult;
  if (!scan) return;

  els.pdfResultsSection.classList.remove('hidden');
  els.pdfKpiTotal.textContent = scan.summary.totalPdfs;
  els.pdfKpiReady.textContent = scan.summary.readyPdfs;
  els.pdfKpiPages.textContent = scan.summary.totalPages;
  els.pdfKpiErrors.textContent = scan.summary.errorPdfs;

  const readyItems = getReadyPdfItems();
  if (readyItems.length > 0) {
    els.reopenPdfModalBtn.classList.remove('hidden');
    els.reopenPdfCount.textContent = readyItems.length;
  } else {
    els.reopenPdfModalBtn.classList.add('hidden');
  }

  if (scan.items.length === 0) {
    els.pdfTableBody.innerHTML = `<tr><td colspan="4" class="hint-text">${escapeHtml(t('pdf.emptyList'))}</td></tr>`;
    return;
  }

  els.pdfTableBody.innerHTML = scan.items
    .map((item) => {
      const badge =
        item.status === 'ready'
          ? `<span class="status-pill status-ok">${escapeHtml(t('pdf.statusReady'))}</span>`
          : `<span class="status-pill status-err">${escapeHtml(item.error || t('common.error'))}</span>`;

      const outputHtml =
        item.status === 'ready'
          ? `<div class="mono-text">${escapeHtml(item.outputRelativeFolder)}</div>
             <div class="file-sub mono-text">${escapeHtml(item.sampleRange || '')} ${escapeHtml(
               t('pdf.padInfo', { pad: item.pagePadWidth })
             )}</div>`
          : '<span class="hint-text">--</span>';

      return `
        <tr>
          <td>
            <div class="file-name">${escapeHtml(item.fileName)}</div>
            <div class="file-sub mono-text">${escapeHtml(item.relativePath)}</div>
          </td>
          <td class="mono-text">${escapeHtml(
            t('pdf.pagesSize', { pages: item.pageCount, size: formatBytes(item.sizeBytes) })
          )}</td>
          <td>${outputHtml}</td>
          <td>${badge}</td>
        </tr>
      `;
    })
    .join('');
}

function updatePdfModalSelectionUI() {
  const ready = getReadyPdfItems();
  const total = ready.length;
  const selected = state.selectedPdfPaths.size;

  els.pdfSelectedCountLabel.textContent = selected;
  els.pdfTotalTargetLabel.textContent = total;
  els.selectAllPdfTargets.checked = total > 0 && selected === total;
  els.selectAllPdfTargets.indeterminate = selected > 0 && selected < total;

  let selectedPages = 0;
  for (const item of ready) {
    if (state.selectedPdfPaths.has(item.filePath)) selectedPages += item.pageCount;
  }

  els.confirmPdfConvertBtn.disabled = selected === 0;
  els.confirmPdfConvertBtn.textContent = t('pdf.confirmBtnCount', {
    count: selected,
    pages: selectedPages
  });
}

function openPdfConfirmModal() {
  const scan = state.pdfScanResult;
  const ready = getReadyPdfItems();
  if (!scan || ready.length === 0) return;

  state.selectedPdfPaths = new Set(ready.map((i) => i.filePath));
  els.pdfConfirmModalTitle.textContent = t('pdf.modalTitleCount', {
    count: ready.length,
    pages: scan.summary.totalPages
  });
  els.pdfConfirmModalSubtitle.textContent = t('pdf.modalSubtitle', { path: scan.targetPath });
  els.pdfModalSummaryPill.textContent = `${scan.imageFormat.toUpperCase()} • ${els.pdfDpi.value} DPI`;

  els.pdfConfirmList.innerHTML = ready
    .map((item, idx) => {
      const id = `pdf_chk_${idx}`;
      return `
        <label class="incompatible-item" for="${id}">
          <input
            id="${id}"
            type="checkbox"
            class="pdf-item-chk"
            data-filepath="${escapeHtml(item.filePath)}"
            checked
          />
          <div class="incompatible-content">
            <div class="incompatible-title-row">
              <span class="file-name">${escapeHtml(item.fileName)}</span>
              <span class="mono-text">${escapeHtml(
                t('pdf.pagesSize', { pages: item.pageCount, size: formatBytes(item.sizeBytes) })
              )}</span>
            </div>
            <div class="output-preview">→ ${escapeHtml(item.outputRelativeFolder)} / ${escapeHtml(
              item.sampleRange || ''
            )}</div>
          </div>
        </label>
      `;
    })
    .join('');

  els.pdfConfirmList.querySelectorAll('.pdf-item-chk').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const fp = e.target.dataset.filepath;
      if (e.target.checked) state.selectedPdfPaths.add(fp);
      else state.selectedPdfPaths.delete(fp);
      updatePdfModalSelectionUI();
    });
  });

  updatePdfModalSelectionUI();
  els.pdfConfirmModal.classList.remove('hidden');
}

function closePdfConfirmModal() {
  els.pdfConfirmModal.classList.add('hidden');
}

async function runPdfScan() {
  const targetPath = els.pdfPathInput.value.trim();
  if (!targetPath) {
    showPdfBanner('warn', t('pdf.enterPathWarn'));
    return;
  }

  hidePdfBanner();
  els.pdfScanBtn.disabled = true;
  els.pdfScanBtn.textContent = t('pdf.scanningBtn');

  try {
    const result = await apiJson('/api/pdf/scan', {
      method: 'POST',
      body: JSON.stringify({
        targetPath,
        includeSubfolders: els.pdfIncludeSubfolders.checked,
        padMode: els.pdfPadMode.value,
        imageFormat: els.pdfImageFormat.value,
        normalizeNames: els.pdfNormalizeNames.checked,
        outputMode: els.pdfOutputMode.value,
        customOutputDir: els.pdfCustomOutputInput.value.trim()
      })
    });

    state.pdfScanResult = result;
    els.pdfPathInput.value = result.targetPath;
    renderPdfResults();

    if (result.summary.totalPdfs === 0) {
      showPdfBanner('warn', t('pdf.noPdfsWarn'));
    } else if (result.summary.readyPdfs > 0) {
      openPdfConfirmModal();
    } else {
      showPdfBanner('err', t('pdf.allError'));
    }
  } catch (err) {
    showPdfBanner('err', err.message);
  } finally {
    els.pdfScanBtn.disabled = false;
    els.pdfScanBtn.textContent = t('pdf.scanBtn');
  }
}

function renderPdfJobState(job) {
  if (!job) return;
  state.lastPdfJob = job;
  updateDeviceLock();
  if (job.outputFolder) state.activePdfOutputFolder = job.outputFolder;
  els.pdfProgressCard.classList.remove('hidden');

  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));

  els.pdfOverallProgressBar.style.width = `${overall}%`;
  els.pdfOverallProgressLabel.textContent = `${overall}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.pdfCancelJobBtn.classList.toggle('hidden', !isRunning);
  els.pdfCancelJobBtn.disabled = job.status === 'cancelling';
  els.pdfOpenOutputFolderBtn.classList.toggle('hidden', isRunning);

  if (job.status === 'running') {
    const activeIdx = job.items.findIndex((i) => i.status === 'converting');
    const stepNum = activeIdx >= 0 ? activeIdx + 1 : job.completedCount + 1;
    els.pdfJobSummaryText.textContent = t('pdf.jobRunning', {
      step: stepNum,
      total,
      done: job.completedCount
    });
  } else if (job.status === 'cancelling') {
    els.pdfJobSummaryText.textContent = t('pdf.jobCancelling');
  } else if (job.status === 'completed') {
    els.pdfJobSummaryText.textContent = t('pdf.jobCompleted', { done: job.completedCount, total });
    showPdfBanner('ok', t('pdf.jobCompletedBanner', { done: job.completedCount }));
  } else if (job.status === 'cancelled') {
    els.pdfJobSummaryText.textContent = t('pdf.jobCancelled', { done: job.completedCount, total });
    showPdfBanner('warn', t('pdf.jobCancelledBanner'));
  } else {
    els.pdfJobSummaryText.textContent = t('pdf.jobEnded', {
      done: job.completedCount,
      failed: job.failedCount
    });
    showPdfBanner('warn', t('pdf.jobFailedBanner', { failed: job.failedCount }));
  }

  els.pdfJobItemsList.innerHTML = job.items
    .map((item) => {
      let pillClass = 'status-neutral';
      let statusText = t('common.pending');
      if (item.status === 'converting') {
        pillClass = 'status-info';
        statusText = t('pdf.pageProgress', { current: item.currentPage, total: item.pageCount });
      } else if (item.status === 'done') {
        pillClass = 'status-ok';
        statusText = t('pdf.itemDone', {
          pages: item.pageCount,
          size: formatBytes(item.totalBytesWritten || 0)
        });
      } else if (item.status === 'failed') {
        pillClass = 'status-err';
        statusText = t('common.failed');
      } else if (item.status === 'cancelled') {
        pillClass = 'status-warn';
        statusText = t('common.cancelled');
      }

      const pct = item.status === 'done' ? 100 : item.percent || 0;
      return `
        <div class="job-item" data-filepath="${escapeHtml(item.filePath)}">
          <div class="job-item-top">
            <div>
              <div class="file-name">${escapeHtml(item.fileName)}</div>
              <div class="file-sub mono-text">→ ${escapeHtml(item.outputRelativeFolder)}</div>
            </div>
            <span class="status-pill ${pillClass}" data-role="status">${escapeHtml(statusText)}</span>
          </div>
          <div class="job-item-progress-row">
            <div class="progress-bar-track">
              <div class="progress-bar-fill" data-role="bar" style="width: ${pct}%"></div>
            </div>
            <span class="mono-text" data-role="pct">${pct}%</span>
          </div>
          ${item.error ? `<div class="file-sub" style="color:#fca5a5;">${escapeHtml(item.error)}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function updatePdfItemProgressInPlace(job, prog) {
  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));
  els.pdfOverallProgressBar.style.width = `${overall}%`;
  els.pdfOverallProgressLabel.textContent = `${overall}%`;

  const row = Array.from(els.pdfJobItemsList.querySelectorAll('.job-item')).find(
    (el) => el.dataset.filepath === prog.filePath
  );
  if (!row) return;
  const bar = row.querySelector('[data-role="bar"]');
  const pct = row.querySelector('[data-role="pct"]');
  const statusEl = row.querySelector('[data-role="status"]');
  if (bar) bar.style.width = `${prog.percent}%`;
  if (pct) pct.textContent = `${prog.percent}%`;
  if (statusEl) statusEl.textContent = t('pdf.pageProgress', { current: prog.currentPage, total: prog.totalPages });
}

function stopPdfJobListeners() {
  if (state.pdfEventSource) {
    state.pdfEventSource.close();
    state.pdfEventSource = null;
  }
  if (state.pdfPollTimer) {
    clearInterval(state.pdfPollTimer);
    state.pdfPollTimer = null;
  }
}

function subscribeToPdfJob(jobId) {
  stopPdfJobListeners();
  let currentJob = null;

  const es = new EventSource(`/api/pdf/jobs/${encodeURIComponent(jobId)}/events`);
  state.pdfEventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderPdfJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    if (!currentJob) return;
    const item = currentJob.items.find((i) => i.filePath === prog.filePath);
    if (item) {
      item.percent = prog.percent;
      item.currentPage = prog.currentPage;
      updatePdfItemProgressInPlace(currentJob, prog);
    }
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderPdfJobState(currentJob);
    stopPdfJobListeners();
  });

  es.onerror = () => {
    if (!state.pdfPollTimer) {
      state.pdfPollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/pdf/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderPdfJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopPdfJobListeners();
          }
        } catch {
          stopPdfJobListeners();
        }
      }, 1500);
    }
  };
}

async function startPdfConversion() {
  if (!state.pdfScanResult || state.selectedPdfPaths.size === 0) return;

  els.confirmPdfConvertBtn.disabled = true;
  els.confirmPdfConvertBtn.textContent = t('common.initializing');

  try {
    const job = await apiJson('/api/pdf/convert', {
      method: 'POST',
      body: JSON.stringify({
        targetPath: state.pdfScanResult.targetPath,
        filePaths: Array.from(state.selectedPdfPaths),
        includeSubfolders: els.pdfIncludeSubfolders.checked,
        padMode: els.pdfPadMode.value,
        imageFormat: els.pdfImageFormat.value,
        dpi: Number(els.pdfDpi.value),
        normalizeNames: els.pdfNormalizeNames.checked,
        outputMode: els.pdfOutputMode.value,
        customOutputDir: els.pdfCustomOutputInput.value.trim()
      })
    });

    closePdfConfirmModal();
    state.activePdfJobId = job.id;
    renderPdfJobState(job);
    subscribeToPdfJob(job.id);
    els.pdfProgressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showPdfBanner('err', err.message);
    updatePdfModalSelectionUI();
  }
}

/* CBZ / CBR Extractor & X20 Optimizer Logic */
function showComicBanner(kind, message) {
  els.comicAlertBanner.className = `alert-banner ${kind}`;
  els.comicAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.comicAlertBanner.classList.remove('hidden');
}

function hideComicBanner() {
  els.comicAlertBanner.classList.add('hidden');
  els.comicAlertBanner.innerHTML = '';
}

function getReadyComicItems() {
  if (!state.comicScanResult) return [];
  return state.comicScanResult.items.filter((i) => i.status === 'ready');
}

function renderComicResults() {
  const scan = state.comicScanResult;
  if (!scan) return;

  els.comicResultsSection.classList.remove('hidden');
  els.comicKpiTotal.textContent = scan.summary.totalArchives;
  els.comicKpiReady.textContent = scan.summary.readyArchives;
  els.comicKpiImages.textContent = scan.summary.totalImages;
  els.comicKpiErrors.textContent = scan.summary.errorArchives;

  const readyItems = getReadyComicItems();
  if (readyItems.length > 0) {
    els.reopenComicModalBtn.classList.remove('hidden');
    els.reopenComicCount.textContent = readyItems.length;
  } else {
    els.reopenComicModalBtn.classList.add('hidden');
  }

  if (scan.items.length === 0) {
    els.comicTableBody.innerHTML = `<tr><td colspan="4" class="hint-text">${escapeHtml(t('comic.emptyList'))}</td></tr>`;
    return;
  }

  els.comicTableBody.innerHTML = scan.items
    .map((item) => {
      const badge =
        item.status === 'ready'
          ? `<span class="status-pill status-ok">${escapeHtml(t('comic.statusReady'))}</span>`
          : `<span class="status-pill status-err">${escapeHtml(item.error || t('common.error'))}</span>`;

      const outputHtml =
        item.status === 'ready'
          ? `<div class="mono-text">${escapeHtml(item.outputRelativeFolder)}</div>
             <div class="file-sub mono-text">${escapeHtml(item.sampleRange || '')} ${escapeHtml(
               t('pdf.padInfo', { pad: item.pagePadWidth })
             )}</div>`
          : '<span class="hint-text">--</span>';

      return `
        <tr>
          <td>
            <div class="file-name">${escapeHtml(item.fileName)}</div>
            <div class="file-sub mono-text">${escapeHtml(item.relativePath)}</div>
          </td>
          <td class="mono-text">${escapeHtml(
            t('comic.countSize', { images: item.imageCount, size: formatBytes(item.sizeBytes) })
          )}</td>
          <td>${outputHtml}</td>
          <td>${badge}</td>
        </tr>
      `;
    })
    .join('');
}

function updateComicModalSelectionUI() {
  const ready = getReadyComicItems();
  const total = ready.length;
  const selected = state.selectedComicPaths.size;

  els.comicSelectedCountLabel.textContent = selected;
  els.comicTotalTargetLabel.textContent = total;
  els.selectAllComicTargets.checked = total > 0 && selected === total;
  els.selectAllComicTargets.indeterminate = selected > 0 && selected < total;

  let selectedImages = 0;
  for (const item of ready) {
    if (state.selectedComicPaths.has(item.filePath)) selectedImages += item.imageCount;
  }

  els.confirmComicConvertBtn.disabled = selected === 0;
  els.confirmComicConvertBtn.textContent = t('comic.confirmBtnCount', {
    count: selected,
    images: selectedImages
  });
}

function openComicConfirmModal() {
  const scan = state.comicScanResult;
  const ready = getReadyComicItems();
  if (!scan || ready.length === 0) return;

  state.selectedComicPaths = new Set(ready.map((i) => i.filePath));
  els.comicConfirmModalTitle.textContent = t('comic.modalTitleCount', {
    count: ready.length,
    images: scan.summary.totalImages
  });
  els.comicConfirmModalSubtitle.textContent = t('comic.modalSubtitle', { path: scan.targetPath });
  const optLabel =
    scan.optimizeMode === 'none'
      ? 'RAW'
      : `${scan.optimizeMode.toUpperCase()} • ${scan.imageFormat.toUpperCase()} ${scan.jpegQuality}%`;
  const splitLabel = scan.splitDoublePages ? ` • SPLIT ${scan.splitDirection.toUpperCase()}` : '';
  els.comicModalSummaryPill.textContent = `${optLabel}${splitLabel}`;

  els.comicConfirmList.innerHTML = ready
    .map((item, idx) => {
      const id = `comic_chk_${idx}`;
      return `
        <label class="incompatible-item" for="${id}">
          <input
            id="${id}"
            type="checkbox"
            class="comic-item-chk"
            data-filepath="${escapeHtml(item.filePath)}"
            checked
          />
          <div class="incompatible-content">
            <div class="incompatible-title-row">
              <span class="file-name">${escapeHtml(item.fileName)}</span>
              <span class="mono-text">${escapeHtml(
                t('comic.countSize', { images: item.imageCount, size: formatBytes(item.sizeBytes) })
              )}</span>
            </div>
            <div class="output-preview">→ ${escapeHtml(item.outputRelativeFolder)} / ${escapeHtml(
              item.sampleRange || ''
            )}</div>
          </div>
        </label>
      `;
    })
    .join('');

  els.comicConfirmList.querySelectorAll('.comic-item-chk').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const fp = e.target.dataset.filepath;
      if (e.target.checked) state.selectedComicPaths.add(fp);
      else state.selectedComicPaths.delete(fp);
      updateComicModalSelectionUI();
    });
  });

  updateComicModalSelectionUI();
  els.comicConfirmModal.classList.remove('hidden');
}

function closeComicConfirmModal() {
  els.comicConfirmModal.classList.add('hidden');
}

async function runComicScan() {
  const targetPath = els.comicPathInput.value.trim();
  if (!targetPath) {
    showComicBanner('warn', t('comic.enterPathWarn'));
    return;
  }

  hideComicBanner();
  els.comicScanBtn.disabled = true;
  els.comicScanBtn.textContent = t('comic.scanningBtn');

  try {
    const result = await apiJson('/api/comic/scan', {
      method: 'POST',
      body: JSON.stringify({
        targetPath,
        includeSubfolders: els.comicIncludeSubfolders.checked,
        padMode: els.comicPadMode.value,
        imageFormat: els.comicImageFormat.value,
        optimizeMode: els.comicOptimizeMode.value,
        deviceId: state.deviceId,
        splitDoublePages: els.comicSplitDoublePages.checked,
        splitDirection: els.comicSplitDirection.value,
        jpegQuality: 80,
        normalizeNames: els.comicNormalizeNames.checked,
        outputMode: els.comicOutputMode.value,
        customOutputDir: els.comicCustomOutputInput.value.trim()
      })
    });

    state.comicScanResult = result;
    els.comicPathInput.value = result.targetPath;
    renderComicResults();

    if (result.summary.totalArchives === 0) {
      showComicBanner('warn', t('comic.noArchivesWarn'));
    } else if (result.summary.readyArchives > 0) {
      openComicConfirmModal();
    } else {
      showComicBanner('err', t('comic.allError'));
    }
  } catch (err) {
    showComicBanner('err', err.message);
  } finally {
    els.comicScanBtn.disabled = false;
    els.comicScanBtn.textContent = t('comic.scanBtn');
  }
}

function renderComicJobState(job) {
  if (!job) return;
  state.lastComicJob = job;
  updateDeviceLock();
  if (job.outputFolder) state.activeComicOutputFolder = job.outputFolder;
  els.comicProgressCard.classList.remove('hidden');

  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));

  els.comicOverallProgressBar.style.width = `${overall}%`;
  els.comicOverallProgressLabel.textContent = `${overall}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.comicCancelJobBtn.classList.toggle('hidden', !isRunning);
  els.comicCancelJobBtn.disabled = job.status === 'cancelling';
  els.comicOpenOutputFolderBtn.classList.toggle('hidden', isRunning);

  if (job.status === 'running') {
    const activeIdx = job.items.findIndex((i) => i.status === 'converting');
    const stepNum = activeIdx >= 0 ? activeIdx + 1 : job.completedCount + 1;
    els.comicJobSummaryText.textContent = t('comic.jobRunning', {
      step: stepNum,
      total,
      done: job.completedCount
    });
  } else if (job.status === 'cancelling') {
    els.comicJobSummaryText.textContent = t('comic.jobCancelling');
  } else if (job.status === 'completed') {
    els.comicJobSummaryText.textContent = t('comic.jobCompleted', { done: job.completedCount, total });
    showComicBanner('ok', t('comic.jobCompletedBanner', { done: job.completedCount }));
  } else if (job.status === 'cancelled') {
    els.comicJobSummaryText.textContent = t('comic.jobCancelled', { done: job.completedCount, total });
    showComicBanner('warn', t('comic.jobCancelledBanner'));
  } else {
    els.comicJobSummaryText.textContent = t('comic.jobEnded', {
      done: job.completedCount,
      failed: job.failedCount
    });
    showComicBanner('warn', t('comic.jobFailedBanner', { failed: job.failedCount }));
  }

  els.comicJobItemsList.innerHTML = job.items
    .map((item) => {
      let pillClass = 'status-neutral';
      let statusText = t('common.pending');
      if (item.status === 'converting') {
        pillClass = 'status-info';
        statusText = t('comic.itemProgress', {
          current: item.currentImage,
          total: item.imageCount,
          out: item.outputPages || 0
        });
      } else if (item.status === 'done') {
        pillClass = 'status-ok';
        statusText = t('comic.itemDone', {
          pages: item.outputPages || item.imageCount,
          size: formatBytes(item.totalBytesWritten || 0)
        });
      } else if (item.status === 'failed') {
        pillClass = 'status-err';
        statusText = t('common.failed');
      } else if (item.status === 'cancelled') {
        pillClass = 'status-warn';
        statusText = t('common.cancelled');
      }

      const pct = item.status === 'done' ? 100 : item.percent || 0;
      return `
        <div class="job-item" data-filepath="${escapeHtml(item.filePath)}">
          <div class="job-item-top">
            <div>
              <div class="file-name">${escapeHtml(item.fileName)}</div>
              <div class="file-sub mono-text">→ ${escapeHtml(item.outputRelativeFolder)}</div>
            </div>
            <span class="status-pill ${pillClass}" data-role="status">${escapeHtml(statusText)}</span>
          </div>
          <div class="job-item-progress-row">
            <div class="progress-bar-track">
              <div class="progress-bar-fill" data-role="bar" style="width: ${pct}%"></div>
            </div>
            <span class="mono-text" data-role="pct">${pct}%</span>
          </div>
          ${item.error ? `<div class="file-sub" style="color:#fca5a5;">${escapeHtml(item.error)}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function updateComicItemProgressInPlace(job, prog) {
  const total = job.total || 1;
  const sumPercent = job.items.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'converting') return acc + (item.percent || 0);
    return acc;
  }, 0);
  const overall = Math.min(100, Math.round(sumPercent / total));
  els.comicOverallProgressBar.style.width = `${overall}%`;
  els.comicOverallProgressLabel.textContent = `${overall}%`;

  const row = Array.from(els.comicJobItemsList.querySelectorAll('.job-item')).find(
    (el) => el.dataset.filepath === prog.filePath
  );
  if (!row) return;
  const bar = row.querySelector('[data-role="bar"]');
  const pct = row.querySelector('[data-role="pct"]');
  const statusEl = row.querySelector('[data-role="status"]');
  if (bar) bar.style.width = `${prog.percent}%`;
  if (pct) pct.textContent = `${prog.percent}%`;
  if (statusEl) {
    statusEl.textContent = t('comic.itemProgress', {
      current: prog.currentImage,
      total: prog.totalImages,
      out: prog.outputPages || 0
    });
  }
}

function stopComicJobListeners() {
  if (state.comicEventSource) {
    state.comicEventSource.close();
    state.comicEventSource = null;
  }
  if (state.comicPollTimer) {
    clearInterval(state.comicPollTimer);
    state.comicPollTimer = null;
  }
}

function subscribeToComicJob(jobId) {
  stopComicJobListeners();
  let currentJob = null;

  const es = new EventSource(`/api/comic/jobs/${encodeURIComponent(jobId)}/events`);
  state.comicEventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderComicJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    if (!currentJob) return;
    const item = currentJob.items.find((i) => i.filePath === prog.filePath);
    if (item) {
      item.percent = prog.percent;
      item.currentImage = prog.currentImage;
      item.outputPages = prog.outputPages;
      updateComicItemProgressInPlace(currentJob, prog);
    }
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderComicJobState(currentJob);
    stopComicJobListeners();
  });

  es.onerror = () => {
    if (!state.comicPollTimer) {
      state.comicPollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/comic/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderComicJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopComicJobListeners();
          }
        } catch {
          stopComicJobListeners();
        }
      }, 1500);
    }
  };
}

async function startComicConversion() {
  if (!state.comicScanResult || state.selectedComicPaths.size === 0) return;

  els.confirmComicConvertBtn.disabled = true;
  els.confirmComicConvertBtn.textContent = t('common.initializing');

  try {
    const job = await apiJson('/api/comic/convert', {
      method: 'POST',
      body: JSON.stringify({
        targetPath: state.comicScanResult.targetPath,
        filePaths: Array.from(state.selectedComicPaths),
        includeSubfolders: els.comicIncludeSubfolders.checked,
        padMode: els.comicPadMode.value,
        imageFormat: els.comicImageFormat.value,
        optimizeMode: els.comicOptimizeMode.value,
        deviceId: state.deviceId,
        splitDoublePages: els.comicSplitDoublePages.checked,
        splitDirection: els.comicSplitDirection.value,
        jpegQuality: 80,
        normalizeNames: els.comicNormalizeNames.checked,
        outputMode: els.comicOutputMode.value,
        customOutputDir: els.comicCustomOutputInput.value.trim()
      })
    });

    closeComicConfirmModal();
    state.activeComicJobId = job.id;
    renderComicJobState(job);
    subscribeToComicJob(job.id);
    els.comicProgressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showComicBanner('err', err.message);
    updateComicModalSelectionUI();
  }
}

/* Social Media Batch Downloader (IG / FB / X) */
function showSocialBanner(kind, message) {
  els.socialAlertBanner.className = `alert-banner ${kind}`;
  els.socialAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.socialAlertBanner.classList.remove('hidden');
}

function hideSocialBanner() {
  els.socialAlertBanner.classList.add('hidden');
  els.socialAlertBanner.innerHTML = '';
}

function renderSocialJobState(job) {
  if (!job) return;
  state.lastSocialJob = job;
  if (job.outputFolder) state.activeSocialOutputFolder = job.outputFolder;
  els.socialProgressCard.classList.remove('hidden');

  const total = job.total || 1;
  const doneCount = job.items.filter((i) => i.status === 'done' || i.status === 'failed' || i.status === 'cancelled').length;
  const overall = Math.min(100, Math.round((doneCount / total) * 100));

  els.socialOverallProgressBar.style.width = `${overall}%`;
  els.socialOverallProgressLabel.textContent = `${overall}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.socialCancelJobBtn.classList.toggle('hidden', !isRunning);
  els.socialCancelJobBtn.disabled = job.status === 'cancelling';
  els.socialOpenOutputFolderBtn.classList.toggle('hidden', isRunning);

  if (job.status === 'running') {
    const activeIdx = job.items.findIndex((i) => i.status === 'downloading');
    const stepNum = activeIdx >= 0 ? activeIdx + 1 : job.completedCount + 1;
    els.socialJobSummaryText.textContent = t('social.jobRunning', {
      step: stepNum,
      total,
      done: job.completedCount
    });
  } else if (job.status === 'cancelling') {
    els.socialJobSummaryText.textContent = t('social.jobCancelling');
  } else if (job.status === 'completed') {
    els.socialJobSummaryText.textContent = t('social.jobCompleted', { done: job.completedCount, total });
    showSocialBanner('ok', t('social.jobCompletedBanner', { done: job.completedCount }));
  } else if (job.status === 'cancelled') {
    els.socialJobSummaryText.textContent = t('social.jobCancelled', { done: job.completedCount, total });
    showSocialBanner('warn', t('social.jobCancelledBanner'));
  } else {
    els.socialJobSummaryText.textContent = t('social.jobEnded', {
      done: job.completedCount,
      failed: job.failedCount
    });
    showSocialBanner('warn', t('social.jobFailedBanner', { failed: job.failedCount }));
  }
  if (!isRunning && typeof loadFailedDownloads === 'function') void loadFailedDownloads();

  els.socialJobItemsList.innerHTML = job.items
    .map((item) => {
      let pillClass = 'status-neutral';
      let statusText = t('common.pending');
      if (item.status === 'downloading') {
        pillClass = 'status-info';
        statusText = t('social.itemDownloading', { count: item.downloadedCount || 0 });
      } else if (item.status === 'done') {
        pillClass = 'status-ok';
        statusText = t('social.itemDone', { count: item.downloadedCount || 0 });
      } else if (item.status === 'failed') {
        pillClass = 'status-err';
        statusText = t('common.failed');
      } else if (item.status === 'cancelled') {
        pillClass = 'status-warn';
        statusText = t('common.cancelled');
      }

      const pct = item.status === 'done' ? 100 : item.status === 'downloading' ? 50 : 0;
      return `
        <div class="job-item" data-url="${escapeHtml(item.url)}">
          <div class="job-item-top">
            <div>
              <div class="file-name">[${escapeHtml(item.platform.toUpperCase())}] ${escapeHtml(item.url)}</div>
              ${item.lastMessage ? `<div class="file-sub mono-text" data-role="msg">${escapeHtml(item.lastMessage)}</div>` : '<div class="file-sub mono-text" data-role="msg"></div>'}
            </div>
            <span class="status-pill ${pillClass}" data-role="status">${escapeHtml(statusText)}</span>
          </div>
          <div class="job-item-progress-row">
            <div class="progress-bar-track">
              <div class="progress-bar-fill" data-role="bar" style="width: ${pct}%"></div>
            </div>
          </div>
          ${item.error ? `<div class="file-sub" style="color:#fca5a5;">${escapeHtml(item.error)}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function updateSocialItemProgressInPlace(prog) {
  const row = Array.from(els.socialJobItemsList.querySelectorAll('.job-item')).find(
    (el) => el.dataset.url === prog.url
  );
  if (!row) return;
  const statusEl = row.querySelector('[data-role="status"]');
  const msgEl = row.querySelector('[data-role="msg"]');
  if (statusEl) {
    statusEl.textContent = t('social.itemDownloading', { count: prog.downloadedCount || 0 });
  }
  if (msgEl && prog.lastMessage) {
    msgEl.textContent = prog.lastMessage;
  }
}

function stopSocialJobListeners() {
  if (state.socialEventSource) {
    state.socialEventSource.close();
    state.socialEventSource = null;
  }
  if (state.socialPollTimer) {
    clearInterval(state.socialPollTimer);
    state.socialPollTimer = null;
  }
}

function subscribeToSocialJob(jobId) {
  stopSocialJobListeners();
  let currentJob = null;

  const es = new EventSource(`/api/social/jobs/${encodeURIComponent(jobId)}/events`);
  state.socialEventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderSocialJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    updateSocialItemProgressInPlace(prog);
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderSocialJobState(currentJob);
    stopSocialJobListeners();
  });

  es.onerror = () => {
    if (!state.socialPollTimer) {
      state.socialPollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/social/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderSocialJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopSocialJobListeners();
          }
        } catch {
          stopSocialJobListeners();
        }
      }, 1500);
    }
  };
}

async function startSocialDownload() {
  const urlsText = els.socialUrlsInput.value.trim();
  const outputDir = els.socialOutputInput.value.trim();
  if (!urlsText) {
    showSocialBanner('warn', t('social.enterUrlsWarn'));
    return;
  }
  if (!outputDir) {
    showSocialBanner('warn', t('social.enterOutputWarn'));
    return;
  }

  hideSocialBanner();
  els.socialDownloadBtn.disabled = true;
  els.socialDownloadBtn.textContent = t('social.startingBtn');

  try {
    const job = await apiJson('/api/social/download', {
      method: 'POST',
      body: JSON.stringify({
        urlsText,
        proxyEnabled: document.getElementById('downloadProxyEnabled').checked,
        proxyUrl: document.getElementById('downloadProxyUrl').value.trim(),
        deviceId: state.deviceId,
        outputDir,
        mediaType: els.socialMediaType.value,
        audioFormat: els.socialAudioFormat ? els.socialAudioFormat.value : 'mp3',
        convertForX20: els.socialConvertForX20.checked,
        telegramUseAccount: document.getElementById('telegramUseAccount').checked,
        maxItems: Number(els.socialMaxItems.value),
        concurrency: Number(els.socialConcurrency?.value) || 3,
        cookieMode: els.socialCookieMode.value,
        cookieBrowser: els.socialCookieBrowser.value,
        cookieFile: els.socialCookieFileInput.value.trim(),
        cookieText: els.socialCookiePasteInput.value.trim(),
        skipDuplicates: document.getElementById('socialSkipDuplicates')?.checked !== false
      })
    });

    state.activeSocialJobId = job.id;
    renderSocialJobState(job);
    subscribeToSocialJob(job.id);
    els.socialProgressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showSocialBanner('err', err.message);
  } finally {
    els.socialDownloadBtn.disabled = false;
    els.socialDownloadBtn.textContent = t('social.downloadBtn');
  }
}

/* Duplicate Image & Video Finder */
function showDupBanner(kind, message) {
  els.dupAlertBanner.className = `alert-banner ${kind}`;
  els.dupAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.dupAlertBanner.classList.remove('hidden');
}

function hideDupBanner() {
  els.dupAlertBanner.classList.add('hidden');
  els.dupAlertBanner.innerHTML = '';
}

function updateDupDeleteButton() {
  const count = state.selectedDupPaths.size;
  els.dupDeleteSelectedBtn.disabled = count === 0;
  els.dupDeleteSelectedBtn.textContent = t('dup.deleteSelectedBtn', { count });
}

function selectExtraDuplicateCopies() {
  state.selectedDupPaths.clear();
  if (!state.dupScanResult) return;
  for (const group of state.dupScanResult.groups) {
    for (const file of group.files) {
      if (!file.suggestedKeep) {
        state.selectedDupPaths.add(file.filePath);
      }
    }
  }
  els.dupGroupsList.querySelectorAll('.dup-file-chk').forEach((chk) => {
    chk.checked = state.selectedDupPaths.has(chk.dataset.filepath);
  });
  updateDupDeleteButton();
}

function renderDuplicateResults() {
  const scan = state.dupScanResult;
  if (!scan) return;

  els.dupResultsSection.classList.remove('hidden');
  els.dupKpiScanned.textContent = scan.summary.totalScannedFiles;
  els.dupKpiGroups.textContent = scan.summary.duplicateGroups;
  els.dupKpiExtra.textContent = scan.summary.duplicateFiles;
  els.dupKpiReclaimable.textContent = formatBytes(scan.summary.reclaimableBytes);

  if (scan.groups.length === 0) {
    els.dupGroupsList.innerHTML = `<div class="hint-text">${escapeHtml(
      t('dup.noDuplicatesOk', { total: scan.summary.totalScannedFiles })
    )}</div>`;
    updateDupDeleteButton();
    return;
  }

  els.dupGroupsList.innerHTML = scan.groups
    .map((group) => {
      const kindLabel = group.kind === 'image' ? t('dup.kindImage') : t('dup.kindVideo');
      const headerText = t('dup.groupHeader', {
        kind: kindLabel,
        size: formatBytes(group.sizeBytes),
        count: group.files.length,
        waste: formatBytes(group.wasteBytes)
      });

      const filesHtml = group.files
        .map((file) => {
          const checked = state.selectedDupPaths.has(file.filePath) ? 'checked' : '';
          const thumbHtml =
            file.kind === 'image'
              ? `<img class="dup-thumb" src="/api/duplicates/preview?path=${encodeURIComponent(
                  file.filePath
                )}" alt="${escapeHtml(file.fileName)}" loading="lazy" />`
              : `<div class="dup-video-icon">VIDEO</div>`;

          const roleBadge = file.suggestedKeep
            ? `<span class="status-pill status-ok">${escapeHtml(t('dup.keepSuggested'))}</span>`
            : `<span class="status-pill status-warn">${escapeHtml(t('dup.duplicateCopy'))}</span>`;

          return `
            <div class="dup-file-row">
              <input
                type="checkbox"
                class="dup-file-chk"
                data-filepath="${escapeHtml(file.filePath)}"
                ${checked}
              />
              ${thumbHtml}
              <div class="dup-file-info">
                <div class="file-name">${escapeHtml(file.fileName)}</div>
                <div class="dup-file-path mono-text">${escapeHtml(t('dup.pathLabel'))} ${escapeHtml(file.filePath)}</div>
              </div>
              ${roleBadge}
              <button
                type="button"
                class="btn btn-secondary btn-sm dup-open-dir-btn"
                data-dirpath="${escapeHtml(file.dirPath)}"
              >${escapeHtml(t('dup.openContainingFolder'))}</button>
            </div>
          `;
        })
        .join('');

      return `
        <div class="manga-group-card">
          <div class="manga-group-top">
            <div class="file-name">${escapeHtml(headerText)}</div>
            <span class="mono-pill">SHA256: ${escapeHtml(group.shortHash)}</span>
          </div>
          ${filesHtml}
        </div>
      `;
    })
    .join('');

  els.dupGroupsList.querySelectorAll('.dup-file-chk').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const fp = e.target.dataset.filepath;
      if (e.target.checked) state.selectedDupPaths.add(fp);
      else state.selectedDupPaths.delete(fp);
      updateDupDeleteButton();
    });
  });

  els.dupGroupsList.querySelectorAll('.dup-open-dir-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiJson('/api/open-folder', {
          method: 'POST',
          body: JSON.stringify({ folderPath: btn.dataset.dirpath })
        });
      } catch (err) {
        showDupBanner('err', err.message);
      }
    });
  });

  updateDupDeleteButton();
}

async function runDuplicateScan(autoSelectExtras = true) {
  const rootPath = els.dupFolderInput.value.trim();
  if (!rootPath) {
    showDupBanner('warn', t('dup.enterFolderWarn'));
    return;
  }

  hideDupBanner();
  els.dupScanBtn.disabled = true;
  els.dupScanBtn.textContent = t('dup.scanningBtn');

  try {
    const result = await apiJson('/api/duplicates/scan', {
      method: 'POST',
      body: JSON.stringify({
        rootPath,
        mediaFilter: els.dupMediaFilter.value,
        includeSubfolders: els.dupIncludeSubfolders.checked
      })
    });

    state.dupScanResult = result;
    els.dupFolderInput.value = result.rootDir;
    if (autoSelectExtras) {
      selectExtraDuplicateCopies();
    } else {
      state.selectedDupPaths.clear();
    }
    renderDuplicateResults();

    if (result.summary.duplicateGroups === 0) {
      showDupBanner('ok', t('dup.noDuplicatesOk', { total: result.summary.totalScannedFiles }));
    } else {
      showDupBanner(
        'warn',
        t('dup.foundWarn', {
          groups: result.summary.duplicateGroups,
          extra: result.summary.duplicateFiles,
          size: formatBytes(result.summary.reclaimableBytes)
        })
      );
    }
  } catch (err) {
    showDupBanner('err', err.message);
  } finally {
    els.dupScanBtn.disabled = false;
    els.dupScanBtn.textContent = t('dup.scanBtn');
  }
}

async function deleteSelectedDuplicates() {
  if (!state.dupScanResult || state.selectedDupPaths.size === 0) return;

  const selectedList = Array.from(state.selectedDupPaths);
  let totalSelectedBytes = 0;
  for (const g of state.dupScanResult.groups) {
    for (const f of g.files) {
      if (state.selectedDupPaths.has(f.filePath)) totalSelectedBytes += f.sizeBytes;
    }
  }

  const confirmed = window.confirm(
    t('dup.confirmDeletePrompt', {
      count: selectedList.length,
      size: formatBytes(totalSelectedBytes)
    })
  );
  if (!confirmed) return;

  els.dupDeleteSelectedBtn.disabled = true;
  els.dupDeleteSelectedBtn.textContent = t('dup.deletingBtn');

  try {
    const res = await apiJson('/api/duplicates/delete', {
      method: 'POST',
      body: JSON.stringify({
        rootPath: state.dupScanResult.rootDir,
        filePaths: selectedList
      })
    });

    await runDuplicateScan(true);

    if (res.errors?.length > 0) {
      showDupBanner(
        'warn',
        t('dup.deleteWithErrors', {
          count: res.deletedCount,
          size: formatBytes(res.freedBytes),
          errors: res.errors.length
        })
      );
    } else {
      showDupBanner(
        'ok',
        t('dup.deleteDoneOk', {
          count: res.deletedCount,
          size: formatBytes(res.freedBytes)
        })
      );
    }
  } catch (err) {
    showDupBanner('err', err.message);
    updateDupDeleteButton();
  }
}

/* Hidden Vault Tab (R34 / Pawchive) */
function setVaultUnlocked(unlocked, switchToIt = false) {
  state.vaultUnlocked = Boolean(unlocked);
  els.vaultTabBtn.classList.toggle('hidden', !state.vaultUnlocked);
  if (state.vaultUnlocked && switchToIt) {
    switchAppTab('vault');
  } else if (!state.vaultUnlocked && state.activeAppTab === 'vault') {
    switchAppTab('video');
  }
}

function showVaultBanner(kind, message) {
  els.vaultAlertBanner.className = `alert-banner ${kind}`;
  els.vaultAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.vaultAlertBanner.classList.remove('hidden');
}

function hideVaultBanner() {
  els.vaultAlertBanner.classList.add('hidden');
  els.vaultAlertBanner.innerHTML = '';
}

function renderVaultJobState(job) {
  if (!job) return;
  state.lastVaultJob = job;
  if (job.outputFolder) state.activeVaultOutputFolder = job.outputFolder;
  els.vaultProgressCard.classList.remove('hidden');

  const total = job.total || 1;
  const doneCount = job.items.filter(
    (i) => i.status === 'done' || i.status === 'failed' || i.status === 'cancelled'
  ).length;
  const overall = Math.min(100, Math.round((doneCount / total) * 100));

  els.vaultOverallProgressBar.style.width = `${overall}%`;
  els.vaultOverallProgressLabel.textContent = `${overall}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.vaultCancelJobBtn.classList.toggle('hidden', !isRunning);
  els.vaultCancelJobBtn.disabled = job.status === 'cancelling';
  els.vaultOpenOutputFolderBtn.classList.toggle('hidden', isRunning);

  if (job.status === 'running') {
    const activeIdx = job.items.findIndex((i) => i.status === 'downloading');
    const stepNum = activeIdx >= 0 ? activeIdx + 1 : job.completedCount + 1;
    els.vaultJobSummaryText.textContent = t('social.jobRunning', {
      step: stepNum,
      total,
      done: job.completedCount
    });
  } else if (job.status === 'cancelling') {
    els.vaultJobSummaryText.textContent = t('social.jobCancelling');
  } else if (job.status === 'completed') {
    els.vaultJobSummaryText.textContent = t('social.jobCompleted', { done: job.completedCount, total });
    showVaultBanner('ok', t('vault.jobCompletedBanner', { done: job.completedCount }));
  } else if (job.status === 'cancelled') {
    els.vaultJobSummaryText.textContent = t('social.jobCancelled', { done: job.completedCount, total });
    showVaultBanner('warn', t('social.jobCancelledBanner'));
  } else {
    els.vaultJobSummaryText.textContent = t('social.jobEnded', {
      done: job.completedCount,
      failed: job.failedCount
    });
    showVaultBanner('warn', t('social.jobFailedBanner', { failed: job.failedCount }));
  }
  if (!isRunning && typeof loadFailedDownloads === 'function') void loadFailedDownloads();

  els.vaultJobItemsList.innerHTML = job.items
    .map((item) => {
      let pillClass = 'status-neutral';
      let statusText = t('common.pending');
      if (item.status === 'downloading') {
        pillClass = 'status-info';
        statusText = t('social.itemDownloading', { count: item.downloadedCount || 0 });
      } else if (item.status === 'done') {
        pillClass = 'status-ok';
        statusText = t('social.itemDone', { count: item.downloadedCount || 0 });
      } else if (item.status === 'failed') {
        pillClass = 'status-err';
        statusText = t('common.failed');
      } else if (item.status === 'cancelled') {
        pillClass = 'status-warn';
        statusText = t('common.cancelled');
      }

      const pct = item.status === 'done' ? 100 : item.status === 'downloading' ? 50 : 0;
      return `
        <div class="job-item" data-url="${escapeHtml(item.url)}">
          <div class="job-item-top">
            <div>
              <div class="file-name">[${escapeHtml(item.platform.toUpperCase())}] ${escapeHtml(item.url)}</div>
              <div class="file-sub mono-text" data-role="msg">${escapeHtml(item.lastMessage || '')}</div>
            </div>
            <span class="status-pill ${pillClass}" data-role="status">${escapeHtml(statusText)}</span>
          </div>
          <div class="job-item-progress-row">
            <div class="progress-bar-track">
              <div class="progress-bar-fill" data-role="bar" style="width: ${pct}%"></div>
            </div>
          </div>
          ${item.error ? `<div class="file-sub" style="color:#fca5a5;">${escapeHtml(item.error)}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function updateVaultItemProgressInPlace(prog) {
  const row = Array.from(els.vaultJobItemsList.querySelectorAll('.job-item')).find(
    (el) => el.dataset.url === prog.url
  );
  if (!row) return;
  const statusEl = row.querySelector('[data-role="status"]');
  const msgEl = row.querySelector('[data-role="msg"]');
  if (statusEl) {
    statusEl.textContent = t('social.itemDownloading', { count: prog.downloadedCount || 0 });
  }
  if (msgEl && prog.lastMessage) {
    msgEl.textContent = prog.lastMessage;
  }
}

function stopVaultJobListeners() {
  if (state.vaultEventSource) {
    state.vaultEventSource.close();
    state.vaultEventSource = null;
  }
  if (state.vaultPollTimer) {
    clearInterval(state.vaultPollTimer);
    state.vaultPollTimer = null;
  }
}

function subscribeToVaultJob(jobId) {
  stopVaultJobListeners();
  let currentJob = null;

  const es = new EventSource(`/api/vault/jobs/${encodeURIComponent(jobId)}/events`);
  state.vaultEventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderVaultJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    updateVaultItemProgressInPlace(prog);
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderVaultJobState(currentJob);
    stopVaultJobListeners();
  });

  es.onerror = () => {
    if (!state.vaultPollTimer) {
      state.vaultPollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/vault/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderVaultJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopVaultJobListeners();
          }
        } catch {
          stopVaultJobListeners();
        }
      }, 1500);
    }
  };
}

async function startVaultDownload() {
  const urlsText = els.vaultUrlsInput.value.trim();
  const outputDir = els.vaultOutputInput.value.trim();
  if (!urlsText) {
    showVaultBanner('warn', t('vault.enterUrlsWarn'));
    return;
  }
  if (!outputDir) {
    showVaultBanner('warn', t('social.enterOutputWarn'));
    return;
  }

  hideVaultBanner();
  els.vaultDownloadBtn.disabled = true;
  els.vaultDownloadBtn.textContent = t('social.startingBtn');

  try {
    const job = await apiJson('/api/vault/download', {
      method: 'POST',
      body: JSON.stringify({
        urlsText,
        proxyEnabled: document.getElementById('downloadProxyEnabled').checked,
        proxyUrl: document.getElementById('downloadProxyUrl').value.trim(),
        deviceId: state.deviceId,
        outputDir,
        mediaType: els.vaultMediaType.value,
        maxItems: Number(els.vaultMaxItems.value),
        concurrency: Number(els.vaultConcurrency?.value) || 3,
        cookieMode: els.vaultCookieMode.value,
        cookieBrowser: els.vaultCookieBrowser.value,
        cookieFile: els.vaultCookieFileInput.value.trim(),
        cookieText: els.vaultCookiePasteInput.value.trim(),
        skipDuplicates: document.getElementById('vaultSkipDuplicates')?.checked !== false
      })
    });

    state.activeVaultJobId = job.id;
    renderVaultJobState(job);
    subscribeToVaultJob(job.id);
    els.vaultProgressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showVaultBanner('err', err.message);
  } finally {
    els.vaultDownloadBtn.disabled = false;
    els.vaultDownloadBtn.textContent = t('vault.downloadBtn');
  }
}

/* Google Drive Sync (rclone) */
function showGdriveBanner(kind, message) {
  els.gdriveAlertBanner.className = `alert-banner ${kind}`;
  els.gdriveAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.gdriveAlertBanner.classList.remove('hidden');
}

function hideGdriveBanner() {
  els.gdriveAlertBanner.classList.add('hidden');
  els.gdriveAlertBanner.innerHTML = '';
}

function getSuggestedFolderForGdrive() {
  switch (state.activeAppTab) {
    case 'video':
      return state.activeJobOutputFolder || els.folderInput.value.trim();
    case 'manga':
      return state.mangaScanResult?.rootPath || els.mangaFolderInput.value.trim();
    case 'pdf':
      return state.activePdfOutputFolder || state.pdfScanResult?.outputRoot || els.pdfPathInput.value.trim();
    case 'comic':
      return state.activeComicOutputFolder || state.comicScanResult?.outputRoot || els.comicPathInput.value.trim();
    case 'social':
      return state.activeSocialOutputFolder || els.socialOutputInput.value.trim();
    case 'duplicates':
      return state.dupScanResult?.rootDir || els.dupFolderInput.value.trim();
    case 'vault':
      return state.activeVaultOutputFolder || els.vaultOutputInput.value.trim();
    default:
      return '';
  }
}

function setGdriveSyncType(syncType) {
  state.gdriveSyncType = syncType === 'drive_to_drive' ? 'drive_to_drive' : 'local_to_drive';
  els.gdriveSyncTypeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.gdriveSyncType === state.gdriveSyncType);
  });
  const isD2d = state.gdriveSyncType === 'drive_to_drive';
  els.gdriveLocalSourceWrap.classList.toggle('hidden', isD2d);
  els.gdriveRemoteSourceWrap.classList.toggle('hidden', !isD2d);
  els.gdriveD2dOptionsWrap.classList.toggle('hidden', !isD2d);
  hideGdriveBanner();
  if (isD2d && els.gdriveRemoteSelect.options.length === 1 && els.gdriveRemoteSelect.options[0].value) {
    showGdriveBanner('warn', t('gdrive.needSecondAccountHint'));
  }
}

function populateGdriveRemoteSelect(selectEl, remotes, preferredIndex = 0) {
  if (!selectEl) return;
  const previous = selectEl.value;
  selectEl.innerHTML = '';
  if (!remotes || remotes.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '--';
    selectEl.appendChild(opt);
    return;
  }
  for (const remote of remotes) {
    const opt = document.createElement('option');
    opt.value = remote;
    opt.textContent = `${remote}:`;
    selectEl.appendChild(opt);
  }
  if (previous && remotes.includes(previous)) {
    selectEl.value = previous;
  } else if (remotes[preferredIndex]) {
    selectEl.value = remotes[preferredIndex];
  }
}

async function refreshGdriveRemotes() {
  try {
    const data = await apiJson('/api/gdrive/remotes');
    if (!data.available) {
      populateGdriveRemoteSelect(els.gdriveSourceRemoteSelect, []);
      populateGdriveRemoteSelect(els.gdriveRemoteSelect, []);
      showGdriveBanner('warn', t('gdrive.rcloneMissing'));
      els.gdriveStartBtn.disabled = true;
      els.gdriveConnectBtn.disabled = true;
      return;
    }
    els.gdriveConnectBtn.disabled = false;
    if (!data.remotes || data.remotes.length === 0) {
      populateGdriveRemoteSelect(els.gdriveSourceRemoteSelect, []);
      populateGdriveRemoteSelect(els.gdriveRemoteSelect, []);
      els.gdriveStartBtn.disabled = true;
      showGdriveBanner('warn', t('gdrive.noRemotes'));
      return;
    }
    populateGdriveRemoteSelect(els.gdriveSourceRemoteSelect, data.remotes, 0);
    populateGdriveRemoteSelect(
      els.gdriveRemoteSelect,
      data.remotes,
      data.remotes.length > 1 ? 1 : 0
    );
    els.gdriveStartBtn.disabled = false;
    if (state.gdriveSyncType === 'drive_to_drive' && data.remotes.length < 2) {
      showGdriveBanner('warn', t('gdrive.needSecondAccountHint'));
    } else {
      hideGdriveBanner();
    }
  } catch (err) {
    showGdriveBanner('err', err.message);
  }
}

async function loadGdriveFoldersIntoBox(remoteName, folderPath, targetBox, inputEl, opts = {}) {
  if (!remoteName) return;
  targetBox.classList.remove('hidden');
  targetBox.innerHTML = `<div class="hint-text">${escapeHtml(t('common.preparing'))}</div>`;
  try {
    const data = await apiJson('/api/gdrive/folders', {
      method: 'POST',
      body: JSON.stringify({
        remoteName,
        folderPath,
        isFolderId: Boolean(opts.isFolderId),
        sharedWithMe: Boolean(opts.sharedWithMe)
      })
    });
    if (!data.folders || data.folders.length === 0) {
      targetBox.innerHTML = `<div class="hint-text">${escapeHtml(t('gdrive.noSubfolders'))}</div>`;
      return;
    }
    targetBox.innerHTML = '';
    const listWrap = document.createElement('div');
    listWrap.style.display = 'flex';
    listWrap.style.flexWrap = 'wrap';
    listWrap.style.gap = '6px';
    for (const folder of data.folders) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.textContent = `📁 ${folder.name}`;
      btn.addEventListener('click', () => {
        const isUrlOrId =
          Boolean(opts.isFolderId) ||
          /^https?:\/\//i.test(folderPath || '') ||
          /^id:/i.test(folderPath || '');
        if (isUrlOrId && folder.id) {
          inputEl.value = folder.id;
          if (opts.isFolderIdCheckbox) opts.isFolderIdCheckbox.checked = true;
        } else {
          if (opts.isFolderIdCheckbox) opts.isFolderIdCheckbox.checked = false;
          const basePath = folderPath ? `${folderPath.replace(/^\/+|\/+$/g, '')}/` : '';
          inputEl.value = `${basePath}${folder.name}`;
        }
        targetBox.classList.add('hidden');
      });
      listWrap.appendChild(btn);
    }
    targetBox.appendChild(listWrap);
  } catch (err) {
    targetBox.innerHTML = `<div class="hint-text" style="color: #f87171;">${escapeHtml(err.message)}</div>`;
  }
}

function openGdriveModal() {
  if (!els.gdriveLocalFolderInput.value.trim()) {
    const suggested = getSuggestedFolderForGdrive();
    if (suggested) els.gdriveLocalFolderInput.value = suggested;
  }
  els.gdriveModal.classList.remove('hidden');
  refreshGdriveRemotes();
}

function closeGdriveModal() {
  els.gdriveModal.classList.add('hidden');
}

function renderGdriveJobState(job) {
  if (!job) return;
  state.lastGdriveJob = job;
  els.gdriveProgressWrap.classList.remove('hidden');

  const target = job.remoteFolder ? `${job.remoteName}:${job.remoteFolder}` : `${job.remoteName}:`;
  const pct = job.status === 'completed' ? 100 : job.percent || 0;
  els.gdriveProgressBar.style.width = `${pct}%`;
  els.gdriveProgressLabel.textContent = `${pct}%`;

  const isRunning = job.status === 'running' || job.status === 'cancelling';
  els.gdriveStartBtn.classList.toggle('hidden', isRunning);
  els.gdriveCancelJobBtn.classList.toggle('hidden', !isRunning);
  els.gdriveCancelJobBtn.disabled = job.status === 'cancelling';

  if (job.status === 'running') {
    els.gdriveStatusText.textContent = job.summaryLine || t('gdrive.syncRunning', { target });
  } else if (job.status === 'completed') {
    els.gdriveStatusText.textContent = t('gdrive.syncDone', { target });
    showGdriveBanner('ok', t('gdrive.syncDone', { target }));
  } else if (job.status === 'cancelled') {
    els.gdriveStatusText.textContent = t('gdrive.syncCancelled');
    showGdriveBanner('warn', t('gdrive.syncCancelled'));
  } else if (job.status === 'failed') {
    els.gdriveStatusText.textContent = job.error || t('common.failed');
    showGdriveBanner('err', job.error || t('common.failed'));
  }
}

function stopGdriveJobListeners() {
  if (state.gdriveEventSource) {
    state.gdriveEventSource.close();
    state.gdriveEventSource = null;
  }
  if (state.gdrivePollTimer) {
    clearInterval(state.gdrivePollTimer);
    state.gdrivePollTimer = null;
  }
}

function subscribeToGdriveJob(jobId) {
  stopGdriveJobListeners();
  let currentJob = null;

  const es = new EventSource(`/api/gdrive/jobs/${encodeURIComponent(jobId)}/events`);
  state.gdriveEventSource = es;

  es.addEventListener('job_update', (e) => {
    currentJob = JSON.parse(e.data);
    renderGdriveJobState(currentJob);
  });

  es.addEventListener('file_progress', (e) => {
    const prog = JSON.parse(e.data);
    if (!currentJob) return;
    currentJob.percent = prog.percent;
    currentJob.summaryLine = prog.summaryLine;
    renderGdriveJobState(currentJob);
  });

  es.addEventListener('job_done', (e) => {
    currentJob = JSON.parse(e.data);
    renderGdriveJobState(currentJob);
    stopGdriveJobListeners();
  });

  es.onerror = () => {
    if (!state.gdrivePollTimer) {
      state.gdrivePollTimer = setInterval(async () => {
        try {
          const latest = await apiJson(`/api/gdrive/jobs/${encodeURIComponent(jobId)}`);
          currentJob = latest;
          renderGdriveJobState(latest);
          if (latest.status !== 'running' && latest.status !== 'cancelling') {
            stopGdriveJobListeners();
          }
        } catch {
          stopGdriveJobListeners();
        }
      }, 1500);
    }
  };
}

els.openGdriveModalBtn.addEventListener('click', openGdriveModal);
els.closeGdriveModalX.addEventListener('click', closeGdriveModal);
els.cancelGdriveModalBtn.addEventListener('click', closeGdriveModal);
els.gdriveModal.addEventListener('click', (e) => {
  if (e.target === els.gdriveModal) closeGdriveModal();
});
els.gdriveBrowseBtn.addEventListener('click', () => openFolderModal(els.gdriveLocalFolderInput));

els.gdriveSyncTypeBtns.forEach((btn) => {
  btn.addEventListener('click', () => setGdriveSyncType(btn.dataset.gdriveSyncType));
});

els.gdriveBrowseSourceBtn?.addEventListener('click', () => {
  loadGdriveFoldersIntoBox(
    els.gdriveSourceRemoteSelect.value,
    els.gdriveSourceFolderInput.value.trim(),
    els.gdriveSourceFoldersBox,
    els.gdriveSourceFolderInput,
    {
      isFolderId: els.gdriveSourceIsFolderId.checked,
      sharedWithMe: els.gdriveSharedWithMe.checked,
      isFolderIdCheckbox: els.gdriveSourceIsFolderId
    }
  );
});

els.gdriveBrowseDestBtn?.addEventListener('click', () => {
  loadGdriveFoldersIntoBox(
    els.gdriveRemoteSelect.value,
    els.gdriveRemoteFolderInput.value.trim(),
    els.gdriveDestFoldersBox,
    els.gdriveRemoteFolderInput
  );
});

els.gdriveConnectBtn.addEventListener('click', async () => {
  hideGdriveBanner();
  els.gdriveConnectBtn.disabled = true;
  els.gdriveConnectBtn.textContent = t('gdrive.connectingBtn');
  try {
    const res = await apiJson('/api/gdrive/connect', {
      method: 'POST',
      body: JSON.stringify({ remoteName: els.gdriveNewRemoteNameInput?.value.trim() || '' })
    });
    if (els.gdriveNewRemoteNameInput) els.gdriveNewRemoteNameInput.value = '';
    await refreshGdriveRemotes();
    showGdriveBanner('ok', t('gdrive.connectOk', { remote: res.remoteName }));
  } catch (err) {
    showGdriveBanner('err', err.message);
  } finally {
    els.gdriveConnectBtn.disabled = false;
    els.gdriveConnectBtn.textContent = t('gdrive.connectBtn');
  }
});

els.gdriveSyncForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideGdriveBanner();
  try {
    const isD2d = state.gdriveSyncType === 'drive_to_drive';
    const payload = isD2d
      ? {
          syncType: 'drive_to_drive',
          sourceRemoteName: els.gdriveSourceRemoteSelect.value,
          sourceFolder: els.gdriveSourceFolderInput.value.trim(),
          sourceIsFolderId: els.gdriveSourceIsFolderId.checked,
          sharedWithMe: els.gdriveSharedWithMe.checked,
          remoteName: els.gdriveRemoteSelect.value,
          remoteFolder: els.gdriveRemoteFolderInput.value.trim(),
          mode: els.gdriveModeSelect.value,
          serverSide: els.gdriveServerSide.checked,
          skipGoogleDocs: els.gdriveSkipGdocs.checked
        }
      : {
          syncType: 'local_to_drive',
          localFolder: els.gdriveLocalFolderInput.value.trim(),
          remoteName: els.gdriveRemoteSelect.value,
          remoteFolder: els.gdriveRemoteFolderInput.value.trim(),
          mode: els.gdriveModeSelect.value
        };

    const job = await apiJson('/api/gdrive/sync', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    state.activeGdriveJobId = job.id;
    renderGdriveJobState(job);
    subscribeToGdriveJob(job.id);
  } catch (err) {
    showGdriveBanner('err', err.message);
  }
});

els.gdriveCancelJobBtn.addEventListener('click', async () => {
  if (!state.activeGdriveJobId) return;
  try {
    await apiJson(`/api/gdrive/jobs/${encodeURIComponent(state.activeGdriveJobId)}/cancel`, {
      method: 'POST'
    });
  } catch (err) {
    showGdriveBanner('err', err.message);
  }
});

function switchAppTab(tabName) {
  state.activeAppTab = tabName;
  els.appTabBtns.forEach((btn) => {
    const active = btn.dataset.appTab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  els.videoTabPanel.classList.toggle('hidden', tabName !== 'video');
  els.videoToolsTabPanel.classList.toggle('hidden', tabName !== 'videotools');
  els.compressTabPanel.classList.toggle('hidden', tabName !== 'compress');
  els.mangaTabPanel.classList.toggle('hidden', tabName !== 'manga');
  els.pdfTabPanel.classList.toggle('hidden', tabName !== 'pdf');
  els.comicTabPanel.classList.toggle('hidden', tabName !== 'comic');
  els.socialTabPanel.classList.toggle('hidden', tabName !== 'social');
  els.duplicatesTabPanel.classList.toggle('hidden', tabName !== 'duplicates');
  els.failedTabPanel.classList.toggle('hidden', tabName !== 'failed');
  els.vaultTabPanel.classList.toggle('hidden', tabName !== 'vault');
  if (tabName === 'failed' && typeof loadFailedDownloads === 'function') {
    void loadFailedDownloads();
  }
}

/* Event Bindings */
els.appTabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchAppTab(btn.dataset.appTab));
});

els.scanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runScan();
});

els.filterTabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    els.filterTabs.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.activeFilter = btn.dataset.filter;
    renderScanTable();
  });
});

els.selectAllIncompatible.addEventListener('change', (e) => {
  const incompatible = getIncompatibleFiles();
  if (e.target.checked) {
    state.selectedPaths = new Set(incompatible.map((f) => f.filePath));
  } else {
    state.selectedPaths.clear();
  }
  els.incompatibleList.querySelectorAll('.incompat-file-checkbox').forEach((chk) => {
    chk.checked = e.target.checked;
  });
  updateConfirmSelectionUI();
});

els.reopenConfirmBtn.addEventListener('click', openConfirmModal);
els.closeConfirmModalX.addEventListener('click', closeConfirmModal);
els.cancelConfirmModalBtn.addEventListener('click', closeConfirmModal);
els.confirmConvertBtn.addEventListener('click', startConversion);

els.cancelJobBtn.addEventListener('click', async () => {
  if (!state.activeJobId) return;
  try {
    await apiJson(`/api/jobs/${encodeURIComponent(state.activeJobId)}/cancel`, { method: 'POST' });
  } catch (err) {
    showBanner('err', err.message);
  }
});

els.openOutputFolderBtn.addEventListener('click', async () => {
  const target =
    state.activeJobOutputFolder || state.scanResult?.outputFolder || state.scanResult?.folderPath;
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showBanner('err', err.message);
  }
});

els.rescanAfterJobBtn.addEventListener('click', runScan);

els.browseBtn.addEventListener('click', () => openFolderModal(els.folderInput));
els.mangaBrowseBtn.addEventListener('click', () => openFolderModal(els.mangaFolderInput));
els.pdfBrowseBtn.addEventListener('click', () =>
  openFolderModal(els.pdfPathInput, { extensions: ['.pdf'] })
);
els.pdfCustomBrowseBtn.addEventListener('click', () => openFolderModal(els.pdfCustomOutputInput));
els.closeFolderModalX.addEventListener('click', closeFolderModal);
els.cancelFolderModalBtn.addEventListener('click', closeFolderModal);
els.browseUpBtn.addEventListener('click', () => {
  if (state.parentBrowsePath !== null) {
    loadBrowsePath(state.parentBrowsePath);
  }
});
els.chooseCurrentFolderBtn.addEventListener('click', () => {
  if (state.currentBrowsePath) {
    const target = state.browseTargetInput || els.folderInput;
    target.value = state.currentBrowsePath;
    closeFolderModal();
  }
});

/* Manga Event Bindings */
els.mangaScanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runMangaScan(true);
});

els.mangaFilterTabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    els.mangaFilterTabs.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.mangaFilter = btn.dataset.mangaFilter;
    renderMangaResults();
  });
});

els.reopenMangaModalBtn.addEventListener('click', openMangaConfirmModal);
els.closeMangaModalX.addEventListener('click', closeMangaConfirmModal);
els.cancelMangaModalBtn.addEventListener('click', closeMangaConfirmModal);
els.confirmMangaRenameBtn.addEventListener('click', executeMangaRenameAction);

els.selectAllMangaTargets.addEventListener('change', (e) => {
  const { groups, subfolders } = getMangaActionableTargets();
  if (e.target.checked) {
    state.selectedMangaFolders = new Set(groups.map((g) => g.folderPath));
    state.selectedMangaSubfolders = new Set(subfolders.map((s) => s.oldPath));
  } else {
    state.selectedMangaFolders.clear();
    state.selectedMangaSubfolders.clear();
  }
  els.mangaConfirmList.querySelectorAll('.manga-folder-chk, .manga-subfolder-chk').forEach((chk) => {
    chk.checked = e.target.checked;
  });
  updateMangaModalSelectionUI();
});

els.mangaOpenFolderBtn.addEventListener('click', async () => {
  const target = state.mangaScanResult?.rootPath || els.mangaFolderInput.value.trim();
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showMangaBanner('err', err.message);
  }
});

/* PDF Event Bindings */
els.pdfOutputMode.addEventListener('change', () => {
  els.pdfCustomOutputWrap.classList.toggle('hidden', els.pdfOutputMode.value !== 'custom');
});

els.pdfScanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runPdfScan();
});

els.reopenPdfModalBtn.addEventListener('click', openPdfConfirmModal);
els.closePdfModalX.addEventListener('click', closePdfConfirmModal);
els.cancelPdfModalBtn.addEventListener('click', closePdfConfirmModal);
els.confirmPdfConvertBtn.addEventListener('click', startPdfConversion);

els.selectAllPdfTargets.addEventListener('change', (e) => {
  const ready = getReadyPdfItems();
  if (e.target.checked) {
    state.selectedPdfPaths = new Set(ready.map((i) => i.filePath));
  } else {
    state.selectedPdfPaths.clear();
  }
  els.pdfConfirmList.querySelectorAll('.pdf-item-chk').forEach((chk) => {
    chk.checked = e.target.checked;
  });
  updatePdfModalSelectionUI();
});

els.pdfCancelJobBtn.addEventListener('click', async () => {
  if (!state.activePdfJobId) return;
  try {
    await apiJson(`/api/pdf/jobs/${encodeURIComponent(state.activePdfJobId)}/cancel`, {
      method: 'POST'
    });
  } catch (err) {
    showPdfBanner('err', err.message);
  }
});

els.pdfOpenOutputFolderBtn.addEventListener('click', async () => {
  const target =
    state.activePdfOutputFolder || state.pdfScanResult?.outputRoot || els.pdfPathInput.value.trim();
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showPdfBanner('err', err.message);
  }
});

/* Comic Event Bindings */
els.comicBrowseBtn.addEventListener('click', () =>
  openFolderModal(els.comicPathInput, { extensions: ['.cbz', '.cbr'] })
);
els.comicCustomBrowseBtn.addEventListener('click', () =>
  openFolderModal(els.comicCustomOutputInput)
);
els.comicOutputMode.addEventListener('change', () => {
  els.comicCustomOutputWrap.classList.toggle('hidden', els.comicOutputMode.value !== 'custom');
});
els.comicSplitDoublePages.addEventListener('change', () => {
  els.comicSplitDirectionWrap.classList.toggle('hidden', !els.comicSplitDoublePages.checked);
});
els.comicScanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runComicScan();
});
els.reopenComicModalBtn.addEventListener('click', openComicConfirmModal);
els.closeComicModalX.addEventListener('click', closeComicConfirmModal);
els.cancelComicModalBtn.addEventListener('click', closeComicConfirmModal);
els.confirmComicConvertBtn.addEventListener('click', startComicConversion);

els.selectAllComicTargets.addEventListener('change', (e) => {
  const ready = getReadyComicItems();
  if (e.target.checked) {
    state.selectedComicPaths = new Set(ready.map((i) => i.filePath));
  } else {
    state.selectedComicPaths.clear();
  }
  els.comicConfirmList.querySelectorAll('.comic-item-chk').forEach((chk) => {
    chk.checked = e.target.checked;
  });
  updateComicModalSelectionUI();
});

els.comicCancelJobBtn.addEventListener('click', async () => {
  if (!state.activeComicJobId) return;
  try {
    await apiJson(`/api/comic/jobs/${encodeURIComponent(state.activeComicJobId)}/cancel`, {
      method: 'POST'
    });
  } catch (err) {
    showComicBanner('err', err.message);
  }
});

els.comicOpenOutputFolderBtn.addEventListener('click', async () => {
  const target =
    state.activeComicOutputFolder || state.comicScanResult?.outputRoot || els.comicPathInput.value.trim();
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showComicBanner('err', err.message);
  }
});

/* Social Event Bindings */
els.socialBrowseBtn.addEventListener('click', () => openFolderModal(els.socialOutputInput));
els.socialCookieBrowseBtn.addEventListener('click', () =>
  openFolderModal(els.socialCookieFileInput, { extensions: ['.txt'] })
);
els.socialMediaType.addEventListener('change', () => {
  els.socialAudioFormatWrap?.classList.toggle('hidden', els.socialMediaType.value !== 'audio');
});
els.socialCookieMode.addEventListener('change', () => {
  const mode = els.socialCookieMode.value;
  els.socialCookieBrowserWrap.classList.toggle('hidden', mode !== 'browser');
  els.socialCookieFileWrap.classList.toggle('hidden', mode !== 'file');
  els.socialCookiePasteWrap.classList.toggle('hidden', mode !== 'paste');
});
els.socialDownloadForm.addEventListener('submit', (e) => {
  e.preventDefault();
  startSocialDownload();
});
els.socialCancelJobBtn.addEventListener('click', async () => {
  if (!state.activeSocialJobId) return;
  try {
    await apiJson(`/api/social/jobs/${encodeURIComponent(state.activeSocialJobId)}/cancel`, {
      method: 'POST'
    });
  } catch (err) {
    showSocialBanner('err', err.message);
  }
});
els.socialOpenOutputFolderBtn.addEventListener('click', async () => {
  const target = state.activeSocialOutputFolder || els.socialOutputInput.value.trim();
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showSocialBanner('err', err.message);
  }
});

/* Duplicate Finder Event Bindings */
els.dupBrowseBtn.addEventListener('click', () => openFolderModal(els.dupFolderInput));
els.dupScanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runDuplicateScan(true);
});
els.dupSelectExtrasBtn.addEventListener('click', selectExtraDuplicateCopies);
els.dupClearSelectionBtn.addEventListener('click', () => {
  state.selectedDupPaths.clear();
  els.dupGroupsList.querySelectorAll('.dup-file-chk').forEach((chk) => {
    chk.checked = false;
  });
  updateDupDeleteButton();
});
els.dupDeleteSelectedBtn.addEventListener('click', deleteSelectedDuplicates);

/* Hidden Vault Unlock & Event Bindings */
let brandClickCount = 0;
let brandClickResetTimer = null;
if (els.brandIcon) {
  els.brandIcon.addEventListener('click', () => {
    brandClickCount += 1;
    clearTimeout(brandClickResetTimer);
    brandClickResetTimer = setTimeout(() => {
      brandClickCount = 0;
    }, 2500);
    if (brandClickCount >= 5) {
      brandClickCount = 0;
      setVaultUnlocked(!state.vaultUnlocked, !state.vaultUnlocked);
    }
  });
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
    e.preventDefault();
    setVaultUnlocked(!state.vaultUnlocked, !state.vaultUnlocked);
  }
});

if (window.location.hash === '#vault') {
  setVaultUnlocked(true, true);
}

els.vaultBrowseBtn.addEventListener('click', () => openFolderModal(els.vaultOutputInput));
els.vaultCookieBrowseBtn.addEventListener('click', () =>
  openFolderModal(els.vaultCookieFileInput, { extensions: ['.txt'] })
);
els.vaultCookieMode.addEventListener('change', () => {
  const mode = els.vaultCookieMode.value;
  els.vaultCookieBrowserWrap.classList.toggle('hidden', mode !== 'browser');
  els.vaultCookieFileWrap.classList.toggle('hidden', mode !== 'file');
  els.vaultCookiePasteWrap.classList.toggle('hidden', mode !== 'paste');
});
els.vaultDownloadForm.addEventListener('submit', (e) => {
  e.preventDefault();
  startVaultDownload();
});
els.vaultCancelJobBtn.addEventListener('click', async () => {
  if (!state.activeVaultJobId) return;
  try {
    await apiJson(`/api/vault/jobs/${encodeURIComponent(state.activeVaultJobId)}/cancel`, {
      method: 'POST'
    });
  } catch (err) {
    showVaultBanner('err', err.message);
  }
});
els.vaultOpenOutputFolderBtn.addEventListener('click', async () => {
  const target = state.activeVaultOutputFolder || els.vaultOutputInput.value.trim();
  if (!target) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: target })
    });
  } catch (err) {
    showVaultBanner('err', err.message);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.confirmModal.classList.contains('hidden')) closeConfirmModal();
    if (!els.mangaConfirmModal.classList.contains('hidden')) closeMangaConfirmModal();
    if (!els.pdfConfirmModal.classList.contains('hidden')) closePdfConfirmModal();
    if (!els.comicConfirmModal.classList.contains('hidden')) closeComicConfirmModal();
    if (!els.gdriveModal.classList.contains('hidden')) closeGdriveModal();
    if (!els.folderModal.classList.contains('hidden')) closeFolderModal();
  }
});

els.confirmModal.addEventListener('click', (e) => {
  if (e.target === els.confirmModal) closeConfirmModal();
});

els.mangaConfirmModal.addEventListener('click', (e) => {
  if (e.target === els.mangaConfirmModal) closeMangaConfirmModal();
});

els.pdfConfirmModal.addEventListener('click', (e) => {
  if (e.target === els.pdfConfirmModal) closePdfConfirmModal();
});

els.comicConfirmModal.addEventListener('click', (e) => {
  if (e.target === els.comicConfirmModal) closeComicConfirmModal();
});

els.folderModal.addEventListener('click', (e) => {
  if (e.target === els.folderModal) closeFolderModal();
});

document.querySelectorAll('.lang-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setLanguage(btn.dataset.lang);
  });
});

window.addEventListener('x20-lang-changed', () => {
  renderDevice();
  renderHealthBadge();
  if (state.scanResult) renderScanTable();
  if (state.lastJob) renderJobState(state.lastJob);
  if (state.mangaScanResult) renderMangaResults();
  if (state.pdfScanResult) renderPdfResults();
  if (state.lastPdfJob) renderPdfJobState(state.lastPdfJob);
  if (state.comicScanResult) renderComicResults();
  if (state.lastComicJob) renderComicJobState(state.lastComicJob);
  if (state.lastSocialJob) renderSocialJobState(state.lastSocialJob);
  if (state.dupScanResult) renderDuplicateResults();
  if (state.lastVaultJob) renderVaultJobState(state.lastVaultJob);
  if (state.lastGdriveJob) renderGdriveJobState(state.lastGdriveJob);
  if (!els.confirmModal.classList.contains('hidden')) updateConfirmSelectionUI();
  if (!els.mangaConfirmModal.classList.contains('hidden')) updateMangaModalSelectionUI();
  if (!els.pdfConfirmModal.classList.contains('hidden')) updatePdfModalSelectionUI();
  if (!els.comicConfirmModal.classList.contains('hidden')) updateComicModalSelectionUI();
});

els.k8FormatSelect.addEventListener('change', () => { invalidateVideoScan(); renderDevice(); });
els.profileSelect.addEventListener('change', invalidateVideoScan);
els.k8SplitEnabled.addEventListener('change', invalidateVideoScan);
els.k8SplitCount.addEventListener('change', invalidateVideoScan);

document.querySelectorAll('[data-device]').forEach((button) => {
  button.addEventListener('click', () => selectDevice(button.dataset.device));
});
try {
  const savedDevice = localStorage.getItem('player-toolkit-device');
  if (['x20', 'k8', 'printer'].includes(savedDevice)) state.deviceId = savedDevice;
} catch { /* Storage can be disabled. */ }
renderDevice();
loadHealth();


// Telegram authentication uses only server memory. Never persist credentials in browser storage.
const tg = Object.fromEntries(['LoginForm', 'VerifyForm', 'ApiId', 'ApiHash', 'Phone', 'VerifyValue', 'VerifyLabel', 'Status', 'LoginBtn', 'VerifyBtn', 'UseAccount', 'DialogsBtn', 'ChatSelect', 'RefreshBtn', 'LogoutBtn'].map(key => [key, document.getElementById(`telegram${key}`)]));
let telegramPhase = 'disconnected';
let telegramState = { phase: 'disconnected' };
let telegramPoll = null;
let telegramBusy = false;
function telegramProxyParams() {
  return { proxyEnabled: document.getElementById('downloadProxyEnabled').checked, proxyUrl: document.getElementById('downloadProxyUrl').value.trim() };
}
function renderTelegramAccount(status) {
  const previous = telegramPhase;
  telegramState = status;
  telegramPhase = status.phase;
  const ready = status.phase === 'ready';
  const awaiting = ['code', 'password', 'email', 'emailCode'].includes(status.phase);
  tg.Status.textContent = status.error || (ready ? `${t('telegram.ready')}: ${status.user?.name || 'Telegram'}` : t(`telegram.phase.${status.phase}`));
  tg.LoginForm.classList.toggle('hidden', ready || awaiting || status.phase === 'connecting');
  tg.VerifyForm.classList.toggle('hidden', !awaiting);
  if (awaiting) {
    tg.VerifyLabel.textContent = t(`telegram.prompt.${status.phase}`);
    tg.VerifyValue.type = status.phase === 'email' ? 'email' : 'password';
    tg.VerifyValue.inputMode = ['code', 'emailCode'].includes(status.phase) ? 'numeric' : 'text';
  }
  tg.UseAccount.disabled = !ready;
  if (!ready) tg.UseAccount.checked = false;
  else if (previous !== 'ready') tg.UseAccount.checked = true;
  tg.DialogsBtn.disabled = !ready || telegramBusy;
  tg.ChatSelect.disabled = !ready || !tg.ChatSelect.options.length || tg.ChatSelect.options.length < 2;
  for (const button of [tg.LoginBtn, tg.VerifyBtn, tg.RefreshBtn, tg.LogoutBtn]) button.disabled = telegramBusy;
  if (telegramPoll) { clearTimeout(telegramPoll); telegramPoll = null; }
  if (status.phase === 'connecting' && !telegramBusy) telegramPoll = setTimeout(refreshTelegramAccount, 2000);
}
async function telegramAction(fn) {
  if (telegramBusy) return;
  telegramBusy = true;
  renderTelegramAccount(telegramState);
  try { renderTelegramAccount(await fn()); }
  catch (error) { tg.Status.textContent = error.message; }
  finally {
    telegramBusy = false;
    for (const button of [tg.LoginBtn, tg.VerifyBtn, tg.RefreshBtn, tg.LogoutBtn]) button.disabled = false;
    tg.DialogsBtn.disabled = telegramPhase !== 'ready';
    if (telegramPhase === 'connecting' && !telegramPoll) telegramPoll = setTimeout(refreshTelegramAccount, 2000);
  }
}
async function refreshTelegramAccount() { await telegramAction(() => apiJson('/api/telegram/status')); }
tg.LoginForm.addEventListener('submit', event => {
  event.preventDefault();
  const body = { apiId: Number(tg.ApiId.value), apiHash: tg.ApiHash.value.trim(), phone: tg.Phone.value.trim(), ...telegramProxyParams() };
  tg.ApiHash.value = '';
  tg.VerifyValue.value = '';
  void telegramAction(() => apiJson('/api/telegram/login', { method: 'POST', body: JSON.stringify(body) }));
});
tg.VerifyForm.addEventListener('submit', event => {
  event.preventDefault();
  const body = { phase: telegramPhase, value: tg.VerifyValue.value };
  tg.VerifyValue.value = '';
  void telegramAction(() => apiJson('/api/telegram/verify', { method: 'POST', body: JSON.stringify(body) }));
});
tg.RefreshBtn.addEventListener('click', refreshTelegramAccount);
tg.LogoutBtn.addEventListener('click', () => {
  tg.VerifyValue.value = ''; tg.ApiHash.value = ''; tg.Phone.value = '';
  tg.ChatSelect.replaceChildren(new Option(t('telegram.selectChat'), ''));
  void telegramAction(() => apiJson('/api/telegram/logout', { method: 'POST', body: '{}' }));
});
tg.DialogsBtn.addEventListener('click', async () => {
  if (telegramBusy) return;
  telegramBusy = true; tg.DialogsBtn.disabled = true;
  try {
    const { chats } = await apiJson('/api/telegram/dialogs', { method: 'POST', body: JSON.stringify(telegramProxyParams()) });
    tg.ChatSelect.replaceChildren(new Option(t('telegram.selectChat'), ''), ...chats.map(chat => new Option(`${chat.title} (${chat.id})`, `https://web.telegram.org/a/#${chat.id}`)));
    tg.ChatSelect.disabled = chats.length === 0;
    tg.Status.textContent = `${t('telegram.chatCount')}: ${chats.length}`;
  } catch (error) { tg.Status.textContent = error.message; }
  finally { telegramBusy = false; tg.DialogsBtn.disabled = telegramPhase !== 'ready'; }
});
tg.ChatSelect.addEventListener('change', () => {
  const value = tg.ChatSelect.value;
  if (!value) return;
  const urls = els.socialUrlsInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!urls.includes(value)) urls.push(value);
  els.socialUrlsInput.value = urls.join('\n');
});
window.addEventListener('x20-lang-changed', () => renderTelegramAccount(telegramState));
void refreshTelegramAccount();

/* Printer / Paper Sizing Logic */
const PRINTER_IMAGE_EXTS = ['.jpg', '.jpeg', '.jpe', '.png', '.bmp', '.gif', '.webp', '.tif', '.tiff', '.avif', '.heic', '.heif', '.jp2', '.svg'];

function showPrinterBanner(kind, message) {
  els.printerAlertBanner.className = `alert-banner ${kind}`;
  els.printerAlertBanner.innerHTML = `<div>${escapeHtml(message)}</div>`;
  els.printerAlertBanner.classList.remove('hidden');
}

function hidePrinterBanner() {
  els.printerAlertBanner.classList.add('hidden');
}

function updatePrinterFormVisibility() {
  const isCustomPaper = els.printerPaperSizeSelect.value === 'custom';
  els.printerCustomSizeRow.classList.toggle('hidden', !isCustomPaper);
  const isCustomOut = els.printerOutputModeSelect.value === 'custom';
  els.printerCustomOutputWrap.classList.toggle('hidden', !isCustomOut);
}

function getPrinterConfig() {
  return {
    targetPath: els.printerTargetInput.value.trim(),
    includeSubfolders: els.printerIncludeSubfolders.checked,
    paperSize: els.printerPaperSizeSelect.value,
    customWidthMm: Number(els.printerCustomWidthMm.value),
    customHeightMm: Number(els.printerCustomHeightMm.value),
    orientation: els.printerOrientationSelect.value,
    fitMode: els.printerFitModeSelect.value,
    marginMm: Number(els.printerMarginMm.value) || 0,
    dpi: Number(els.printerDpiSelect.value) || 300,
    outputFormat: els.printerOutputFormatSelect.value,
    outputMode: els.printerOutputModeSelect.value,
    customOutputDir: els.printerCustomOutputDir.value.trim(),
    normalizeNames: els.printerNormalizeNames.checked
  };
}

function updatePrinterSelectionUI() {
  if (!state.printerScanResult) return;
  const readyItems = state.printerScanResult.items.filter((i) => i.status === 'ready');
  const selectedCount = readyItems.filter((i) => state.selectedPrinterPaths.has(i.filePath)).length;
  els.printerMasterCheckbox.checked = readyItems.length > 0 && selectedCount === readyItems.length;
  els.printerMasterCheckbox.indeterminate = selectedCount > 0 && selectedCount < readyItems.length;
  els.printerExportBtn.disabled = selectedCount === 0;
  els.printerDirectPrintBtn.disabled = selectedCount === 0;
}

function renderPrinterResults(scan) {
  els.printerResultsSection.classList.remove('hidden');
  const modeLabel = scan.inputType === 'file' ? t('printer.inputSingleFile') : t('printer.inputFolder');
  const paperLabel = scan.paperSize === 'custom'
    ? `${scan.basePaperWidthMm}×${scan.basePaperHeightMm} mm`
    : `${scan.paperSize} (${scan.basePaperWidthMm}×${scan.basePaperHeightMm} mm)`;
  els.printerSummaryStats.textContent = `${modeLabel} · ${scan.readyFiles}/${scan.totalFiles} ${t('printer.readyCount')} · ${paperLabel} · ${scan.dpi} DPI`;

  if (scan.items.length === 0) {
    els.printerTableBody.innerHTML = `<tr><td colspan="5" class="hint-text">${escapeHtml(t('printer.noImages'))}</td></tr>`;
    updatePrinterSelectionUI();
    return;
  }

  els.printerTableBody.innerHTML = scan.items.map((item) => {
    const ready = item.status === 'ready';
    const checked = ready && state.selectedPrinterPaths.has(item.filePath);
    const srcText = ready ? `${item.sourceWidth}×${item.sourceHeight} px` : '-';
    const dstText = ready
      ? `${item.paperId === 'custom' ? t('printer.customShort') : item.paperId} (${item.paperWidthMm}×${item.paperHeightMm} mm) → ${item.targetWidthPx}×${item.targetHeightPx} px`
      : '-';
    const badge = ready
      ? `<span class="status-pill status-ok">${escapeHtml(t('printer.statusReady'))}</span>`
      : `<span class="status-pill status-err">${escapeHtml(item.error || t('common.error'))}</span>`;
    return `
      <tr>
        <td><input type="checkbox" class="printer-row-cb" data-path="${escapeHtml(item.filePath)}" ${checked ? 'checked' : ''} ${ready ? '' : 'disabled'} /></td>
        <td><div class="mono-text">${escapeHtml(item.relativePath)}</div></td>
        <td class="mono-text">${escapeHtml(srcText)}</td>
        <td class="mono-text">${escapeHtml(dstText)}</td>
        <td>${badge}</td>
      </tr>
    `;
  }).join('');

  els.printerTableBody.querySelectorAll('.printer-row-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedPrinterPaths.add(cb.dataset.path);
      else state.selectedPrinterPaths.delete(cb.dataset.path);
      updatePrinterSelectionUI();
    });
  });

  updatePrinterSelectionUI();
}

async function runPrinterScan() {
  const cfg = getPrinterConfig();
  if (!cfg.targetPath) {
    showPrinterBanner('warn', t('printer.errNoPath'));
    return;
  }
  hidePrinterBanner();
  els.printerScanBtn.disabled = true;
  els.printerScanBtn.textContent = t('common.scanning');
  state.pendingOperations += 1;
  updateDeviceLock();
  try {
    const scan = await apiJson('/api/printer/scan', {
      method: 'POST',
      body: JSON.stringify(cfg)
    });
    state.printerScanResult = scan;
    state.selectedPrinterPaths.clear();
    for (const item of scan.items) {
      if (item.status === 'ready') state.selectedPrinterPaths.add(item.filePath);
    }
    renderPrinterResults(scan);
    if (scan.errorFiles > 0) {
      showPrinterBanner('warn', `${scan.readyFiles} ${t('printer.readyCount')}, ${scan.errorFiles} ${t('printer.errorCount')}`);
    }
  } catch (err) {
    showPrinterBanner('err', err.message);
  } finally {
    state.pendingOperations = Math.max(0, state.pendingOperations - 1);
    updateDeviceLock();
    els.printerScanBtn.disabled = false;
    els.printerScanBtn.textContent = t('printer.scanBtn');
  }
}

function stopPrinterSubscription() {
  if (state.printerEventSource) {
    state.printerEventSource.close();
    state.printerEventSource = null;
  }
  if (state.printerPollTimer) {
    clearInterval(state.printerPollTimer);
    state.printerPollTimer = null;
  }
}

function renderPrinterJobState(job) {
  state.lastPrinterJob = job;
  updateDeviceLock();
  els.printerProgressCard.classList.remove('hidden');
  els.printerOverallProgressBar.style.width = `${job.overallPercent || 0}%`;
  els.printerOverallProgressLabel.textContent = `${job.overallPercent || 0}%`;

  const finished = ['completed', 'failed', 'cancelled'].includes(job.status);
  els.printerCancelJobBtn.disabled = finished || job.status === 'cancelling';
  if (job.outputRoot && finished && job.completedCount > 0) {
    state.activePrinterOutputFolder = job.outputRoot;
    els.printerOpenFolderBtn.classList.remove('hidden');
  } else {
    els.printerOpenFolderBtn.classList.add('hidden');
  }

  els.printerJobItemsList.innerHTML = job.items.map((item) => {
    const statusMap = {
      pending: ['status-neutral', t('job.status.pending')],
      running: ['status-warn', t('job.status.running')],
      done: ['status-ok', t('job.status.done')],
      failed: ['status-err', item.error || t('job.status.failed')],
      cancelled: ['status-neutral', t('job.status.cancelled')]
    };
    const [cls, label] = statusMap[item.status] || ['status-neutral', item.status];
    return `
      <div class="job-item-row">
        <div>
          <div class="mono-text">${escapeHtml(item.relativePath)}</div>
          <div class="hint-text">${escapeHtml(`${item.paperWidthMm}×${item.paperHeightMm} mm · ${item.targetWidthPx}×${item.targetHeightPx} px`)}</div>
        </div>
        <span class="status-pill ${cls}">${escapeHtml(label)}</span>
      </div>
    `;
  }).join('');

  if (job.status === 'completed') {
    const count = (job.outputFiles || []).length;
    showPrinterBanner('ok', `${t('printer.exportDone')} (${count} ${t('printer.outputFilesCount')}: ${job.outputRoot})`);
  } else if (job.status === 'failed') {
    showPrinterBanner('err', t('printer.exportFailed'));
  } else if (job.status === 'cancelled') {
    showPrinterBanner('warn', t('printer.exportCancelled'));
  }
}

async function startPrinterExport() {
  if (!state.printerScanResult) return;
  const filePaths = Array.from(state.selectedPrinterPaths);
  if (filePaths.length === 0) return;

  const cfg = getPrinterConfig();
  hidePrinterBanner();
  stopPrinterSubscription();
  try {
    const job = await apiJson('/api/printer/convert', {
      method: 'POST',
      body: JSON.stringify({ ...cfg, filePaths })
    });
    state.activePrinterJobId = job.id;
    renderPrinterJobState(job);
    els.printerProgressCard.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const es = new EventSource(`/api/printer/jobs/${encodeURIComponent(job.id)}/events`);
    state.printerEventSource = es;
    const onPayload = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.id) renderPrinterJobState(data);
        else if (data.item && state.lastPrinterJob) {
          const idx = state.lastPrinterJob.items.findIndex((i) => i.filePath === data.item.filePath);
          if (idx >= 0) state.lastPrinterJob.items[idx] = data.item;
          state.lastPrinterJob.overallPercent = data.overallPercent;
          renderPrinterJobState(state.lastPrinterJob);
        }
      } catch { /* ignore */ }
    };
    es.addEventListener('job_update', onPayload);
    es.addEventListener('item_update', onPayload);
    es.addEventListener('job_done', (ev) => {
      onPayload(ev);
      stopPrinterSubscription();
    });
    es.onerror = () => {
      stopPrinterSubscription();
      state.printerPollTimer = setInterval(async () => {
        try {
          const fresh = await apiJson(`/api/printer/jobs/${encodeURIComponent(job.id)}`);
          renderPrinterJobState(fresh);
          if (['completed', 'failed', 'cancelled'].includes(fresh.status)) {
            stopPrinterSubscription();
          }
        } catch {
          stopPrinterSubscription();
        }
      }, 1000);
    };
  } catch (err) {
    showPrinterBanner('err', err.message);
  }
}

function renderSystemPrintersSelect() {
  if (!els.printerDeviceSelect) return;
  const data = state.systemPrintersData || { printers: [], defaultPrinter: null };
  const allPrinters = data.printers || [];
  const connectedPrinters = allPrinters.filter((p) => p.connected !== false);
  const onlyConnected = els.printerConnectedOnly ? els.printerConnectedOnly.checked : true;
  const visible = onlyConnected ? connectedPrinters : allPrinters;
  const previous = els.printerDeviceSelect.value;

  if (els.printerListStatus) {
    if (allPrinters.length === 0) {
      els.printerListStatus.textContent = '';
    } else {
      els.printerListStatus.textContent = `${t('printer.connectedCountLabel')}: ${connectedPrinters.length} / ${allPrinters.length}`;
    }
  }

  if (visible.length === 0) {
    const emptyMsg = allPrinters.length > 0 && onlyConnected
      ? t('printer.noConnectedPrinter')
      : t('printer.noSystemPrinter');
    els.printerDeviceSelect.replaceChildren(new Option(emptyMsg, ''));
    return;
  }

  els.printerDeviceSelect.replaceChildren(
    ...visible.map((p) => {
      const dot = p.connected !== false ? '●' : '○';
      const stateLabel = p.connected !== false ? t('printer.stateOnline') : t('printer.stateOffline');
      return new Option(`${dot} ${p.name}${p.isDefault ? ' ★' : ''} (${stateLabel} · ${p.status})`, p.name);
    })
  );

  if (previous && visible.some((p) => p.name === previous)) {
    els.printerDeviceSelect.value = previous;
  } else if (data.defaultPrinter && visible.some((p) => p.name === data.defaultPrinter)) {
    els.printerDeviceSelect.value = data.defaultPrinter;
  } else {
    els.printerDeviceSelect.value = visible[0].name;
  }
}

async function loadSystemPrinters() {
  if (!els.printerDeviceSelect) return;
  try {
    state.systemPrintersData = await apiJson('/api/printer/printers');
  } catch {
    state.systemPrintersData = { printers: [], defaultPrinter: null };
  }
  renderSystemPrintersSelect();
}

async function runOsDirectPrint() {
  if (!state.printerScanResult) return;
  const printerName = els.printerDeviceSelect?.value;
  if (!printerName) {
    return runDirectPrint();
  }
  const filePaths = Array.from(state.selectedPrinterPaths);
  if (filePaths.length === 0) return;

  const cfg = getPrinterConfig();
  hidePrinterBanner();
  els.printerDirectPrintBtn.disabled = true;
  showPrinterBanner('warn', `${t('printer.printingToOs')} (${printerName})`);
  try {
    const res = await apiJson('/api/printer/print', {
      method: 'POST',
      body: JSON.stringify({
        ...cfg,
        filePaths,
        printerName,
        copies: Number(els.printerCopiesInput?.value) || 1
      })
    });
    showPrinterBanner('ok', `${t('printer.printedToOs')} ${res.printerName}: ${res.spoolMessage}`);
  } catch (err) {
    showPrinterBanner('err', err.message);
  } finally {
    els.printerDirectPrintBtn.disabled = false;
  }
}

async function runDirectPrint() {
  if (!state.printerScanResult) return;
  const cfg = getPrinterConfig();
  const chosen = state.printerScanResult.items.filter(
    (item) => item.status === 'ready' && state.selectedPrinterPaths.has(item.filePath)
  );
  if (chosen.length === 0) return;

  const first = chosen[0];
  let pageStyle = document.getElementById('printerPageStyle');
  if (!pageStyle) {
    pageStyle = document.createElement('style');
    pageStyle.id = 'printerPageStyle';
    document.head.appendChild(pageStyle);
  }
  pageStyle.textContent = `@media print { @page { size: ${first.paperWidthMm}mm ${first.paperHeightMm}mm; margin: 0; } }`;

  els.printSheetContainer.innerHTML = '';
  const loadPromises = chosen.map((item) => {
    const sheet = document.createElement('div');
    sheet.className = 'print-sheet';
    sheet.style.width = `${item.paperWidthMm}mm`;
    sheet.style.height = `${item.paperHeightMm}mm`;

    const img = document.createElement('img');
    const qs = new URLSearchParams({
      path: item.filePath,
      paperSize: cfg.paperSize,
      customWidthMm: String(cfg.customWidthMm || 210),
      customHeightMm: String(cfg.customHeightMm || 297),
      orientation: cfg.orientation,
      fitMode: cfg.fitMode,
      marginMm: String(cfg.marginMm || 0),
      dpi: '150'
    });
    img.src = `/api/printer/preview?${qs.toString()}`;
    img.alt = item.fileName;
    sheet.appendChild(img);
    els.printSheetContainer.appendChild(sheet);

    return new Promise((resolve) => {
      if (img.complete) return resolve();
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
  });

  els.printerDirectPrintBtn.disabled = true;
  try {
    await Promise.all(loadPromises);
    window.print();
  } finally {
    els.printerDirectPrintBtn.disabled = false;
  }
}

els.printerPaperSizeSelect.addEventListener('change', updatePrinterFormVisibility);
els.printerOutputModeSelect.addEventListener('change', updatePrinterFormVisibility);
els.printerBrowseBtn.addEventListener('click', () => {
  openFolderModal(els.printerTargetInput, { extensions: PRINTER_IMAGE_EXTS });
});
els.printerCustomOutputBrowseBtn.addEventListener('click', () => {
  openFolderModal(els.printerCustomOutputDir);
});
els.printerScanForm.addEventListener('submit', (e) => {
  e.preventDefault();
  runPrinterScan();
});
els.printerSelectAllBtn.addEventListener('click', () => {
  if (!state.printerScanResult) return;
  for (const item of state.printerScanResult.items) {
    if (item.status === 'ready') state.selectedPrinterPaths.add(item.filePath);
  }
  renderPrinterResults(state.printerScanResult);
});
els.printerClearSelBtn.addEventListener('click', () => {
  state.selectedPrinterPaths.clear();
  if (state.printerScanResult) renderPrinterResults(state.printerScanResult);
});
els.printerMasterCheckbox.addEventListener('change', () => {
  if (!state.printerScanResult) return;
  if (els.printerMasterCheckbox.checked) {
    for (const item of state.printerScanResult.items) {
      if (item.status === 'ready') state.selectedPrinterPaths.add(item.filePath);
    }
  } else {
    state.selectedPrinterPaths.clear();
  }
  renderPrinterResults(state.printerScanResult);
});
els.printerExportBtn.addEventListener('click', startPrinterExport);
els.printerDirectPrintBtn.addEventListener('click', runOsDirectPrint);
els.printerBrowserPrintBtn?.addEventListener('click', runDirectPrint);
els.printerRefreshBtn?.addEventListener('click', loadSystemPrinters);
els.printerConnectedOnly?.addEventListener('change', renderSystemPrintersSelect);

/* Feature Quick Search */
function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

const FEATURE_CATALOG = [
  {
    id: 'printer',
    title: () => t('device.printerName'),
    desc: () => 'In ảnh theo khổ giấy A4–A7, B0–B10, kích thước tùy ý & chọn máy in',
    tag: () => t('search.tagDevice'),
    keywords: 'may in printer a4 a5 a6 a7 b4 b5 b6 b7 b8 kho giay tuy chinh pdf canon',
    run: () => {
      if (state.deviceId !== 'printer') selectDevice('printer');
      setTimeout(() => els.printerTargetInput?.focus(), 60);
    }
  },
  {
    id: 'video-x20',
    title: () => 'Yophoon X20 — Chuyển đổi Video (MP4)',
    desc: () => 'Quét thư mục và chuyển video sang MP4 H.264/AAC chuẩn Yophoon X20',
    tag: () => t('search.tagDevice'),
    keywords: 'yophoon x20 video mp4 h264 chuyen doi video',
    run: () => {
      if (state.deviceId !== 'x20') selectDevice('x20');
      switchAppTab('video');
      setTimeout(() => els.folderInput?.focus(), 60);
    }
  },
  {
    id: 'video-k8',
    title: () => 'Benjie K8 — Video AMV / AVI (160×128)',
    desc: () => 'Chuyển đổi video sang AMV / AVI tương thích máy nghe nhạc Benjie K8',
    tag: () => t('search.tagDevice'),
    keywords: 'benjie k8 amv avi 160x128 video',
    run: () => {
      if (state.deviceId !== 'k8') selectDevice('k8');
      switchAppTab('video');
      setTimeout(() => els.folderInput?.focus(), 60);
    }
  },
  {
    id: 'video-split-tool',
    title: () => 'Tách 1 video dài thành nhiều phần (01, 02...)',
    desc: () => 'Chọn 1 video dài và số lượng phần muốn tách, tự động đánh số thứ tự',
    tag: () => t('search.tagTab'),
    keywords: 'tach video cat video chia nho phan danh so thu tu split',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('split');
      setTimeout(() => els.vtoolsSplitFileInput?.focus(), 60);
    }
  },
  {
    id: 'video-merge-tool',
    title: () => 'Ghép nhiều video nhỏ thành 1 video lớn (kéo thả xếp thứ tự)',
    desc: () => 'Kéo thả sắp xếp thứ tự trước sau và ghép các video nhỏ thành 1 file MP4',
    tag: () => t('search.tagTab'),
    keywords: 'ghep video noi video keo tha xep thu tu merge concat',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('merge');
      setTimeout(() => els.vtoolsMergeFolderInput?.focus(), 60);
    }
  },
  {
    id: 'audio-split-tool',
    title: () => 'Tách 1 file âm thanh dài thành nhiều phần (MP3, M4A, WAV...)',
    desc: () => 'Chia podcast, nhạc, sách nói dài thành nhiều phần đánh số thứ tự 01, 02...',
    tag: () => t('search.tagTab'),
    keywords: 'tach am thanh cat nhac mp3 m4a wav flac ogg chia nho podcast split audio',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('audio_split');
      setTimeout(() => els.vtoolsSplitFileInput?.focus(), 60);
    }
  },
  {
    id: 'audio-merge-tool',
    title: () => 'Ghép nhiều file âm thanh thành 1 file (kéo thả xếp thứ tự)',
    desc: () => 'Kéo thả xếp thứ tự trước sau và ghép các file MP3, M4A, WAV, FLAC thành 1 file',
    tag: () => t('search.tagTab'),
    keywords: 'ghep am thanh noi nhac mp3 m4a wav flac ogg keo tha merge audio',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('audio_merge');
      setTimeout(() => els.vtoolsMergeFolderInput?.focus(), 60);
    }
  },
  {
    id: 'slideshow-tool',
    title: () => 'Tạo video Slideshow từ bộ ảnh (cấu hình thời gian chuyển cảnh)',
    desc: () => 'Kéo thả sắp xếp thứ tự ảnh, chỉnh số giây mỗi ảnh, chuyển cảnh mờ dần và nhạc nền',
    tag: () => t('search.tagTab'),
    keywords: 'slideshow tao video tu anh chuyen canh thoi gian nhac nen mp4',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('slideshow');
      setTimeout(() => els.vtoolsSlideFolderInput?.focus(), 60);
    }
  },
  {
    id: 'compress-media',
    title: () => t('tabs.compress'),
    desc: () => t('compress.subtitle'),
    tag: () => t('search.tagTab'),
    keywords: 'nen video nen anh compress giam dung luong crf webp jpg mp4',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('compress');
      setTimeout(() => els.compressTargetInput?.focus(), 60);
    }
  },
  {
    id: 'speed-tool',
    title: () => 'Điều chỉnh tốc độ Video & Âm thanh (0.25× – 4.0×)',
    desc: () => 'Tăng tốc hoặc làm chậm video / nhạc / podcast, nghe xem trước trực tiếp tốc độ mới',
    tag: () => t('search.tagTab'),
    keywords: 'toc do speed nhanh cham tua video am thanh 0.5x 1.5x 2x',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('videotools');
      if (typeof setVideoToolsMode === 'function') setVideoToolsMode('speed');
      setTimeout(() => els.vtoolsSplitFileInput?.focus(), 60);
    }
  },
  {
    id: 'k8-split',
    title: () => 'Chia nhỏ Video thành nhiều phần (Benjie K8)',
    desc: () => 'Chia video dài thành 2–1000 phần bằng nhau dạng AMV / AVI',
    tag: () => t('search.tagTool'),
    keywords: 'chia video split k8 cat video nhieu phan amv avi',
    run: () => {
      if (state.deviceId !== 'k8') selectDevice('k8');
      switchAppTab('video');
      els.k8SplitEnabled.checked = true;
      updateSplitOptions();
      setTimeout(() => els.k8SplitOptions?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    }
  },
  {
    id: 'manga',
    title: () => t('tabs.manga'),
    desc: () => 'Đánh số trang ảnh Manga / truyện tranh (01..10000) & chuẩn hóa định dạng',
    tag: () => t('search.tagTab'),
    keywords: 'doi ten anh manga truyen tranh 01 02 danh so padding',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('manga');
      setTimeout(() => els.mangaFolderInput?.focus(), 60);
    }
  },
  {
    id: 'pdf',
    title: () => t('tabs.pdf'),
    desc: () => 'Xuất các trang file PDF thành ảnh JPG / PNG đánh số theo thứ tự',
    tag: () => t('search.tagTab'),
    keywords: 'pdf sang anh jpg png xuat pdf',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('pdf');
      setTimeout(() => els.pdfTargetInput?.focus(), 60);
    }
  },
  {
    id: 'comic',
    title: () => t('tabs.comic'),
    desc: () => 'Giải nén truyện CBZ / CBR, tách trang đôi và tối ưu kích thước ảnh',
    tag: () => t('search.tagTab'),
    keywords: 'cbz cbr comic truyen tranh giai nen tach trang doi',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('comic');
      setTimeout(() => els.comicTargetInput?.focus(), 60);
    }
  },
  {
    id: 'youtube-video',
    title: () => 'Tải hàng loạt YouTube (Video / Kênh / Playlist)',
    desc: () => 'Tải video kênh YouTube, Shorts, playlist với lịch sử chống tải trùng',
    tag: () => t('search.tagTab'),
    keywords: 'youtube kenh channel playlist shorts tai video yt-dlp',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('social');
      els.socialMediaType.value = 'video';
      els.socialAudioFormatWrap?.classList.add('hidden');
      setTimeout(() => els.socialUrlsInput?.focus(), 60);
    }
  },
  {
    id: 'youtube-audio',
    title: () => 'Tải Âm thanh / Nhạc MP3 từ YouTube',
    desc: () => 'Tách nhạc MP3, M4A, WAV, FLAC, OPUS chất lượng cao từ YouTube / TikTok',
    tag: () => t('search.tagTool'),
    keywords: 'am thanh nhac mp3 m4a wav flac opus audio youtube nhac',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('social');
      els.socialMediaType.value = 'audio';
      els.socialAudioFormatWrap?.classList.remove('hidden');
      setTimeout(() => els.socialUrlsInput?.focus(), 60);
    }
  },
  {
    id: 'social',
    title: () => t('tabs.social'),
    desc: () => 'Tải ảnh/video hàng loạt từ Instagram, Facebook, X (Twitter), TikTok, Telegram',
    tag: () => t('search.tagTab'),
    keywords: 'instagram facebook x twitter tiktok telegram tai mang xa hoi social',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('social');
      setTimeout(() => els.socialUrlsInput?.focus(), 60);
    }
  },
  {
    id: 'browser-cookies',
    title: () => 'Cookies trình duyệt & Kiểm tra cookies',
    desc: () => 'Chọn trình duyệt nguồn (Firefox / Chrome / Edge / Brave) và kiểm tra cookies',
    tag: () => t('search.tagTool'),
    keywords: 'cookie cookies trinh duyet chrome firefox edge brave dang nhap login',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('social');
      els.socialCookieMode.value = 'browser';
      els.socialCookieMode.dispatchEvent(new Event('change'));
      setTimeout(() => els.socialCookieBrowserWrap?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    }
  },
  {
    id: 'telegram-login',
    title: () => 'Đăng nhập Telegram (Kênh / Nhóm riêng tư)',
    desc: () => 'Kết nối tài khoản Telegram MTProto để tải kênh/nhóm riêng tư',
    tag: () => t('search.tagTool'),
    keywords: 'telegram mtproto nhom rieng tu kenh private login dang nhap',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('social');
      setTimeout(() => tg.LoginForm?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    }
  },
  {
    id: 'duplicates',
    title: () => t('tabs.duplicates'),
    desc: () => 'Tìm và xóa ảnh / video trùng lặp trong thư mục',
    tag: () => t('search.tagTab'),
    keywords: 'trung lap duplicate quet anh video trung xoa',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('duplicates');
      setTimeout(() => els.dupFolderInput?.focus(), 60);
    }
  },
  {
    id: 'gdrive',
    title: () => t('gdrive.openBtn'),
    desc: () => 'Sao lưu hoặc đồng bộ thư mục lên Google Drive bằng rclone',
    tag: () => t('search.tagTool'),
    keywords: 'google drive gdrive dong bo rclone cloud backup',
    run: () => {
      document.getElementById('openGdriveModalBtn')?.click();
    }
  },
  {
    id: 'warp-proxy',
    title: () => t('proxy.title'),
    desc: () => 'Bật/tắt và kiểm tra Cloudflare WARP Local proxy cho lượt tải',
    tag: () => t('search.tagTool'),
    keywords: 'warp cloudflare proxy 40000 mang',
    run: () => {
      const card = document.querySelector('.proxy-card');
      if (card) {
        card.open = true;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  },
  {
    id: 'failed-downloads',
    title: () => t('tabs.failed'),
    desc: () => t('failed.subtitle'),
    tag: () => t('search.tagTab'),
    keywords: 'that bai loi retry cau hinh tai lai failed download',
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('failed');
    }
  },
  {
    id: 'vault',
    title: () => t('tabs.vault'),
    desc: () => 'Tải toàn bộ trang: LeakGallery, Rule34, Pawchive, IMHentai, Vi-Hentai, HentaiVNReal, NhatTruyenQQ',
    tag: () => t('search.tagTab'),
    keywords: 'vault leakgallery rule34 r34 pawchive imhentai vihentai vi-hentai hentaivnreal nhattruyenqq',
    hidden: () => !state.vaultUnlocked,
    run: () => {
      if (state.deviceId === 'printer') selectDevice('x20');
      switchAppTab('vault');
      setTimeout(() => els.vaultUrlsInput?.focus(), 60);
    }
  }
];

const featureSearchInput = document.getElementById('featureSearchInput');
const featureSearchResults = document.getElementById('featureSearchResults');
let featureSearchActiveIdx = 0;
let featureSearchCurrentItems = [];
let featureSearchCategory = 'all';

function getFeatureCategory(item) {
  const tagVal = item.tag();
  if (tagVal === t('search.tagDevice')) return 'device';
  if (tagVal === t('search.tagTool')) return 'tool';
  return 'tab';
}

function closeFeatureSearch() {
  if (!featureSearchResults || !featureSearchInput) return;
  featureSearchResults.classList.add('hidden');
  featureSearchInput.setAttribute('aria-expanded', 'false');
}

function executeFeatureSearchItem(item) {
  if (!item) return;
  closeFeatureSearch();
  featureSearchInput.value = '';
  item.run();
}

function renderFeatureSearchResults() {
  if (!featureSearchInput || !featureSearchResults) return;
  const query = normalizeSearchText(featureSearchInput.value);
  const tokens = query ? query.split(' ').filter(Boolean) : [];

  const available = FEATURE_CATALOG.filter((item) => !(item.hidden && item.hidden()));
  const byCat = featureSearchCategory === 'all'
    ? available
    : available.filter((item) => getFeatureCategory(item) === featureSearchCategory);

  const matches = tokens.length === 0
    ? byCat
    : byCat.filter((item) => {
        const haystack = normalizeSearchText(`${item.title()} ${item.desc()} ${item.keywords}`);
        return tokens.every((tok) => haystack.includes(tok));
      });

  featureSearchCurrentItems = matches;
  if (featureSearchActiveIdx >= matches.length) featureSearchActiveIdx = 0;

  const filterChips = [
    ['all', t('search.filterAll')],
    ['device', t('search.tagDevice')],
    ['tab', t('search.tagTab')],
    ['tool', t('search.tagTool')]
  ].map(([cat, label]) => `
    <button type="button" class="feature-filter-chip${featureSearchCategory === cat ? ' active' : ''}" data-search-cat="${cat}">${escapeHtml(label)}</button>
  `).join('');

  const listHtml = matches.length === 0
    ? `<div class="feature-search-empty">${escapeHtml(t('search.empty'))}</div>`
    : matches.map((item, idx) => `
      <button type="button" class="feature-search-item${idx === featureSearchActiveIdx ? ' active' : ''}" data-search-idx="${idx}" role="option">
        <span class="feature-search-item-main">
          <span class="feature-search-item-title">${escapeHtml(item.title())}</span>
          <span class="feature-search-item-desc">${escapeHtml(item.desc())}</span>
        </span>
        <span class="feature-search-item-tag">${escapeHtml(item.tag())}</span>
      </button>
    `).join('');

  featureSearchResults.innerHTML = `<div class="feature-search-filters">${filterChips}</div>${listHtml}`;

  featureSearchResults.querySelectorAll('.feature-filter-chip').forEach((chip) => {
    chip.addEventListener('mousedown', (e) => {
      e.preventDefault();
      featureSearchCategory = chip.dataset.searchCat || 'all';
      featureSearchActiveIdx = 0;
      renderFeatureSearchResults();
    });
  });

  featureSearchResults.querySelectorAll('.feature-search-item').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      // Trigger before blur closes the dropdown
      e.preventDefault();
      const idx = Number(btn.dataset.searchIdx);
      executeFeatureSearchItem(featureSearchCurrentItems[idx]);
    });
  });

  featureSearchResults.classList.remove('hidden');
  featureSearchInput.setAttribute('aria-expanded', 'true');
}

featureSearchInput?.addEventListener('focus', () => {
  featureSearchActiveIdx = 0;
  renderFeatureSearchResults();
});
featureSearchInput?.addEventListener('click', () => {
  renderFeatureSearchResults();
});
featureSearchInput?.addEventListener('input', () => {
  featureSearchActiveIdx = 0;
  renderFeatureSearchResults();
});
featureSearchInput?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (featureSearchCurrentItems.length > 0) {
      featureSearchActiveIdx = (featureSearchActiveIdx + 1) % featureSearchCurrentItems.length;
      renderFeatureSearchResults();
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (featureSearchCurrentItems.length > 0) {
      featureSearchActiveIdx = (featureSearchActiveIdx - 1 + featureSearchCurrentItems.length) % featureSearchCurrentItems.length;
      renderFeatureSearchResults();
    }
  } else if (e.key === 'Enter') {
    if (!featureSearchResults.classList.contains('hidden') && featureSearchCurrentItems.length > 0) {
      e.preventDefault();
      executeFeatureSearchItem(featureSearchCurrentItems[featureSearchActiveIdx] || featureSearchCurrentItems[0]);
    }
  } else if (e.key === 'Escape') {
    closeFeatureSearch();
    featureSearchInput.blur();
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#featureSearchWrap')) {
    closeFeatureSearch();
  }
});

/* Failed Downloads Tab & Reconfigure Flow */
let cachedFailedEntries = [];

function updateFailedTabBadge(count) {
  if (!els.failedTabBtn) return;
  const base = t('tabs.failed');
  els.failedTabBtn.textContent = count > 0 ? `${base} (${count})` : base;
}

function reconfigureFromFailedEntry(entry) {
  if (!entry) return;
  const cfg = entry.config || {};
  const isVault = entry.sourceTab === 'vault';

  if (cfg.deviceId && ['x20', 'k8'].includes(cfg.deviceId) && state.deviceId !== cfg.deviceId) {
    selectDevice(cfg.deviceId);
  } else if (state.deviceId === 'printer') {
    selectDevice(cfg.deviceId === 'k8' ? 'k8' : 'x20');
  }

  const proxyCb = document.getElementById('downloadProxyEnabled');
  const proxyUrlEl = document.getElementById('downloadProxyUrl');
  if (proxyCb) proxyCb.checked = Boolean(cfg.proxyEnabled);
  if (proxyUrlEl && cfg.proxyUrl) proxyUrlEl.value = cfg.proxyUrl;
  const proxyStatusEl = document.getElementById('downloadProxyStatus');
  if (proxyStatusEl) proxyStatusEl.textContent = t(cfg.proxyEnabled ? 'proxy.pending' : 'proxy.off');

  if (isVault) {
    state.vaultUnlocked = true;
    els.vaultTabBtn.classList.remove('hidden');
    switchAppTab('vault');

    els.vaultUrlsInput.value = entry.url || '';
    els.vaultOutputInput.value = cfg.outputDir || '';
    els.vaultMediaType.value = cfg.mediaType || 'both';
    els.vaultMaxItems.value = String(cfg.maxItems ?? 20);
    if (els.vaultConcurrency) els.vaultConcurrency.value = String(cfg.concurrency ?? 3);
    els.vaultCookieMode.value = cfg.cookieMode || 'none';
    els.vaultCookieMode.dispatchEvent(new Event('change'));
    els.vaultCookieBrowser.value = cfg.cookieBrowser || 'chrome';
    els.vaultCookieFileInput.value = cfg.cookieFile || '';
    els.vaultCookiePasteInput.value = cfg.cookieText || '';
    els.vaultConvertToJpg.checked = Boolean(cfg.convertToJpg);
    const vaultSkipCb = document.getElementById('vaultSkipDuplicates');
    if (vaultSkipCb) vaultSkipCb.checked = cfg.skipDuplicates !== false;

    showVaultBanner('warn', t('failed.loadedBanner'));
    setTimeout(() => {
      els.vaultDownloadForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      els.vaultUrlsInput?.focus();
    }, 60);
    return;
  }

  switchAppTab('social');
  els.socialUrlsInput.value = entry.url || '';
  els.socialOutputInput.value = cfg.outputDir || '';
  els.socialMediaType.value = cfg.mediaType || 'both';
  els.socialAudioFormatWrap?.classList.toggle('hidden', els.socialMediaType.value !== 'audio');
  if (els.socialAudioFormat && cfg.audioFormat) els.socialAudioFormat.value = cfg.audioFormat;
  els.socialMaxItems.value = String(cfg.maxItems ?? 20);
  if (els.socialConcurrency) els.socialConcurrency.value = String(cfg.concurrency ?? 3);
  els.socialCookieMode.value = cfg.cookieMode || 'none';
  els.socialCookieMode.dispatchEvent(new Event('change'));
  els.socialCookieBrowser.value = cfg.cookieBrowser || 'chrome';
  els.socialCookieFileInput.value = cfg.cookieFile || '';
  els.socialCookiePasteInput.value = cfg.cookieText || '';
  els.socialConvertForX20.checked = Boolean(cfg.convertForX20);
  const tgUseCb = document.getElementById('telegramUseAccount');
  if (tgUseCb && !tgUseCb.disabled) tgUseCb.checked = Boolean(cfg.telegramUseAccount);
  const socialSkipCb = document.getElementById('socialSkipDuplicates');
  if (socialSkipCb) socialSkipCb.checked = cfg.skipDuplicates !== false;

  showSocialBanner('warn', t('failed.loadedBanner'));
  setTimeout(() => {
    els.socialDownloadForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    els.socialUrlsInput?.focus();
  }, 60);
}

function syncFailedPlatformOptions(entries) {
  if (!els.failedPlatformFilter) return;
  const prev = els.failedPlatformFilter.value || 'all';
  const platforms = Array.from(new Set(entries.map((e) => e.platform).filter(Boolean))).sort();
  els.failedPlatformFilter.replaceChildren(
    new Option(t('failed.filterAllPlatforms'), 'all'),
    ...platforms.map((p) => new Option(p.toUpperCase(), p))
  );
  els.failedPlatformFilter.value = platforms.includes(prev) ? prev : 'all';
}

function renderFailedDownloadsList(entries) {
  cachedFailedEntries = entries || [];
  updateFailedTabBadge(cachedFailedEntries.length);
  syncFailedPlatformOptions(cachedFailedEntries);
  if (!els.failedListWrap) return;

  if (els.failedClearBtn) {
    els.failedClearBtn.disabled = cachedFailedEntries.length === 0;
  }

  const query = normalizeSearchText(els.failedSearchInput?.value || '');
  const tokens = query ? query.split(' ').filter(Boolean) : [];
  const platformVal = els.failedPlatformFilter?.value || 'all';
  const sourceVal = els.failedSourceFilter?.value || 'all';
  const filtersActive = tokens.length > 0 || platformVal !== 'all' || sourceVal !== 'all';

  els.failedResetFiltersBtn?.classList.toggle('hidden', !filtersActive);

  const filtered = cachedFailedEntries.filter((entry) => {
    if (platformVal !== 'all' && entry.platform !== platformVal) return false;
    if (sourceVal !== 'all' && entry.sourceTab !== sourceVal) return false;
    if (tokens.length > 0) {
      const cfg = entry.config || {};
      const hay = normalizeSearchText(`${entry.url} ${entry.error} ${entry.platform} ${cfg.outputDir || ''}`);
      if (!tokens.every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });

  if (els.failedFilterStatus) {
    els.failedFilterStatus.textContent = cachedFailedEntries.length > 0
      ? `${t('failed.showingCount')}: ${filtered.length} / ${cachedFailedEntries.length}`
      : '';
  }

  if (cachedFailedEntries.length === 0) {
    els.failedListWrap.innerHTML = `<div class="hint-text">${escapeHtml(t('failed.empty'))}</div>`;
    return;
  }

  if (filtered.length === 0) {
    els.failedListWrap.innerHTML = `<div class="hint-text">${escapeHtml(t('failed.noFilterMatch'))}</div>`;
    return;
  }

  els.failedListWrap.innerHTML = filtered.map((entry) => {
    const cfg = entry.config || {};
    const when = entry.failedAt ? new Date(entry.failedAt).toLocaleString() : '';
    const cookieSummary = cfg.cookieMode === 'browser'
      ? `cookies: ${cfg.cookieBrowser || 'chrome'}`
      : cfg.cookieMode === 'file'
        ? 'cookies: file'
        : cfg.cookieMode === 'paste'
          ? 'cookies: paste'
          : 'cookies: none';
    const metaParts = [
      entry.platform ? entry.platform.toUpperCase() : 'WEB',
      entry.sourceTab === 'vault' ? 'Vault' : 'Social',
      `${cfg.mediaType || 'both'}${cfg.mediaType === 'audio' ? ` (${cfg.audioFormat || 'mp3'})` : ''}`,
      cookieSummary,
      cfg.proxyEnabled ? 'WARP: ON' : 'WARP: OFF',
      cfg.outputDir ? `→ ${cfg.outputDir}` : '',
      when
    ].filter(Boolean);

    return `
      <div class="failed-card" data-failed-id="${escapeHtml(entry.id)}">
        <div class="failed-card-top">
          <div style="min-width:0;flex:1">
            <div class="failed-card-url mono-text">${escapeHtml(entry.url)}</div>
            <div class="failed-card-meta">${metaParts.map((m) => `<span>${escapeHtml(m)}</span>`).join(' · ')}</div>
          </div>
          <div class="failed-card-actions">
            <button type="button" class="btn btn-primary btn-sm failed-reconfig-btn" data-id="${escapeHtml(entry.id)}">${escapeHtml(t('failed.reconfigureBtn'))}</button>
            <button type="button" class="btn btn-secondary btn-sm failed-delete-btn" data-id="${escapeHtml(entry.id)}">${escapeHtml(t('failed.deleteBtn'))}</button>
          </div>
        </div>
        <div class="failed-card-error">${escapeHtml(entry.error)}</div>
      </div>
    `;
  }).join('');

  els.failedListWrap.querySelectorAll('.failed-reconfig-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = cachedFailedEntries.find((e) => e.id === btn.dataset.id);
      reconfigureFromFailedEntry(item);
    });
  });

  els.failedListWrap.querySelectorAll('.failed-delete-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiJson('/api/social/failed/delete', {
          method: 'POST',
          body: JSON.stringify({ id: btn.dataset.id })
        });
        renderFailedDownloadsList(res.entries || []);
      } catch (err) {
        if (els.failedAlertBanner) {
          els.failedAlertBanner.className = 'alert-banner err';
          els.failedAlertBanner.textContent = err.message;
          els.failedAlertBanner.classList.remove('hidden');
        }
      }
    });
  });
}

async function loadFailedDownloads() {
  try {
    const res = await apiJson('/api/social/failed');
    if (els.failedHistoryPathHint && res.failedFile) {
      els.failedHistoryPathHint.textContent = `${t('failed.fileLabel')} ${res.failedFile}`;
    }
    renderFailedDownloadsList(res.entries || []);
  } catch {
    // Ignore transient errors on initial load
  }
}

els.failedRefreshBtn?.addEventListener('click', () => void loadFailedDownloads());
els.failedSearchInput?.addEventListener('input', () => renderFailedDownloadsList(cachedFailedEntries));
els.failedPlatformFilter?.addEventListener('change', () => renderFailedDownloadsList(cachedFailedEntries));
els.failedSourceFilter?.addEventListener('change', () => renderFailedDownloadsList(cachedFailedEntries));
els.failedResetFiltersBtn?.addEventListener('click', () => {
  if (els.failedSearchInput) els.failedSearchInput.value = '';
  if (els.failedPlatformFilter) els.failedPlatformFilter.value = 'all';
  if (els.failedSourceFilter) els.failedSourceFilter.value = 'all';
  renderFailedDownloadsList(cachedFailedEntries);
});
els.failedClearBtn?.addEventListener('click', async () => {
  try {
    const res = await apiJson('/api/social/failed/delete', {
      method: 'POST',
      body: JSON.stringify({ all: true })
    });
    renderFailedDownloadsList(res.entries || []);
  } catch (err) {
    if (els.failedAlertBanner) {
      els.failedAlertBanner.className = 'alert-banner err';
      els.failedAlertBanner.textContent = err.message;
      els.failedAlertBanner.classList.remove('hidden');
    }
  }
});
window.addEventListener('x20-lang-changed', () => renderFailedDownloadsList(cachedFailedEntries));
void loadFailedDownloads();
els.printerCancelJobBtn.addEventListener('click', async () => {
  if (!state.activePrinterJobId) return;
  try {
    await apiJson(`/api/printer/jobs/${encodeURIComponent(state.activePrinterJobId)}/cancel`, { method: 'POST' });
  } catch (err) {
    showPrinterBanner('err', err.message);
  }
});
els.printerOpenFolderBtn.addEventListener('click', async () => {
  if (!state.activePrinterOutputFolder) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: state.activePrinterOutputFolder })
    });
  } catch (err) {
    showPrinterBanner('err', err.message);
  }
});
updatePrinterFormVisibility();

async function checkBrowserCookiesUi(browserSelect, statusEl, buttonEl) {
  if (!browserSelect || !statusEl || !buttonEl) return;
  buttonEl.disabled = true;
  statusEl.textContent = t('social.checkingBrowserCookie');
  statusEl.style.color = '';
  try {
    const res = await apiJson('/api/social/check-browser-cookies', {
      method: 'POST',
      body: JSON.stringify({ cookieBrowser: browserSelect.value })
    });
    statusEl.textContent = res.warning || `${t('social.browserCookieOk')} ${res.cookieCount}`;
    statusEl.style.color = res.undecryptedCount > 0 ? '#fcd34d' : '#6ee7b7';
  } catch (err) {
    statusEl.textContent = err.message;
    statusEl.style.color = '#fca5a5';
  } finally {
    buttonEl.disabled = false;
  }
}

document.getElementById('socialCheckCookieBtn')?.addEventListener('click', () => {
  checkBrowserCookiesUi(
    els.socialCookieBrowser,
    document.getElementById('socialCookieBrowserStatus'),
    document.getElementById('socialCheckCookieBtn')
  );
});
document.getElementById('vaultCheckCookieBtn')?.addEventListener('click', () => {
  checkBrowserCookiesUi(
    els.vaultCookieBrowser,
    document.getElementById('vaultCookieBrowserStatus'),
    document.getElementById('vaultCheckCookieBtn')
  );
});

/* Video & Audio Split / Merge Tools */
const VTOOLS_VIDEO_EXTS = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.m4v', '.flv', '.wmv', '.ts', '.mts', '.m2ts', '.3gp', '.mpg', '.mpeg'];
const VTOOLS_AUDIO_EXTS = ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.wma', '.aiff', '.webm'];
let vtoolsMode = 'split';
let vtoolsMergeItems = [];
let vtoolsActiveJobId = null;
let vtoolsOutputFolder = null;
let vtoolsEventSource = null;
let vtoolsPollTimer = null;
let vtoolsDragIdx = null;

function isAudioToolsMode() {
  if (vtoolsMode === 'audio_split' || vtoolsMode === 'audio_merge') return true;
  if (vtoolsMode === 'speed') {
    const val = (els.vtoolsSplitFileInput?.value || '').trim().toLowerCase();
    return VTOOLS_AUDIO_EXTS.some((ext) => val.endsWith(ext) && ext !== '.webm');
  }
  return false;
}

function setVideoToolsMode(mode) {
  const valid = ['split', 'merge', 'audio_split', 'audio_merge', 'slideshow', 'speed'];
  const prevIsAudio = isAudioToolsMode();
  vtoolsMode = valid.includes(mode) ? mode : 'split';
  const isSplitOrSpeed = vtoolsMode === 'split' || vtoolsMode === 'audio_split' || vtoolsMode === 'speed';
  const isSpeed = vtoolsMode === 'speed';
  const isSlideshow = vtoolsMode === 'slideshow';
  const isAudio = isAudioToolsMode();

  if (prevIsAudio !== isAudio) {
    vtoolsMergeItems = [];
    if (typeof resetVtoolsEditor === 'function') resetVtoolsEditor();
    if (els.vtoolsMergeOutName) {
      els.vtoolsMergeOutName.value = isAudio ? 'merged_audio' : 'merged_video';
    }
  }

  els.vtoolsSplitForm?.classList.toggle('hidden', !isSplitOrSpeed);
  els.vtoolsMergePane?.classList.toggle('hidden', isSplitOrSpeed || isSlideshow);
  els.vtoolsSlideshowPane?.classList.toggle('hidden', !isSlideshow);
  els.vtoolsSplitAudioFormatWrap?.classList.toggle('hidden', vtoolsMode !== 'audio_split' && !(isSpeed && isAudio));
  els.vtoolsMergeAudioFormatWrap?.classList.toggle('hidden', vtoolsMode !== 'audio_merge');
  els.vtoolsSplitMethodWrap?.classList.toggle('hidden', isSpeed);
  els.vtoolsSplitCountWrap?.classList.toggle('hidden', isSpeed || (els.vtoolsSplitMethod?.value === 'custom'));
  els.vtoolsSplitFastCopy?.closest('.checkbox-row')?.classList.toggle('hidden', isSpeed);

  const btnMap = [
    [els.vtoolsModeSplitBtn, 'split'],
    [els.vtoolsModeMergeBtn, 'merge'],
    [els.vtoolsModeAudioSplitBtn, 'audio_split'],
    [els.vtoolsModeAudioMergeBtn, 'audio_merge'],
    [els.vtoolsModeSlideshowBtn, 'slideshow'],
    [els.vtoolsModeSpeedBtn, 'speed']
  ];
  for (const [btn, key] of btnMap) {
    if (!btn) continue;
    const active = vtoolsMode === key;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-secondary', !active);
  }

  if (els.vtoolsSplitFileInput) {
    els.vtoolsSplitFileInput.placeholder = t(
      isSpeed ? 'vtools.speedFilePlaceholder' : isAudio ? 'vtools.splitAudioPlaceholder' : 'vtools.splitFilePlaceholder'
    );
  }
  if (els.vtoolsSplitBrowseBtn) {
    els.vtoolsSplitBrowseBtn.textContent = t(
      isSpeed ? 'vtools.browseMedia' : isAudio ? 'vtools.browseAudio' : 'vtools.browseVideo'
    );
  }
  if (els.vtoolsSplitStartBtn) {
    els.vtoolsSplitStartBtn.textContent = t(
      isSpeed ? 'vtools.startSpeedBtn' : isAudio ? 'vtools.startAudioSplitBtn' : 'vtools.startSplitBtn'
    );
  }
  if (els.vtoolsMergeFolderInput) {
    els.vtoolsMergeFolderInput.placeholder = t(isAudio ? 'vtools.mergeAudioPlaceholder' : 'vtools.mergeFolderPlaceholder');
  }
  if (els.vtoolsMergeStartBtn) {
    els.vtoolsMergeStartBtn.textContent = t(isAudio ? 'vtools.startAudioMergeBtn' : 'vtools.startMergeBtn');
  }

  renderVtoolsMergeList();
}

function showVtoolsBanner(kind, msg) {
  if (!els.vtoolsAlertBanner) return;
  els.vtoolsAlertBanner.className = `alert-banner ${kind}`;
  els.vtoolsAlertBanner.textContent = msg;
  els.vtoolsAlertBanner.classList.remove('hidden');
}

function hideVtoolsBanner() {
  els.vtoolsAlertBanner?.classList.add('hidden');
}

function formatDurationSec(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${m}:${String(rem).padStart(2, '0')}`;
}

function renderVtoolsMergeList() {
  if (!els.vtoolsMergeList) return;
  if (els.vtoolsMergeStartBtn) {
    els.vtoolsMergeStartBtn.disabled = vtoolsMergeItems.length < 2;
  }
  if (els.vtoolsMergeClearBtn) {
    els.vtoolsMergeClearBtn.disabled = vtoolsMergeItems.length === 0;
  }
  const isAudio = isAudioToolsMode();
  const totalSec = vtoolsMergeItems.reduce((acc, item) => acc + (item.duration || 0), 0);
  if (els.vtoolsMergeSummary) {
    els.vtoolsMergeSummary.textContent = vtoolsMergeItems.length > 0
      ? `${vtoolsMergeItems.length} ${isAudio ? 'file âm thanh' : 'video'} · ${formatDurationSec(totalSec)}`
      : '';
  }

  if (vtoolsMergeItems.length === 0) {
    els.vtoolsMergeList.innerHTML = `<div class="hint-text">${escapeHtml(t(isAudio ? 'vtools.emptyAudioMerge' : 'vtools.emptyMerge'))}</div>`;
    return;
  }

  els.vtoolsMergeList.innerHTML = vtoolsMergeItems.map((item, idx) => {
    const detailText = item.width && item.height
      ? `${formatDurationSec(item.duration)} · ${item.width}×${item.height} · ${item.filePath}`
      : `${formatDurationSec(item.duration)} · ${(item.codec || 'audio').toUpperCase()} · ${item.filePath}`;
    return `
    <div class="vtools-merge-item" draggable="true" data-merge-idx="${idx}">
      <span class="vtools-drag-handle" title="Kéo thả để đổi thứ tự">☰</span>
      <span class="vtools-order-badge">${String(idx + 1).padStart(2, '0')}</span>
      <div class="vtools-merge-info">
        <div class="mono-text">${escapeHtml(item.fileName)}</div>
        <div class="hint-text">${escapeHtml(detailText)}</div>
      </div>
      <div class="vtools-merge-actions">
        <button type="button" class="btn btn-secondary btn-sm vtools-move-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="Lên">↑</button>
        <button type="button" class="btn btn-secondary btn-sm vtools-move-down" data-idx="${idx}" ${idx === vtoolsMergeItems.length - 1 ? 'disabled' : ''} title="Xuống">↓</button>
        <button type="button" class="btn btn-danger btn-sm vtools-remove-item" data-idx="${idx}" title="Xóa">✕</button>
      </div>
    </div>
  `;
  }).join('');

  els.vtoolsMergeList.querySelectorAll('.vtools-merge-item').forEach((row) => {
    const idx = Number(row.dataset.mergeIdx);
    row.addEventListener('dragstart', (e) => {
      vtoolsDragIdx = idx;
      row.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      }
    });
    row.addEventListener('dragend', () => {
      vtoolsDragIdx = null;
      row.classList.remove('dragging');
      els.vtoolsMergeList.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (vtoolsDragIdx !== null && vtoolsDragIdx !== idx) {
        row.classList.add('drag-over');
      }
    });
    row.addEventListener('dragleave', () => {
      row.classList.remove('drag-over');
    });
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      if (vtoolsDragIdx === null || vtoolsDragIdx === idx) return;
      const [moved] = vtoolsMergeItems.splice(vtoolsDragIdx, 1);
      vtoolsMergeItems.splice(idx, 0, moved);
      vtoolsDragIdx = null;
      renderVtoolsMergeList();
    });
  });

  els.vtoolsMergeList.querySelectorAll('.vtools-move-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.idx);
      if (i <= 0) return;
      [vtoolsMergeItems[i - 1], vtoolsMergeItems[i]] = [vtoolsMergeItems[i], vtoolsMergeItems[i - 1]];
      renderVtoolsMergeList();
    });
  });
  els.vtoolsMergeList.querySelectorAll('.vtools-move-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.idx);
      if (i >= vtoolsMergeItems.length - 1) return;
      [vtoolsMergeItems[i], vtoolsMergeItems[i + 1]] = [vtoolsMergeItems[i + 1], vtoolsMergeItems[i]];
      renderVtoolsMergeList();
    });
  });
  els.vtoolsMergeList.querySelectorAll('.vtools-remove-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      vtoolsMergeItems.splice(Number(btn.dataset.idx), 1);
      renderVtoolsMergeList();
    });
  });
}

function stopVtoolsSubscription() {
  if (vtoolsEventSource) {
    vtoolsEventSource.close();
    vtoolsEventSource = null;
  }
  if (vtoolsPollTimer) {
    clearInterval(vtoolsPollTimer);
    vtoolsPollTimer = null;
  }
}

function renderVtoolsJobState(job) {
  els.vtoolsProgressCard?.classList.remove('hidden');
  if (els.vtoolsProgressBar) els.vtoolsProgressBar.style.width = `${job.percent || 0}%`;
  if (els.vtoolsProgressLabel) els.vtoolsProgressLabel.textContent = `${job.percent || 0}%`;

  const finished = ['completed', 'failed', 'cancelled'].includes(job.status);
  if (els.vtoolsCancelBtn) els.vtoolsCancelBtn.disabled = finished || job.status === 'cancelling';

  if (finished && job.status === 'completed' && job.outputFolder) {
    vtoolsOutputFolder = job.outputFolder;
    els.vtoolsOpenFolderBtn?.classList.remove('hidden');
  } else {
    els.vtoolsOpenFolderBtn?.classList.add('hidden');
  }

  if (els.vtoolsResultList) {
    if ((job.mode === 'split' || job.mode === 'audio_split') && Array.isArray(job.parts) && job.parts.length > 0) {
      els.vtoolsResultList.innerHTML = job.parts.map((p) => `
        <div class="job-item-row">
          <div class="mono-text">${escapeHtml(p.fileName)}</div>
          <span class="status-pill status-ok">${escapeHtml(`${(p.sizeBytes / (1024 * 1024)).toFixed(2)} MB`)}</span>
        </div>
      `).join('');
    } else if ((job.mode === 'merge' || job.mode === 'audio_merge' || job.mode === 'slideshow' || job.mode === 'speed') && job.outputPath) {
      const extBadge = job.mode === 'audio_merge' ? 'AUDIO' : job.mode === 'speed' ? 'OUTPUT' : 'MP4';
      els.vtoolsResultList.innerHTML = `
        <div class="job-item-row">
          <div class="mono-text">${escapeHtml(job.outputPath)}</div>
          <span class="status-pill status-ok">${extBadge}</span>
        </div>
      `;
    } else {
      els.vtoolsResultList.innerHTML = '';
    }
  }

  if (job.status === 'completed') {
    const msg = (job.mode === 'split' || job.mode === 'audio_split')
      ? `${t('vtools.splitDone')}: ${job.parts.length} file tại ${job.outputFolder}`
      : job.mode === 'slideshow'
        ? `${t('vtools.slideshowDone')} ${job.outputPath}`
        : job.mode === 'speed'
          ? `${t('vtools.speedDone')} ${job.outputPath}`
          : `${t(job.mode === 'audio_merge' ? 'vtools.mergeAudioDone' : 'vtools.mergeDone')} ${job.outputPath}`;
    showVtoolsBanner('ok', msg);
  } else if (job.status === 'failed') {
    showVtoolsBanner('err', job.error || 'Lỗi xử lý video');
  } else if (job.status === 'cancelled') {
    showVtoolsBanner('warn', t('vtools.cancelled'));
  }
}

function subscribeVtoolsJob(jobId) {
  stopVtoolsSubscription();
  const es = new EventSource(`/api/video-tools/jobs/${encodeURIComponent(jobId)}/events`);
  vtoolsEventSource = es;
  const onPayload = (ev) => {
    try {
      const data = JSON.parse(ev.data);
      renderVtoolsJobState(data);
    } catch { /* ignore */ }
  };
  es.addEventListener('job_update', onPayload);
  es.addEventListener('job_done', (ev) => {
    onPayload(ev);
    stopVtoolsSubscription();
  });
  es.onerror = () => {
    stopVtoolsSubscription();
    vtoolsPollTimer = setInterval(async () => {
      try {
        const fresh = await apiJson(`/api/video-tools/jobs/${encodeURIComponent(jobId)}`);
        renderVtoolsJobState(fresh);
        if (['completed', 'failed', 'cancelled'].includes(fresh.status)) {
          stopVtoolsSubscription();
        }
      } catch {
        stopVtoolsSubscription();
      }
    }, 800);
  };
}

els.vtoolsModeSplitBtn?.addEventListener('click', () => setVideoToolsMode('split'));
els.vtoolsModeMergeBtn?.addEventListener('click', () => setVideoToolsMode('merge'));
els.vtoolsModeAudioSplitBtn?.addEventListener('click', () => setVideoToolsMode('audio_split'));
els.vtoolsModeAudioMergeBtn?.addEventListener('click', () => setVideoToolsMode('audio_merge'));
els.vtoolsModeSlideshowBtn?.addEventListener('click', () => setVideoToolsMode('slideshow'));
els.vtoolsModeSpeedBtn?.addEventListener('click', () => setVideoToolsMode('speed'));

let vtoolsSlideItems = [];
let vtoolsSlideDragIdx = null;

function renderVtoolsSlideList() {
  if (!els.vtoolsSlideList) return;
  if (els.vtoolsSlideStartBtn) els.vtoolsSlideStartBtn.disabled = vtoolsSlideItems.length < 1;
  if (els.vtoolsSlideClearBtn) els.vtoolsSlideClearBtn.disabled = vtoolsSlideItems.length === 0;

  const secPer = Math.max(0.3, Number(els.vtoolsSlideSecPerImg?.value) || 3);
  const transSec = vtoolsSlideItems.length > 1 ? Math.max(0, Number(els.vtoolsSlideTransSec?.value) || 0) : 0;
  const estTotal = Math.max(0, vtoolsSlideItems.length * secPer - Math.max(0, vtoolsSlideItems.length - 1) * transSec);
  if (els.vtoolsSlideSummary) {
    els.vtoolsSlideSummary.textContent = vtoolsSlideItems.length > 0
      ? `${vtoolsSlideItems.length} ảnh · ~${formatDurationSec(estTotal)}`
      : '';
  }

  if (vtoolsSlideItems.length === 0) {
    els.vtoolsSlideList.innerHTML = `<div class="hint-text">${escapeHtml(t('vtools.emptySlideshow'))}</div>`;
    return;
  }

  els.vtoolsSlideList.innerHTML = vtoolsSlideItems.map((item, idx) => `
    <div class="vtools-merge-item" draggable="true" data-slide-idx="${idx}">
      <span class="vtools-drag-handle" title="Kéo thả để đổi thứ tự">☰</span>
      <span class="vtools-order-badge">${String(idx + 1).padStart(2, '0')}</span>
      <div class="vtools-merge-info">
        <div class="mono-text">${escapeHtml(item.fileName)}</div>
        <div class="hint-text">${escapeHtml(item.filePath)}</div>
      </div>
      <div class="vtools-merge-actions">
        <button type="button" class="btn btn-secondary btn-sm vtools-slide-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-secondary btn-sm vtools-slide-down" data-idx="${idx}" ${idx === vtoolsSlideItems.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-danger btn-sm vtools-slide-del" data-idx="${idx}">✕</button>
      </div>
    </div>
  `).join('');

  els.vtoolsSlideList.querySelectorAll('.vtools-merge-item').forEach((row) => {
    const idx = Number(row.dataset.slideIdx);
    row.addEventListener('dragstart', () => { vtoolsSlideDragIdx = idx; row.classList.add('dragging'); });
    row.addEventListener('dragend', () => {
      vtoolsSlideDragIdx = null;
      row.classList.remove('dragging');
      els.vtoolsSlideList.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (vtoolsSlideDragIdx !== null && vtoolsSlideDragIdx !== idx) row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      if (vtoolsSlideDragIdx === null || vtoolsSlideDragIdx === idx) return;
      const [moved] = vtoolsSlideItems.splice(vtoolsSlideDragIdx, 1);
      vtoolsSlideItems.splice(idx, 0, moved);
      vtoolsSlideDragIdx = null;
      renderVtoolsSlideList();
    });
  });

  els.vtoolsSlideList.querySelectorAll('.vtools-slide-up').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.idx);
      if (i <= 0) return;
      [vtoolsSlideItems[i - 1], vtoolsSlideItems[i]] = [vtoolsSlideItems[i], vtoolsSlideItems[i - 1]];
      renderVtoolsSlideList();
    });
  });
  els.vtoolsSlideList.querySelectorAll('.vtools-slide-down').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.idx);
      if (i >= vtoolsSlideItems.length - 1) return;
      [vtoolsSlideItems[i], vtoolsSlideItems[i + 1]] = [vtoolsSlideItems[i + 1], vtoolsSlideItems[i]];
      renderVtoolsSlideList();
    });
  });
  els.vtoolsSlideList.querySelectorAll('.vtools-slide-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      vtoolsSlideItems.splice(Number(btn.dataset.idx), 1);
      renderVtoolsSlideList();
    });
  });
}

els.vtoolsSlideSecPerImg?.addEventListener('input', renderVtoolsSlideList);
els.vtoolsSlideTransSec?.addEventListener('input', renderVtoolsSlideList);
els.vtoolsSlideBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsSlideFolderInput, { extensions: PRINTER_IMAGE_EXTS });
});
els.vtoolsSlideAudioBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsSlideAudioInput, { extensions: VTOOLS_AUDIO_EXTS });
});
els.vtoolsSlideOutBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsSlideOutDir);
});
els.vtoolsSlideScanBtn?.addEventListener('click', async () => {
  const folderPath = els.vtoolsSlideFolderInput.value.trim();
  if (!folderPath) return;
  hideVtoolsBanner();
  try {
    const res = await apiJson('/api/video-tools/scan-slideshow', {
      method: 'POST',
      body: JSON.stringify({ folderPath })
    });
    for (const item of res.items || []) {
      if (!vtoolsSlideItems.some((x) => x.filePath === item.filePath)) {
        vtoolsSlideItems.push(item);
      }
    }
    renderVtoolsSlideList();
  } catch (err) {
    showVtoolsBanner('err', err.message);
  }
});
els.vtoolsSlideAddFileBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsSlideFolderInput, {
    extensions: PRINTER_IMAGE_EXTS,
    onSelectFile: async (filePath) => {
      try {
        const item = await apiJson('/api/video-tools/inspect-image', {
          method: 'POST',
          body: JSON.stringify({ filePath })
        });
        vtoolsSlideItems.push(item);
        renderVtoolsSlideList();
      } catch (err) {
        showVtoolsBanner('err', err.message);
      }
    }
  });
});
els.vtoolsSlideClearBtn?.addEventListener('click', () => {
  vtoolsSlideItems = [];
  renderVtoolsSlideList();
});
els.vtoolsSlideStartBtn?.addEventListener('click', async () => {
  if (vtoolsSlideItems.length < 1) return;
  hideVtoolsBanner();
  els.vtoolsSlideStartBtn.disabled = true;
  try {
    const job = await apiJson('/api/video-tools/slideshow', {
      method: 'POST',
      body: JSON.stringify({
        imagePaths: vtoolsSlideItems.map((i) => i.filePath),
        secondsPerImage: Number(els.vtoolsSlideSecPerImg.value) || 3,
        transitionSeconds: Number(els.vtoolsSlideTransSec.value) || 0,
        resolution: els.vtoolsSlideResolution.value,
        audioPath: els.vtoolsSlideAudioInput.value.trim(),
        outputDir: els.vtoolsSlideOutDir.value.trim(),
        outputName: els.vtoolsSlideOutName.value.trim() || 'slideshow'
      })
    });
    vtoolsActiveJobId = job.id;
    renderVtoolsJobState(job);
    subscribeVtoolsJob(job.id);
    els.vtoolsProgressCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showVtoolsBanner('err', err.message);
  } finally {
    els.vtoolsSlideStartBtn.disabled = vtoolsSlideItems.length < 1;
  }
});
renderVtoolsSlideList();

els.vtoolsSplitBrowseBtn?.addEventListener('click', () => {
  const exts = vtoolsMode === 'speed'
    ? [...VTOOLS_VIDEO_EXTS, ...VTOOLS_AUDIO_EXTS]
    : isAudioToolsMode()
      ? VTOOLS_AUDIO_EXTS
      : VTOOLS_VIDEO_EXTS;
  openFolderModal(els.vtoolsSplitFileInput, {
    extensions: exts,
    onSelectFile: (filePath) => {
      els.vtoolsSplitFileInput.value = filePath;
      if (vtoolsMode === 'speed') setVideoToolsMode('speed');
      void loadVtoolsSplitPreview();
    }
  });
});

function syncVtoolsSpeed(val) {
  const num = Math.min(4, Math.max(0.25, Number(val) || 1));
  if (els.vtoolsSpeedCustom) els.vtoolsSpeedCustom.value = String(num);
  if (els.vtoolsSpeedPreset) {
    const match = Array.from(els.vtoolsSpeedPreset.options).some((o) => Number(o.value) === num);
    if (match) els.vtoolsSpeedPreset.value = String(num);
  }
  if (els.vtoolsPreviewVideo) els.vtoolsPreviewVideo.playbackRate = num;
  if (els.vtoolsPreviewAudio) els.vtoolsPreviewAudio.playbackRate = num;
}
els.vtoolsSpeedPreset?.addEventListener('change', () => syncVtoolsSpeed(els.vtoolsSpeedPreset.value));
els.vtoolsSpeedCustom?.addEventListener('input', () => syncVtoolsSpeed(els.vtoolsSpeedCustom.value));
els.vtoolsSplitOutBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsSplitOutputDir);
});

let vtoolsMediaDuration = 0;
let vtoolsCutPoints = [];
let vtoolsExcludedSegments = new Set();
let vtoolsPreviewStopAt = null;

function getActivePreviewEl() {
  return isAudioToolsMode() ? els.vtoolsPreviewAudio : els.vtoolsPreviewVideo;
}

function formatTimeDetailed(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${rem}`
    : `${String(m).padStart(2, '0')}:${rem}`;
}

function parseTimestampInput(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  if (/^\d+(?:\.\d+)?$/.test(str)) return Number(str);
  const parts = str.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function computeVtoolsSegments() {
  const dur = vtoolsMediaDuration;
  if (!(dur > 0)) return [];
  const method = els.vtoolsSplitMethod?.value || 'equal';
  if (method === 'equal') {
    const n = Math.max(2, Math.min(1000, Number(els.vtoolsSplitCount?.value) || 3));
    const step = dur / n;
    return Array.from({ length: n }, (_, i) => ({
      index: i,
      startSec: Number((i * step).toFixed(3)),
      endSec: Number((i === n - 1 ? dur : (i + 1) * step).toFixed(3)),
      included: true
    }));
  }
  const bounds = [0, ...vtoolsCutPoints.filter((c) => c > 0.05 && c < dur - 0.05), dur];
  const segments = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    segments.push({
      index: i,
      startSec: Number(bounds[i].toFixed(3)),
      endSec: Number(bounds[i + 1].toFixed(3)),
      included: !vtoolsExcludedSegments.has(i)
    });
  }
  return segments;
}

function renderVtoolsTimelineAndSegments() {
  const dur = vtoolsMediaDuration;
  const method = els.vtoolsSplitMethod?.value || 'equal';
  const isCustom = method === 'custom';
  els.vtoolsSplitCountWrap?.classList.toggle('hidden', isCustom || vtoolsMode === 'speed');
  els.vtoolsSegmentsList?.classList.toggle('hidden', !(dur > 0) || vtoolsMode === 'speed');

  const segments = computeVtoolsSegments();
  if (els.vtoolsTimelineSegments && dur > 0) {
    els.vtoolsTimelineSegments.innerHTML = segments.map((seg, i) => {
      const pct = ((seg.endSec - seg.startSec) / dur) * 100;
      return `<div class="vtools-tl-seg ${seg.included ? 'included' : 'excluded'}" style="width:${pct.toFixed(3)}%">${String(i + 1).padStart(2, '0')}</div>`;
    }).join('');
  }

  if (els.vtoolsTimelineMarkers && dur > 0) {
    const markers = isCustom ? vtoolsCutPoints : segments.slice(0, -1).map((s) => s.endSec);
    els.vtoolsTimelineMarkers.innerHTML = markers.map((tSec) => {
      const leftPct = Math.min(100, Math.max(0, (tSec / dur) * 100));
      return `<div class="vtools-tl-marker" style="left:${leftPct.toFixed(3)}%"></div>`;
    }).join('');
  }

  if (els.vtoolsSegmentsList && dur > 0) {
    els.vtoolsSegmentsList.innerHTML = segments.map((seg, idx) => {
      const segDur = seg.endSec - seg.startSec;
      return `
        <div class="vtools-seg-row">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            ${isCustom ? `<input type="checkbox" class="vtools-seg-check" data-seg-idx="${idx}" ${seg.included ? 'checked' : ''} title="${escapeHtml(t('vtools.keepSegLabel'))}" />` : ''}
            <span class="vtools-order-badge">${String(idx + 1).padStart(2, '0')}</span>
            <span class="mono-text">${escapeHtml(`${formatTimeDetailed(seg.startSec)} → ${formatTimeDetailed(seg.endSec)}`)}</span>
            <span class="hint-text">(${segDur.toFixed(1)}s)</span>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-secondary btn-sm vtools-seg-preview" data-start="${seg.startSec}" data-end="${seg.endSec}">${escapeHtml(t('vtools.previewSegBtn'))}</button>
            ${isCustom && idx < segments.length - 1 ? `<button type="button" class="btn btn-secondary btn-sm vtools-seg-delcut" data-cut="${seg.endSec}">${escapeHtml(t('vtools.removeCutBtn'))}</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    els.vtoolsSegmentsList.querySelectorAll('.vtools-seg-check').forEach((cb) => {
      cb.addEventListener('change', () => {
        const i = Number(cb.dataset.segIdx);
        if (cb.checked) vtoolsExcludedSegments.delete(i);
        else vtoolsExcludedSegments.add(i);
        renderVtoolsTimelineAndSegments();
      });
    });

    els.vtoolsSegmentsList.querySelectorAll('.vtools-seg-preview').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mediaEl = getActivePreviewEl();
        if (!mediaEl) return;
        const start = Number(btn.dataset.start);
        const end = Number(btn.dataset.end);
        vtoolsPreviewStopAt = end;
        mediaEl.currentTime = start;
        void mediaEl.play();
      });
    });

    els.vtoolsSegmentsList.querySelectorAll('.vtools-seg-delcut').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cutVal = Number(btn.dataset.cut);
        vtoolsCutPoints = vtoolsCutPoints.filter((c) => Math.abs(c - cutVal) > 0.02);
        vtoolsExcludedSegments.clear();
        renderVtoolsTimelineAndSegments();
      });
    });
  }
}

function resetVtoolsEditor() {
  vtoolsMediaDuration = 0;
  vtoolsCutPoints = [];
  vtoolsExcludedSegments.clear();
  vtoolsPreviewStopAt = null;
  els.vtoolsEditorCard?.classList.add('hidden');
  els.vtoolsSegmentsList?.classList.add('hidden');
  if (els.vtoolsPreviewVideo) { els.vtoolsPreviewVideo.pause(); els.vtoolsPreviewVideo.removeAttribute('src'); els.vtoolsPreviewVideo.classList.add('hidden'); }
  if (els.vtoolsPreviewAudio) { els.vtoolsPreviewAudio.pause(); els.vtoolsPreviewAudio.removeAttribute('src'); els.vtoolsPreviewAudio.classList.add('hidden'); }
}

function addCutPoint(sec) {
  if (!(vtoolsMediaDuration > 0)) return;
  const clamped = Number(Math.min(vtoolsMediaDuration - 0.05, Math.max(0.05, sec)).toFixed(3));
  if (vtoolsCutPoints.some((c) => Math.abs(c - clamped) < 0.08)) return;
  vtoolsCutPoints.push(clamped);
  vtoolsCutPoints.sort((a, b) => a - b);
  vtoolsExcludedSegments.clear();
  if (els.vtoolsSplitMethod) els.vtoolsSplitMethod.value = 'custom';
  renderVtoolsTimelineAndSegments();
}

async function loadVtoolsSplitPreview() {
  const filePath = els.vtoolsSplitFileInput?.value.trim();
  if (!filePath) return;
  hideVtoolsBanner();
  const isAudio = isAudioToolsMode();
  try {
    const endpoint = isAudio ? '/api/video-tools/inspect-audio' : '/api/video-tools/inspect';
    const info = await apiJson(endpoint, {
      method: 'POST',
      body: JSON.stringify({ filePath })
    });
    vtoolsMediaDuration = Number(info.duration) || 0;
    vtoolsCutPoints = [];
    vtoolsExcludedSegments.clear();
    vtoolsPreviewStopAt = null;

    const mediaUrl = `/api/video-tools/media?path=${encodeURIComponent(info.filePath)}`;
    els.vtoolsEditorCard?.classList.remove('hidden');
    if (isAudio) {
      els.vtoolsPreviewVideo?.classList.add('hidden');
      els.vtoolsPreviewAudio?.classList.remove('hidden');
      els.vtoolsPreviewAudio.src = mediaUrl;
    } else {
      els.vtoolsPreviewAudio?.classList.add('hidden');
      els.vtoolsPreviewVideo?.classList.remove('hidden');
      els.vtoolsPreviewVideo.src = mediaUrl;
    }
    if (els.vtoolsPlayheadLabel) {
      els.vtoolsPlayheadLabel.textContent = `00:00.0 / ${formatTimeDetailed(vtoolsMediaDuration)}`;
    }
    syncVtoolsSpeed(els.vtoolsSpeedCustom?.value || 1);
    if (els.vtoolsTimelinePlayhead) els.vtoolsTimelinePlayhead.style.left = '0%';
    renderVtoolsTimelineAndSegments();
  } catch (err) {
    showVtoolsBanner('err', err.message);
  }
}

for (const mediaEl of [els.vtoolsPreviewVideo, els.vtoolsPreviewAudio]) {
  mediaEl?.addEventListener('timeupdate', () => {
    const dur = vtoolsMediaDuration || mediaEl.duration || 0;
    const cur = mediaEl.currentTime || 0;
    if (vtoolsPreviewStopAt !== null && cur >= vtoolsPreviewStopAt) {
      mediaEl.pause();
      vtoolsPreviewStopAt = null;
    }
    if (els.vtoolsPlayheadLabel) {
      els.vtoolsPlayheadLabel.textContent = `${formatTimeDetailed(cur)} / ${formatTimeDetailed(dur)}`;
    }
    if (els.vtoolsTimelinePlayhead && dur > 0) {
      els.vtoolsTimelinePlayhead.style.left = `${Math.min(100, (cur / dur) * 100).toFixed(2)}%`;
    }
  });
}

els.vtoolsTimelineTrack?.addEventListener('click', (e) => {
  if (!(vtoolsMediaDuration > 0)) return;
  const rect = els.vtoolsTimelineTrack.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  const targetSec = ratio * vtoolsMediaDuration;
  const mediaEl = getActivePreviewEl();
  vtoolsPreviewStopAt = null;
  if (mediaEl) mediaEl.currentTime = targetSec;
});

els.vtoolsSplitLoadPreviewBtn?.addEventListener('click', () => void loadVtoolsSplitPreview());
els.vtoolsSplitMethod?.addEventListener('change', renderVtoolsTimelineAndSegments);
els.vtoolsSplitCount?.addEventListener('input', renderVtoolsTimelineAndSegments);
els.vtoolsAddCutHereBtn?.addEventListener('click', () => {
  const mediaEl = getActivePreviewEl();
  addCutPoint(mediaEl?.currentTime || 0);
});
els.vtoolsSetInBtn?.addEventListener('click', () => {
  const cur = getActivePreviewEl()?.currentTime || 0;
  if (cur > 0.05) {
    addCutPoint(cur);
    vtoolsExcludedSegments.add(0);
    renderVtoolsTimelineAndSegments();
  }
});
els.vtoolsSetOutBtn?.addEventListener('click', () => {
  const cur = getActivePreviewEl()?.currentTime || 0;
  if (cur > 0.05 && cur < vtoolsMediaDuration - 0.05) {
    addCutPoint(cur);
    const segs = computeVtoolsSegments();
    if (segs.length > 0) vtoolsExcludedSegments.add(segs.length - 1);
    renderVtoolsTimelineAndSegments();
  }
});
els.vtoolsClearCutsBtn?.addEventListener('click', () => {
  vtoolsCutPoints = [];
  vtoolsExcludedSegments.clear();
  renderVtoolsTimelineAndSegments();
});
els.vtoolsAddManualCutBtn?.addEventListener('click', () => {
  const sec = parseTimestampInput(els.vtoolsManualCutInput?.value);
  if (sec !== null) {
    addCutPoint(sec);
    els.vtoolsManualCutInput.value = '';
  }
});

els.vtoolsSplitForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const filePath = els.vtoolsSplitFileInput.value.trim();
  const partsCount = Number(els.vtoolsSplitCount.value);
  const method = els.vtoolsSplitMethod?.value || 'equal';
  if (!filePath) return;
  hideVtoolsBanner();

  let customRanges = null;
  if (method === 'custom') {
    const segs = computeVtoolsSegments().filter((s) => s.included);
    if (segs.length === 0) {
      showVtoolsBanner('warn', 'Chưa có đoạn nào được chọn để tách. Hãy đặt điểm cắt hoặc chọn ít nhất 1 đoạn.');
      return;
    }
    customRanges = segs.map((s) => ({ startSec: s.startSec, endSec: s.endSec }));
  }

  const speed = Math.min(4, Math.max(0.25, Number(els.vtoolsSpeedCustom?.value) || 1));

  els.vtoolsSplitStartBtn.disabled = true;
  try {
    if (vtoolsMode === 'speed') {
      const job = await apiJson('/api/video-tools/speed', {
        method: 'POST',
        body: JSON.stringify({
          filePath,
          speed,
          outputDir: els.vtoolsSplitOutputDir.value.trim(),
          outputFormat: els.vtoolsSplitAudioFormat?.value || 'mp3'
        })
      });
      vtoolsActiveJobId = job.id;
      renderVtoolsJobState(job);
      subscribeVtoolsJob(job.id);
      els.vtoolsProgressCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const isAudio = vtoolsMode === 'audio_split';
    const endpoint = isAudio ? '/api/video-tools/split-audio' : '/api/video-tools/split';
    const job = await apiJson(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        filePath,
        partsCount,
        ...(customRanges ? { customRanges } : {}),
        speed,
        outputDir: els.vtoolsSplitOutputDir.value.trim(),
        ...(isAudio ? { outputFormat: els.vtoolsSplitAudioFormat?.value || 'mp3' } : {}),
        fastCopy: els.vtoolsSplitFastCopy.checked
      })
    });
    vtoolsActiveJobId = job.id;
    renderVtoolsJobState(job);
    subscribeVtoolsJob(job.id);
    els.vtoolsProgressCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showVtoolsBanner('err', err.message);
  } finally {
    els.vtoolsSplitStartBtn.disabled = false;
  }
});

els.vtoolsMergeBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsMergeFolderInput, {
    extensions: isAudioToolsMode() ? VTOOLS_AUDIO_EXTS : VTOOLS_VIDEO_EXTS
  });
});
els.vtoolsMergeOutBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.vtoolsMergeOutDir);
});

els.vtoolsMergeScanBtn?.addEventListener('click', async () => {
  const folderPath = els.vtoolsMergeFolderInput.value.trim();
  if (!folderPath) return;
  hideVtoolsBanner();
  try {
    const endpoint = isAudioToolsMode() ? '/api/video-tools/scan-merge-audio' : '/api/video-tools/scan-merge';
    const res = await apiJson(endpoint, {
      method: 'POST',
      body: JSON.stringify({ folderPath })
    });
    for (const item of res.items || []) {
      if (!vtoolsMergeItems.some((x) => x.filePath === item.filePath)) {
        vtoolsMergeItems.push(item);
      }
    }
    renderVtoolsMergeList();
  } catch (err) {
    showVtoolsBanner('err', err.message);
  }
});

els.vtoolsMergeAddFileBtn?.addEventListener('click', () => {
  const isAudio = isAudioToolsMode();
  openFolderModal(els.vtoolsMergeFolderInput, {
    extensions: isAudio ? VTOOLS_AUDIO_EXTS : VTOOLS_VIDEO_EXTS,
    onSelectFile: async (filePath) => {
      try {
        const endpoint = isAudio ? '/api/video-tools/inspect-audio' : '/api/video-tools/inspect';
        const item = await apiJson(endpoint, {
          method: 'POST',
          body: JSON.stringify({ filePath })
        });
        vtoolsMergeItems.push(item);
        renderVtoolsMergeList();
      } catch (err) {
        showVtoolsBanner('err', err.message);
      }
    }
  });
});

els.vtoolsMergeClearBtn?.addEventListener('click', () => {
  vtoolsMergeItems = [];
  renderVtoolsMergeList();
});

els.vtoolsMergeStartBtn?.addEventListener('click', async () => {
  if (vtoolsMergeItems.length < 2) return;
  hideVtoolsBanner();
  els.vtoolsMergeStartBtn.disabled = true;
  try {
    const isAudio = vtoolsMode === 'audio_merge';
    const endpoint = isAudio ? '/api/video-tools/merge-audio' : '/api/video-tools/merge';
    const job = await apiJson(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        filePaths: vtoolsMergeItems.map((i) => i.filePath),
        outputDir: els.vtoolsMergeOutDir.value.trim(),
        outputName: els.vtoolsMergeOutName.value.trim() || (isAudio ? 'merged_audio' : 'merged_video'),
        ...(isAudio ? { outputFormat: els.vtoolsMergeAudioFormat?.value || 'mp3' } : {})
      })
    });
    vtoolsActiveJobId = job.id;
    renderVtoolsJobState(job);
    subscribeVtoolsJob(job.id);
    els.vtoolsProgressCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showVtoolsBanner('err', err.message);
  } finally {
    els.vtoolsMergeStartBtn.disabled = vtoolsMergeItems.length < 2;
  }
});

els.vtoolsCancelBtn?.addEventListener('click', async () => {
  if (!vtoolsActiveJobId) return;
  try {
    await apiJson(`/api/video-tools/jobs/${encodeURIComponent(vtoolsActiveJobId)}/cancel`, { method: 'POST' });
  } catch (err) {
    showVtoolsBanner('err', err.message);
  }
});

els.vtoolsOpenFolderBtn?.addEventListener('click', async () => {
  if (!vtoolsOutputFolder) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: vtoolsOutputFolder })
    });
  } catch (err) {
    showVtoolsBanner('err', err.message);
  }
});

setVideoToolsMode('split');
renderVtoolsMergeList();

/* Video & Image Compression Tab */
let compressScanResult = null;
const selectedCompressPaths = new Set();
let compressActiveJobId = null;
let compressOutputFolder = null;
let compressEventSource = null;
let compressPollTimer = null;

function formatBytesHuman(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function updateCompressFormVisibility() {
  els.compressTargetMbWrap?.classList.toggle('hidden', els.compressVideoMode?.value !== 'target_mb');
  els.compressCustomOutputWrap?.classList.toggle('hidden', els.compressOutputMode?.value !== 'custom');
}
els.compressVideoMode?.addEventListener('change', updateCompressFormVisibility);
els.compressOutputMode?.addEventListener('change', updateCompressFormVisibility);
updateCompressFormVisibility();

function showCompressBanner(kind, msg) {
  if (!els.compressAlertBanner) return;
  els.compressAlertBanner.className = `alert-banner ${kind}`;
  els.compressAlertBanner.textContent = msg;
  els.compressAlertBanner.classList.remove('hidden');
}

function hideCompressBanner() {
  els.compressAlertBanner?.classList.add('hidden');
}

function updateCompressSelectionUI() {
  if (!compressScanResult) return;
  const total = compressScanResult.items.length;
  const sel = compressScanResult.items.filter((i) => selectedCompressPaths.has(i.filePath)).length;
  if (els.compressMasterCheckbox) {
    els.compressMasterCheckbox.checked = total > 0 && sel === total;
    els.compressMasterCheckbox.indeterminate = sel > 0 && sel < total;
  }
  if (els.compressStartBtn) els.compressStartBtn.disabled = sel === 0;
}

function renderCompressResults(scan) {
  els.compressResultsSection?.classList.remove('hidden');
  if (els.compressSummaryStats) {
    els.compressSummaryStats.textContent = `${scan.totalFiles} file (${scan.videoCount} video, ${scan.imageCount} ảnh) · ${formatBytesHuman(scan.totalBytes)}`;
  }

  if (scan.items.length === 0) {
    els.compressTableBody.innerHTML = `<tr><td colspan="5" class="hint-text">${escapeHtml(t('compress.noFiles'))}</td></tr>`;
    updateCompressSelectionUI();
    return;
  }

  els.compressTableBody.innerHTML = scan.items.map((item) => {
    const checked = selectedCompressPaths.has(item.filePath);
    const infoText = item.kind === 'video'
      ? `${item.width}×${item.height} · ${formatDurationSec(item.duration)}`
      : 'Ảnh';
    const badge = item.kind === 'video'
      ? '<span class="status-pill status-info">VIDEO</span>'
      : '<span class="status-pill status-ok">IMAGE</span>';
    return `
      <tr>
        <td><input type="checkbox" class="compress-row-cb" data-path="${escapeHtml(item.filePath)}" ${checked ? 'checked' : ''} /></td>
        <td class="mono-text">${escapeHtml(item.relativePath)}</td>
        <td>${badge}</td>
        <td class="mono-text">${escapeHtml(formatBytesHuman(item.sizeBytes))}</td>
        <td class="hint-text">${escapeHtml(infoText)}</td>
      </tr>
    `;
  }).join('');

  els.compressTableBody.querySelectorAll('.compress-row-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.checked) selectedCompressPaths.add(cb.dataset.path);
      else selectedCompressPaths.delete(cb.dataset.path);
      updateCompressSelectionUI();
    });
  });

  updateCompressSelectionUI();
}

function stopCompressSubscription() {
  if (compressEventSource) {
    compressEventSource.close();
    compressEventSource = null;
  }
  if (compressPollTimer) {
    clearInterval(compressPollTimer);
    compressPollTimer = null;
  }
}

function renderCompressJobState(job) {
  els.compressProgressCard?.classList.remove('hidden');
  if (els.compressOverallBar) els.compressOverallBar.style.width = `${job.overallPercent || 0}%`;
  if (els.compressOverallLabel) els.compressOverallLabel.textContent = `${job.overallPercent || 0}%`;

  const finished = ['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(job.status);
  if (els.compressCancelBtn) els.compressCancelBtn.disabled = finished || job.status === 'cancelling';

  if (finished && job.outputRoot && job.completedCount > 0) {
    compressOutputFolder = job.outputRoot;
    els.compressOpenFolderBtn?.classList.remove('hidden');
  } else {
    els.compressOpenFolderBtn?.classList.add('hidden');
  }

  if (els.compressJobItemsList) {
    els.compressJobItemsList.innerHTML = job.items.map((item) => {
      const statusMap = {
        pending: ['status-neutral', t('job.status.pending')],
        running: ['status-warn', `${item.percent || 0}%`],
        done: ['status-ok', t('job.status.done')],
        failed: ['status-err', item.error || t('job.status.failed')],
        cancelled: ['status-neutral', t('job.status.cancelled')]
      };
      const [cls, label] = statusMap[item.status] || ['status-neutral', item.status];
      let sizeDelta = formatBytesHuman(item.beforeBytes);
      if (item.status === 'done' && item.afterBytes > 0) {
        const savedPct = item.beforeBytes > 0
          ? Math.round(((item.beforeBytes - item.afterBytes) / item.beforeBytes) * 100)
          : 0;
        sizeDelta = `${formatBytesHuman(item.beforeBytes)} → ${formatBytesHuman(item.afterBytes)} (${savedPct >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct)}%`})`;
      }
      return `
        <div class="job-item-row">
          <div>
            <div class="mono-text">${escapeHtml(item.relativePath)}</div>
            <div class="hint-text">${escapeHtml(sizeDelta)}</div>
          </div>
          <span class="status-pill ${cls}">${escapeHtml(label)}</span>
        </div>
      `;
    }).join('');
  }

  if (job.status === 'completed' || job.status === 'completed_with_errors') {
    const saved = Math.max(0, (job.totalBeforeBytes || 0) - (job.totalAfterBytes || 0));
    const pct = job.totalBeforeBytes > 0 ? Math.round((saved / job.totalBeforeBytes) * 100) : 0;
    showCompressBanner(
      job.status === 'completed' ? 'ok' : 'warn',
      `${t('compress.doneSummary')} ${formatBytesHuman(saved)} (-${pct}%) · ${job.outputRoot}`
    );
  } else if (job.status === 'failed') {
    showCompressBanner('err', t('printer.exportFailed'));
  } else if (job.status === 'cancelled') {
    showCompressBanner('warn', t('vtools.cancelled'));
  }
}

els.compressBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.compressTargetInput, {
    extensions: [...VTOOLS_VIDEO_EXTS, ...PRINTER_IMAGE_EXTS]
  });
});
els.compressCustomOutputBrowseBtn?.addEventListener('click', () => {
  openFolderModal(els.compressCustomOutputDir);
});

els.compressScanForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const targetPath = els.compressTargetInput.value.trim();
  if (!targetPath) return;
  hideCompressBanner();
  els.compressScanBtn.disabled = true;
  try {
    const scan = await apiJson('/api/compress/scan', {
      method: 'POST',
      body: JSON.stringify({
        targetPath,
        includeSubfolders: els.compressIncludeSubfolders.checked,
        mediaFilter: els.compressMediaFilter.value,
        outputMode: els.compressOutputMode.value,
        customOutputDir: els.compressCustomOutputDir.value.trim()
      })
    });
    compressScanResult = scan;
    selectedCompressPaths.clear();
    for (const item of scan.items) selectedCompressPaths.add(item.filePath);
    renderCompressResults(scan);
  } catch (err) {
    showCompressBanner('err', err.message);
  } finally {
    els.compressScanBtn.disabled = false;
  }
});

els.compressSelectAllBtn?.addEventListener('click', () => {
  if (!compressScanResult) return;
  for (const item of compressScanResult.items) selectedCompressPaths.add(item.filePath);
  renderCompressResults(compressScanResult);
});
els.compressClearSelBtn?.addEventListener('click', () => {
  selectedCompressPaths.clear();
  if (compressScanResult) renderCompressResults(compressScanResult);
});
els.compressMasterCheckbox?.addEventListener('change', () => {
  if (!compressScanResult) return;
  if (els.compressMasterCheckbox.checked) {
    for (const item of compressScanResult.items) selectedCompressPaths.add(item.filePath);
  } else {
    selectedCompressPaths.clear();
  }
  renderCompressResults(compressScanResult);
});

els.compressStartBtn?.addEventListener('click', async () => {
  if (!compressScanResult) return;
  const filePaths = Array.from(selectedCompressPaths);
  if (filePaths.length === 0) return;

  hideCompressBanner();
  stopCompressSubscription();
  try {
    const job = await apiJson('/api/compress/start', {
      method: 'POST',
      body: JSON.stringify({
        targetPath: els.compressTargetInput.value.trim(),
        filePaths,
        includeSubfolders: els.compressIncludeSubfolders.checked,
        mediaFilter: els.compressMediaFilter.value,
        outputMode: els.compressOutputMode.value,
        customOutputDir: els.compressCustomOutputDir.value.trim(),
        videoMode: els.compressVideoMode.value,
        targetSizeMb: Number(els.compressTargetMb.value) || 25,
        videoMaxHeight: Number(els.compressVideoMaxHeight.value) || 0,
        imageQuality: Number(els.compressImageQuality.value) || 80,
        imageFormat: els.compressImageFormat.value,
        imageMaxSide: Number(els.compressImageMaxSide.value) || 0,
        normalizeNames: els.compressNormalizeNames.checked
      })
    });
    compressActiveJobId = job.id;
    renderCompressJobState(job);
    els.compressProgressCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const es = new EventSource(`/api/compress/jobs/${encodeURIComponent(job.id)}/events`);
    compressEventSource = es;
    const onPayload = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.id) renderCompressJobState(data);
        else if (data.item && compressScanResult) {
          // Refresh full state from item_update
          const listEl = els.compressJobItemsList;
          if (listEl) {
            void apiJson(`/api/compress/jobs/${encodeURIComponent(job.id)}`)
              .then(renderCompressJobState)
              .catch(() => {});
          }
        }
      } catch { /* ignore */ }
    };
    es.addEventListener('job_update', onPayload);
    es.addEventListener('item_update', onPayload);
    es.addEventListener('job_done', (ev) => {
      onPayload(ev);
      stopCompressSubscription();
    });
    es.onerror = () => {
      stopCompressSubscription();
      compressPollTimer = setInterval(async () => {
        try {
          const fresh = await apiJson(`/api/compress/jobs/${encodeURIComponent(job.id)}`);
          renderCompressJobState(fresh);
          if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(fresh.status)) {
            stopCompressSubscription();
          }
        } catch {
          stopCompressSubscription();
        }
      }, 1000);
    };
  } catch (err) {
    showCompressBanner('err', err.message);
  }
});

els.compressCancelBtn?.addEventListener('click', async () => {
  if (!compressActiveJobId) return;
  try {
    await apiJson(`/api/compress/jobs/${encodeURIComponent(compressActiveJobId)}/cancel`, { method: 'POST' });
  } catch (err) {
    showCompressBanner('err', err.message);
  }
});

els.compressOpenFolderBtn?.addEventListener('click', async () => {
  if (!compressOutputFolder) return;
  try {
    await apiJson('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ folderPath: compressOutputFolder })
    });
  } catch (err) {
    showCompressBanner('err', err.message);
  }
});
