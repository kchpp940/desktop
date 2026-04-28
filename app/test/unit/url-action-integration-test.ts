import { describe, it, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert'
import { createRequire } from 'module'

Object.assign(globalThis, {
  __OAUTH_CLIENT_ID__: 'test-client-id',
  __OAUTH_SECRET__: 'test-secret',
})

import {
  IOpenRepositoryFromURLAction,
} from '../../src/lib/parse-app-url'

function createMockAppStore(): any {
  return {
    _resolveOAuthRequest: async (_action: any): Promise<void> => {
      return Promise.resolve()
    },
    getState: () => ({ repositories: [] }),
    _selectRepository: async () => {},
    _showPopup: async () => {},
    _completeOpenInDesktop: async (fn: () => any) => fn(),
    _clone: () => ({ promise: Promise.resolve(true), repository: null }),
    _addRepositories: async () => [],
  }
}

function createMockRepositoryStateCache(): any {
  return {
    get: () => ({
      branchesState: { tip: { kind: 'Valid', branch: { tip: { sha: '' } } } },
      changesState: { conflictState: null },
    }),
    updateChangesState: () => {},
    updateBranchesState: () => {},
    updateMultiCommitOperationState: () => {},
  }
}

function createMockStatsStore(): any {
  return {
    increment: () => {},
    recordOperationSuccessfulWithConflicts: () => {},
  }
}

function createMockCommitStatusStore(): any {
  return {}
}

function createOpenRepoAction(
  url: string,
  options?: {
    branch?: string | null
    pr?: string | null
    filepath?: string | null
  }
): IOpenRepositoryFromURLAction {
  return {
    name: 'open-repository-from-url',
    url,
    branch: options?.branch ?? null,
    pr: options?.pr ?? null,
    filepath: options?.filepath ?? null,
  }
}

function setupLocalStorageMock(): void {
  const localStorageMap = new Map<string, string>()
  const mockLocalStorage = {
    getItem: (key: string) => localStorageMap.get(key) ?? null,
    setItem: (key: string, value: string) => localStorageMap.set(key, value),
    removeItem: (key: string) => localStorageMap.delete(key),
    clear: () => localStorageMap.clear(),
    get length() {
      return localStorageMap.size
    },
    key: (index: number) => Array.from(localStorageMap.keys())[index] ?? null,
  }

  if (!(globalThis as any).localStorage) {
    ;(globalThis as any).localStorage = mockLocalStorage
  }
  if (!(globalThis as any).window) {
    ;(globalThis as any).window = { localStorage: mockLocalStorage }
  } else if (!(globalThis as any).window.localStorage) {
    ;(globalThis as any).window.localStorage = mockLocalStorage
  }
}

mock.module('../../src/ui/lib/update-store', {
  exports: {
    updateStore: {
      state: {
        status: 'up-to-date',
      },
    },
    UpdateStatus: {
      'up-to-date': 'up-to-date',
    },
  },
})

describe('URL Action Integration Tests (Real Dispatcher)', () => {
  let capturedUnhandledRejections: Array<Error> = []
  let originalListeners: Array<(...args: any[]) => void>
  let DispatcherClass: any = null

  beforeEach(async () => {
    capturedUnhandledRejections = []
    originalListeners = process.listeners('unhandledRejection')
    process.removeAllListeners('unhandledRejection')
    
    const listener = (reason: any) => {
      if (reason instanceof Error) {
        capturedUnhandledRejections.push(reason)
      } else if (typeof reason === 'string') {
        capturedUnhandledRejections.push(new Error(reason))
      } else {
        capturedUnhandledRejections.push(new Error(String(reason)))
      }
    }
    process.on('unhandledRejection', listener)

    setupLocalStorageMock()

    if (!DispatcherClass) {
      const require = createRequire(import.meta.url)
      const dispatcherModule = require('../../src/ui/dispatcher/dispatcher')
      DispatcherClass = dispatcherModule.Dispatcher
    }
  })

  afterEach(() => {
    process.removeAllListeners('unhandledRejection')
    for (const listener of originalListeners) {
      process.on('unhandledRejection', listener)
    }
  })

  function createRealDispatcher(): any {
    if (!DispatcherClass) {
      throw new Error('DispatcherClass not initialized')
    }

    const mockAppStore = createMockAppStore()
    const mockRepositoryStateCache = createMockRepositoryStateCache()
    const mockStatsStore = createMockStatsStore()
    const mockCommitStatusStore = createMockCommitStatusStore()

    return new DispatcherClass(
      mockAppStore,
      mockRepositoryStateCache,
      mockStatsStore,
      mockCommitStatusStore
    )
  }

  describe('dispatchURLAction open-repository-from-url behavior', () => {
    it('should NOT await openRepositoryFromUrl (BUG)', async () => {
      const dispatcher = createRealDispatcher()
      const dispatcherAny = dispatcher as any

      let openRepositoryFromUrlCalled = false
      let openRepositoryFromUrlResolved = false
      let openRepositoryFromUrlPromise: Promise<void> | null = null

      const originalOpenRepositoryFromUrl = dispatcherAny['openRepositoryFromUrl']
      
      dispatcherAny['openRepositoryFromUrl'] = async (_action: IOpenRepositoryFromURLAction): Promise<void> => {
        openRepositoryFromUrlCalled = true
        openRepositoryFromUrlPromise = new Promise<void>((resolve) => {
          setTimeout(() => {
            openRepositoryFromUrlResolved = true
            resolve()
          }, 100)
        })
        return openRepositoryFromUrlPromise
      }

      try {
        const action = createOpenRepoAction('https://github.com/owner/repo')

        const start = Date.now()
        await dispatcher.dispatchURLAction(action)
        const elapsed = Date.now() - start

        assert.ok(openRepositoryFromUrlCalled, 'openRepositoryFromUrl should be called')
        
        assert.ok(
          elapsed < 50,
          `dispatchURLAction should NOT wait (elapsed: ${elapsed}ms, should be < 50ms)`
        )

        assert.equal(
          openRepositoryFromUrlResolved,
          false,
          'BUG: openRepositoryFromUrl should NOT be resolved when dispatchURLAction returns (no await)'
        )

        if (openRepositoryFromUrlPromise) {
          await openRepositoryFromUrlPromise
          assert.equal(
            openRepositoryFromUrlResolved,
            true,
            'openRepositoryFromUrl should resolve eventually'
          )
        }
      } finally {
        dispatcherAny['openRepositoryFromUrl'] = originalOpenRepositoryFromUrl
      }
    })

    it('openRepositoryFromUrl errors should become unhandled rejections (BUG)', async () => {
      const dispatcher = createRealDispatcher()
      const dispatcherAny = dispatcher as any

      const testError = new Error('Test: openRepositoryFromUrl rejected')
      let openRepositoryFromUrlCalled = false
      let openRepositoryFromUrlPromise: Promise<void> | null = null

      const originalOpenRepositoryFromUrl = dispatcherAny['openRepositoryFromUrl']
      
      dispatcherAny['openRepositoryFromUrl'] = async (_action: IOpenRepositoryFromURLAction): Promise<void> => {
        openRepositoryFromUrlCalled = true
        openRepositoryFromUrlPromise = new Promise<void>((_resolve, reject) => {
          setTimeout(() => {
            reject(testError)
          }, 50)
        })
        return openRepositoryFromUrlPromise
      }

      try {
        const action = createOpenRepoAction('https://github.com/owner/repo')

        let dispatchError: Error | null = null
        try {
          await dispatcher.dispatchURLAction(action)
        } catch (e) {
          dispatchError = e as Error
        }

        assert.ok(openRepositoryFromUrlCalled, 'openRepositoryFromUrl should be called')
        
        assert.equal(
          dispatchError,
          null,
          'BUG: dispatchURLAction should NOT throw (error is unhandled because no await)'
        )

        if (openRepositoryFromUrlPromise) {
          let promiseError: Error | null = null
          try {
            await openRepositoryFromUrlPromise
          } catch (e) {
            promiseError = e as Error
          }
          assert.notEqual(promiseError, null, 'Promise should reject')
          assert.equal(promiseError?.message, testError.message, 'Error should match')
        }

        await new Promise(resolve => setTimeout(resolve, 100))

        assert.ok(
          capturedUnhandledRejections.length > 0,
          'BUG: Rejection should become unhandled rejection'
        )
        assert.ok(
          capturedUnhandledRejections.some(e => e.message === testError.message),
          'BUG: The specific error should be in unhandled rejections'
        )
      } finally {
        dispatcherAny['openRepositoryFromUrl'] = originalOpenRepositoryFromUrl
      }
    })
  })
})
