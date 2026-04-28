import { describe, it, mock } from 'node:test'
import assert from 'node:assert'
import { resolve } from 'path'

describe('openRepositoryFromUrl integration test', () => {
  mock.module('desktop-notifications', {
    exports: {
      initializeNotifications: () => {},
      showNotification: async () => null,
      closeNotification: () => {},
      terminateNotifications: () => {},
      getNotificationsPermission: async () => 0,
      requestNotificationsPermission: async () => false,
      supportsNotifications: () => false,
      supportsNotificationsPermissionRequest: () => false,
      getNotificationSettingsUrl: () => null,
      NotificationCallback: class {},
      onNotificationEvent: () => {},
      DesktopNotificationPermission: { Default: 0, Granted: 1, Denied: 2 },
    },
  })

  mock.module('desktop-notifications/dist/notification-callback', {
    exports: {
      NotificationCallback: class {},
    },
  })

  mock.module('desktop-trampoline', {
    exports: {
      getDesktopAskpassTrampolinePath: () => '/mock/path/desktop-askpass-trampoline',
      getDesktopAskpassTrampolineFilename: () => 'desktop-askpass-trampoline',
      getDesktopCredentialHelperTrampolinePath: () => '/mock/path/desktop-credential-helper-trampoline',
      getDesktopCredentialHelperTrampolineFilename: () => 'desktop-credential-helper-trampoline',
      getSSHWrapperPath: () => '/mock/path/ssh-wrapper',
      getSSHWrapperFilename: () => 'ssh-wrapper',
    },
  })

  mock.module('../../src/ui/lib/install-cli', {
    exports: {
      installCLI: async () => {},
    },
  })

  mock.module('../../src/ui/main-process-proxy', {
    exports: {
      shell: {},
      executeMenuItem: () => {},
      moveToApplicationsFolder: async () => false,
      isWindowFocused: async () => true,
      showOpenDialog: async () => [],
      sendReady: () => {},
      updateMenuState: () => {},
      executeMenuItemById: () => {},
      getAppMenu: () => {},
      invokeContextualMenu: () => {},
      updatePreferredAppMenuItemLabels: () => {},
      focusWindow: () => {},
      selectAllWindowContents: () => {},
      showItemInFolder: () => {},
      showFolderContents: () => {},
      openExternal: () => {},
      moveItemToTrash: () => {},
      getCurrentWindowState: () => {},
      getCurrentWindowZoomFactor: () => {},
      sendDialogDidOpen: () => {},
      setWindowZoomFactor: () => {},
      checkForUpdates: () => {},
      quitAndInstallUpdate: () => {},
      quitApp: () => {},
      onAutoUpdaterError: () => {},
      onAutoUpdaterCheckingForUpdate: () => {},
      onAutoUpdaterUpdateAvailable: () => {},
      onAutoUpdaterUpdateNotAvailable: () => {},
      onAutoUpdaterUpdateDownloaded: () => {},
      onNativeThemeUpdated: () => {},
      onShowInstallingUpdate: () => {},
      setNativeThemeSource: () => {},
      shouldUseDarkColors: () => {},
      minimizeWindow: () => {},
      maximizeWindow: () => {},
      unmaximizeWindow: () => {},
      restoreWindow: () => {},
      closeWindow: () => {},
      isWindowMaximized: () => {},
      getAppleActionOnDoubleClick: () => {},
      showCertificateTrustDialog: () => {},
      getPath: () => {},
      getAppArchitecture: () => {},
      getAppPathProxy: () => {},
      isRunningUnderARM64Translation: () => {},
      sendWillQuitSync: () => {},
      sendWillQuitEvenIfUpdatingSync: () => {},
      sendCancelQuittingSync: () => {},
      moveToApplicationsFolder: () => {},
      getAppMenu: () => {},
      invokeContextualMenu: () => {},
      updatePreferredAppMenuItemLabels: () => {},
      saveGUID: () => {},
      getGUID: () => {},
      showNotification: () => {},
      getNotificationsPermission: () => {},
      requestNotificationsPermission: () => {},
      installWindowsCLI: () => {},
      uninstallWindowsCLI: () => {},
    },
  })

  mock.module('../../src/lib/app-shell', {
    exports: {
      shell: {
        moveItemToTrash: async () => {},
        beep: () => {},
        openExternal: async () => true,
        showItemInFolder: () => {},
        showFolderContents: () => {},
        openPath: async () => '',
      },
      revealInFileManager: () => {},
    },
  })

  mock.module('../../src/lib/stores/app-store', {
    exports: {
      AppStore: class MockAppStore {
        _addRepositories = () => Promise.resolve([])
        loadInitialState = () => Promise.resolve()
        _refreshRepository = () => Promise.resolve()
        _fetch = () => Promise.resolve()
      },
    },
  })

  mock.module('../../src/lib/stores/repository-state-cache', {
    exports: {
      RepositoryStateCache: class MockRepositoryStateCache {
        get = () => ({
          branchesState: {
            allBranches: [],
            tip: { kind: 'Unborn' },
          },
          changesState: {
            workingDirectory: { files: [] },
          },
        })
      },
    },
  })

  mock.module('../../src/lib/stats', {
    exports: {
      StatsStore: class MockStatsStore {
        increment() {}
      },
    },
  })

  mock.module('../../src/lib/stores/commit-status-store', {
    exports: {
      CommitStatusStore: class MockCommitStatusStore {
        constructor() {}
      },
    },
  })

  const inMemoryStorage = new Map<string, string>()
  const mockLocalStorage = {
    getItem: (key: string) => inMemoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => { inMemoryStorage.set(key, String(value)) },
    removeItem: (key: string) => { inMemoryStorage.delete(key) },
    clear: () => { inMemoryStorage.clear() },
    key: (index: number) => {
      const keys = Array.from(inMemoryStorage.keys())
      return index >= 0 && index < keys.length ? keys[index] : null
    },
    get length() { return inMemoryStorage.size },
  }

  ;(globalThis as any).localStorage = mockLocalStorage

  const pathModulePath = resolve(__dirname, '../../src/lib/path')

  const callOrder: string[] = []

  mock.module(pathModulePath, {
    exports: {
      resolveWithin: async (...args: any[]) => {
        callOrder.push('resolveWithin')
        return '/mock/resolved/path'
      },
      isAbsolute: (p: string) => p.startsWith('/'),
      encodePathAsUrl: (path: string) => path,
    },
  })

  it('should call openBranchNameFromUrl before resolveWithin when branch is provided', async () => {
    const mockRepository = { path: '/mock/repo/path' } as any

    const { Dispatcher } = await import('../../src/ui/dispatcher/dispatcher')

    const mockAppStore = {
      _addRepositories: () => Promise.resolve([]),
      loadInitialState: () => Promise.resolve(),
      _refreshRepository: () => Promise.resolve(),
      _fetch: () => Promise.resolve(),
    } as any
    const mockRepositoryStateCache = {
      get: () => ({
        branchesState: {
          allBranches: [],
          tip: { kind: 'Unborn' },
        },
        changesState: {
          workingDirectory: { files: [] },
        },
      }),
    } as any
    const mockStatsStore = {
      increment: () => {},
    } as any
    const mockCommitStatusStore = {} as any

    const dispatcher = new Dispatcher(
      mockAppStore,
      mockRepositoryStateCache,
      mockStatsStore,
      mockCommitStatusStore
    ) as any

    callOrder.length = 0

    dispatcher.openBranchNameFromUrl = async (...args: any[]) => {
      callOrder.push('openBranchNameFromUrl')
      return mockRepository
    }

    dispatcher.openOrCloneRepository = async (...args: any[]) => {
      callOrder.push('openOrCloneRepository')
      return mockRepository
    }

    const actionWithBranch = {
      name: 'open-repository-from-url' as const,
      url: 'https://github.com/test/test',
      branch: 'feature-branch',
      pr: null,
      filepath: 'src/main.ts',
    }

    await dispatcher.openRepositoryFromUrl(actionWithBranch)

    assert.equal(
      callOrder.length,
      2,
      `Should have 2 calls: openBranchNameFromUrl and resolveWithin. Got: ${JSON.stringify(callOrder)}`
    )
    assert.equal(
      callOrder[0],
      'openBranchNameFromUrl',
      `openBranchNameFromUrl should be called first. Call order: ${JSON.stringify(callOrder)}`
    )
    assert.equal(
      callOrder[1],
      'resolveWithin',
      `resolveWithin should be called second. Call order: ${JSON.stringify(callOrder)}`
    )
  })

  it('should call openOrCloneRepository before resolveWithin when branch is null', async () => {
    const mockRepository = { path: '/mock/repo/path' } as any

    const { Dispatcher } = await import('../../src/ui/dispatcher/dispatcher')

    const mockAppStore = {
      _addRepositories: () => Promise.resolve([]),
      loadInitialState: () => Promise.resolve(),
      _refreshRepository: () => Promise.resolve(),
      _fetch: () => Promise.resolve(),
    } as any
    const mockRepositoryStateCache = {
      get: () => ({
        branchesState: {
          allBranches: [],
          tip: { kind: 'Unborn' },
        },
        changesState: {
          workingDirectory: { files: [] },
        },
      }),
    } as any
    const mockStatsStore = {
      increment: () => {},
    } as any
    const mockCommitStatusStore = {} as any

    const dispatcher = new Dispatcher(
      mockAppStore,
      mockRepositoryStateCache,
      mockStatsStore,
      mockCommitStatusStore
    ) as any

    callOrder.length = 0

    dispatcher.openBranchNameFromUrl = async (...args: any[]) => {
      callOrder.push('openBranchNameFromUrl')
      return mockRepository
    }

    dispatcher.openOrCloneRepository = async (...args: any[]) => {
      callOrder.push('openOrCloneRepository')
      return mockRepository
    }

    const actionWithoutBranch = {
      name: 'open-repository-from-url' as const,
      url: 'https://github.com/test/test',
      branch: null,
      pr: null,
      filepath: 'src/main.ts',
    }

    await dispatcher.openRepositoryFromUrl(actionWithoutBranch)

    assert.equal(
      callOrder.length,
      2,
      `Should have 2 calls: openOrCloneRepository and resolveWithin. Got: ${JSON.stringify(callOrder)}`
    )
    assert.equal(
      callOrder[0],
      'openOrCloneRepository',
      `openOrCloneRepository should be called first when branch is null. Call order: ${JSON.stringify(callOrder)}`
    )
    assert.equal(
      callOrder[1],
      'resolveWithin',
      `resolveWithin should be called second. Call order: ${JSON.stringify(callOrder)}`
    )
  })
})
