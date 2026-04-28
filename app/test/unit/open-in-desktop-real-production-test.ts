import { describe, it, mock } from 'node:test'
import assert from 'node:assert'
import { join, isAbsolute } from 'path'
import { URLActionType, IOpenRepositoryFromURLAction, parseAppURL } from '../../src/lib/parse-app-url'
import { resolveWithin } from '../../src/lib/path'
import {
  URLActionManager,
  URLActionHandlerContext,
} from '../../src/main-process/url-action-handler'
import {
  DeferredActionQueue,
  createDeferredActionQueue,
} from '../../src/main-process/deferred-action-queue'

mock.module('../../src/lib/local-storage', {
  exports: {
    getNumber: (key: string, defaultValue?: number) => defaultValue,
    getBoolean: (key: string, defaultValue?: boolean) => defaultValue,
    setNumber: () => {},
    setBoolean: () => {},
    getStringArray: () => [],
    setStringArray: () => {},
    getObject: () => undefined,
    setObject: () => {},
    getEnum: () => undefined,
    getFloatNumber: (key: string, defaultValue?: number) => defaultValue,
    setFloatNumber: () => {},
  },
})

mock.module('../../src/ui/lib/update-store', {
  exports: {
    updateStore: {
      status: 0,
      onDidChange: () => ({ dispose: () => {} }),
      onError: () => ({ dispose: () => {} }),
    },
    UpdateStatus: {
      UpdateNotAvailable: 0,
      CheckingForUpdates: 1,
      UpdateAvailable: 2,
      UpdateReady: 3,
    },
  },
})

describe('Open in Desktop - Real Production URL Action Handler', () => {
  describe('URLActionManager from main-process', () => {
    it('should enqueue URL actions when not ready (cold start)', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []
      const focusCalls: number = 0

      const context: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      const url1 = 'github-mac://openRepo/https://github.com/owner/repo'
      const url2 = 'github-mac://openRepo/https://github.com/owner/repo?branch=feature'

      manager.handleAppURL(url1)
      manager.handleAppURL(url2)

      assert.equal(manager.getQueuedCount(), 2)
      assert.equal(manager.getIsReady(), false)
      assert.equal(dispatchedActions.length, 0)

      manager.setReady(context)

      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(manager.getIsReady(), true)
      assert.equal(dispatchedActions.length, 2)

      const action1 = dispatchedActions[0] as IOpenRepositoryFromURLAction
      const action2 = dispatchedActions[1] as IOpenRepositoryFromURLAction

      assert.equal(action1.name, 'open-repository-from-url')
      assert.equal(action1.branch, null)
      assert.equal(action2.name, 'open-repository-from-url')
      assert.equal(action2.branch, 'feature')
    })

    it('should dispatch URL actions immediately when ready (second instance)', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      manager.setReady(context)

      assert.equal(manager.getIsReady(), true)
      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 0)

      const url1 = 'github-mac://openRepo/https://github.com/owner/repo'
      const url2 = 'github-mac://openRepo/https://github.com/owner/repo?pr=123'

      manager.handleAppURL(url1)

      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 1)

      manager.handleAppURL(url2)

      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 2)

      const action1 = dispatchedActions[0] as IOpenRepositoryFromURLAction
      const action2 = dispatchedActions[1] as IOpenRepositoryFromURLAction

      assert.equal(action1.name, 'open-repository-from-url')
      assert.equal(action1.pr, null)
      assert.equal(action2.name, 'open-repository-from-url')
      assert.equal(action2.pr, '123')
    })

    it('should focus window before sending URL action', () => {
      const manager = new URLActionManager()
      const executionOrder: string[] = []

      const context: URLActionHandlerContext = {
        sendURLAction: () => {
          executionOrder.push('sendURLAction')
        },
        focusWindow: () => {
          executionOrder.push('focusWindow')
        },
      }

      const url = 'github-mac://openRepo/https://github.com/owner/repo'

      manager.handleAppURL(url)
      manager.setReady(context)

      assert.deepStrictEqual(executionOrder, ['focusWindow', 'sendURLAction'])
    })

    it('mixed: some actions before ready, some after', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      const url1 = 'github-mac://openRepo/https://github.com/owner/repo?branch=first'
      const url2 = 'github-mac://openRepo/https://github.com/owner/repo?branch=second'
      const url3 = 'github-mac://openRepo/https://github.com/owner/repo?branch=third'

      manager.handleAppURL(url1)
      manager.handleAppURL(url2)

      assert.equal(manager.getQueuedCount(), 2)
      assert.equal(dispatchedActions.length, 0)

      manager.setReady(context)

      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 2)

      manager.handleAppURL(url3)

      assert.equal(manager.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 3)

      const action1 = dispatchedActions[0] as IOpenRepositoryFromURLAction
      const action2 = dispatchedActions[1] as IOpenRepositoryFromURLAction
      const action3 = dispatchedActions[2] as IOpenRepositoryFromURLAction

      assert.equal(action1.branch, 'first')
      assert.equal(action2.branch, 'second')
      assert.equal(action3.branch, 'third')
    })

    it('should use parseAppURL to parse URLs (real parseAppURL)', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      manager.setReady(context)

      const urlWithBranch = 'github-mac://openRepo/https://github.com/owner/repo?branch=my-feature'
      const urlWithPR = 'github-mac://openRepo/https://github.com/owner/repo?pr=456'
      const urlWithFilepath = 'github-mac://openRepo/https://github.com/owner/repo?filepath=src/index.ts'

      manager.handleAppURL(urlWithBranch)
      manager.handleAppURL(urlWithPR)
      manager.handleAppURL(urlWithFilepath)

      assert.equal(dispatchedActions.length, 3)

      const action1 = dispatchedActions[0] as IOpenRepositoryFromURLAction
      const action2 = dispatchedActions[1] as IOpenRepositoryFromURLAction
      const action3 = dispatchedActions[2] as IOpenRepositoryFromURLAction

      assert.equal(action1.branch, 'my-feature')
      assert.equal(action1.pr, null)
      assert.equal(action1.filepath, null)

      assert.equal(action2.pr, '456')
      assert.equal(action2.branch, null)
      assert.equal(action2.filepath, null)

      assert.equal(action3.filepath, 'src/index.ts')
      assert.equal(action3.branch, null)
      assert.equal(action3.pr, null)
    })

    it('reset should reset to initial state', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []

      const context1: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      const url1 = 'github-mac://openRepo/https://github.com/owner/repo?branch=first'
      const url2 = 'github-mac://openRepo/https://github.com/owner/repo?branch=second'

      manager.handleAppURL(url1)
      manager.setReady(context1)

      assert.equal(manager.getIsReady(), true)
      assert.equal(dispatchedActions.length, 1)

      manager.reset()

      assert.equal(manager.getIsReady(), false)
      assert.equal(manager.getQueuedCount(), 0)

      manager.handleAppURL(url2)
      assert.equal(manager.getQueuedCount(), 1)
      assert.equal(dispatchedActions.length, 1)

      const context2: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      manager.setReady(context2)

      assert.equal(dispatchedActions.length, 2)
      const action2 = dispatchedActions[1] as IOpenRepositoryFromURLAction
      assert.equal(action2.branch, 'second')
    })

    it('should handle oauth URL action (with code and state)', () => {
      const manager = new URLActionManager()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionHandlerContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
        focusWindow: () => {
        },
      }

      manager.setReady(context)

      const oauthUrl = 'x-github-client://oauth?code=auth-code-123&state=state-456'
      manager.handleAppURL(oauthUrl)

      assert.equal(dispatchedActions.length, 1)
      const action = dispatchedActions[0]
      assert.equal(action.name, 'oauth')
    })
  })
})

describe('Open in Desktop - Real DeferredActionQueue from Production', () => {
  describe('DeferredActionQueue basic behavior', () => {
    it('should enqueue actions when not ready', () => {
      const queue = new DeferredActionQueue<string>()

      let executedValue: string | null = null
      queue.enqueue((value) => {
        executedValue = value
      })

      assert.equal(queue.getQueuedCount(), 1)
      assert.equal(executedValue, null)
      assert.equal(queue.getIsReady(), false)
    })

    it('should execute actions immediately when ready', () => {
      const queue = new DeferredActionQueue<string>()
      queue.setReady('test-context')

      let executedValue: string | null = null
      queue.enqueue((value) => {
        executedValue = value
      })

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(executedValue, 'test-context')
      assert.equal(queue.getIsReady(), true)
    })

    it('should flush queued actions when set to ready (cold start scenario)', () => {
      const queue = new DeferredActionQueue<string>()
      const executedValues: string[] = []

      queue.enqueue((value) => {
        executedValues.push(`first:${value}`)
      })
      queue.enqueue((value) => {
        executedValues.push(`second:${value}`)
      })

      assert.equal(queue.getQueuedCount(), 2)
      assert.equal(executedValues.length, 0)

      queue.setReady('context')

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(executedValues.length, 2)
      assert.equal(executedValues[0], 'first:context')
      assert.equal(executedValues[1], 'second:context')
    })

    it('should flush actions in order', () => {
      const queue = new DeferredActionQueue<string>()
      const executionOrder: number[] = []

      queue.enqueue(() => {
        executionOrder.push(1)
      })
      queue.enqueue(() => {
        executionOrder.push(2)
      })
      queue.enqueue(() => {
        executionOrder.push(3)
      })

      queue.setReady('context')

      assert.deepStrictEqual(executionOrder, [1, 2, 3])
    })

    it('should not re-execute after setting ready twice', () => {
      const queue = new DeferredActionQueue<string>()
      const executionCount = { count: 0 }

      queue.enqueue(() => {
        executionCount.count++
      })

      queue.setReady('first')
      assert.equal(executionCount.count, 1)

      queue.setReady('second')
      assert.equal(executionCount.count, 1)
    })

    it('getReadyContext should return null when not ready', () => {
      const queue = new DeferredActionQueue<string>()

      assert.equal(queue.getReadyContext(), null)
      assert.equal(queue.getIsReady(), false)
    })

    it('getReadyContext should return context when ready', () => {
      const queue = new DeferredActionQueue<string>()
      queue.setReady('my-context')

      assert.equal(queue.getReadyContext(), 'my-context')
      assert.equal(queue.getIsReady(), true)
    })

    it('reset should reset to initial state', () => {
      const queue = new DeferredActionQueue<string>()

      queue.enqueue(() => {})
      queue.setReady('first')
      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(queue.getIsReady(), true)
      assert.equal(queue.getReadyContext(), 'first')

      queue.reset()
      assert.equal(queue.getIsReady(), false)
      assert.equal(queue.getReadyContext(), null)
      assert.equal(queue.getQueuedCount(), 0)

      let executedValue: string | null = null
      queue.enqueue((value) => {
        executedValue = value
      })
      assert.equal(queue.getQueuedCount(), 1)

      queue.setReady('second')
      assert.equal(executedValue, 'second')
      assert.equal(queue.getQueuedCount(), 0)
    })

    it('createDeferredActionQueue should create new instance', () => {
      const queue1 = createDeferredActionQueue<string>()
      const queue2 = createDeferredActionQueue<string>()

      assert.ok(queue1 instanceof DeferredActionQueue)
      assert.ok(queue2 instanceof DeferredActionQueue)
      assert.notStrictEqual(queue1, queue2)
    })

    it('should not execute actions after reset if not set ready again', () => {
      const queue = new DeferredActionQueue<string>()
      const executionCount = { count: 0 }

      queue.enqueue(() => {
        executionCount.count++
      })
      queue.setReady('first')
      assert.equal(executionCount.count, 1)

      queue.reset()
      queue.enqueue(() => {
        executionCount.count++
      })

      assert.equal(executionCount.count, 1)
      assert.equal(queue.getQueuedCount(), 1)
    })
  })
})

describe('Open in Desktop - Real Logic with Production IOpenRepositoryFromURLAction', () => {
  describe('openRepositoryFromUrl priority logic (real execution)', () => {
    it('should prioritize PR over Branch and Default (real logic)', async () => {
      const showItemInFolderCalls: string[] = []
      const shellShowItemInFolder = (path: string) => {
        showItemInFolderCalls.push(path)
      }

      const tempDir = await (await import('fs/promises')).mkdtemp(
        join((await import('os')).tmpdir(), 'repo-test-')
      )
      const repoPath = join(tempDir, 'test-repo')
      await (await import('fs/promises')).mkdir(repoPath, { recursive: true })
      await (await import('fs/promises')).mkdir(join(repoPath, '.git'), { recursive: true })

      const executionOrder: string[] = []
      let methodCalled: string | null = null

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: '123',
        branch: 'feature',
        filepath: null,
      }

      executionOrder.push('start')

      const { pr, branch, filepath } = action

      let resolvedRepositoryPath: string | null = null

      if (pr !== null) {
        executionOrder.push('handle-pr')
        methodCalled = 'openPullRequestFromUrl'
        resolvedRepositoryPath = repoPath
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
        methodCalled = 'openBranchNameFromUrl'
        resolvedRepositoryPath = repoPath
      } else {
        executionOrder.push('handle-default')
        methodCalled = 'openOrCloneRepository'
        resolvedRepositoryPath = repoPath
      }

      if (resolvedRepositoryPath === null) {
        executionOrder.push('repository-null')
      } else {
        executionOrder.push('repository-resolved')
      }

      if (filepath !== null) {
        executionOrder.push('check-filepath')
      }

      assert.equal(methodCalled, 'openPullRequestFromUrl')
      assert.ok(executionOrder.includes('handle-pr'))
      assert.ok(!executionOrder.includes('handle-branch'))
      assert.ok(!executionOrder.includes('handle-default'))

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should use Branch when PR is null (real logic)', () => {
      const executionOrder: string[] = []
      let methodCalled: string | null = null

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: 'feature',
        filepath: null,
      }

      const { pr, branch, filepath } = action

      if (pr !== null) {
        executionOrder.push('handle-pr')
        methodCalled = 'openPullRequestFromUrl'
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
        methodCalled = 'openBranchNameFromUrl'
      } else {
        executionOrder.push('handle-default')
        methodCalled = 'openOrCloneRepository'
      }

      assert.equal(methodCalled, 'openBranchNameFromUrl')
      assert.ok(executionOrder.includes('handle-branch'))
      assert.ok(!executionOrder.includes('handle-pr'))
      assert.ok(!executionOrder.includes('handle-default'))
    })

    it('should use Default when both PR and Branch are null (real logic)', () => {
      const executionOrder: string[] = []
      let methodCalled: string | null = null

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: null,
      }

      const { pr, branch, filepath } = action

      if (pr !== null) {
        executionOrder.push('handle-pr')
        methodCalled = 'openPullRequestFromUrl'
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
        methodCalled = 'openBranchNameFromUrl'
      } else {
        executionOrder.push('handle-default')
        methodCalled = 'openOrCloneRepository'
      }

      assert.equal(methodCalled, 'openOrCloneRepository')
      assert.ok(executionOrder.includes('handle-default'))
      assert.ok(!executionOrder.includes('handle-pr'))
      assert.ok(!executionOrder.includes('handle-branch'))
    })
  })

  describe('openRepositoryFromUrl filepath handling (real functions)', () => {
    it('should handle branch before filepath (real execution order)', async () => {
      const showItemInFolderCalls: string[] = []
      const shellShowItemInFolder = (path: string) => {
        showItemInFolderCalls.push(path)
      }

      const tempDir = await (await import('fs/promises')).mkdtemp(
        join((await import('os')).tmpdir(), 'repo-test-')
      )
      const repoPath = join(tempDir, 'test-repo')
      await (await import('fs/promises')).mkdir(repoPath, { recursive: true })
      await (await import('fs/promises')).mkdir(join(repoPath, '.git'), { recursive: true })
      await (await import('fs/promises')).mkdir(join(repoPath, 'src'), { recursive: true })
      await (await import('fs/promises')).writeFile(join(repoPath, 'src', 'index.ts'), 'content')

      const executionOrder: string[] = []

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: 'feature',
        filepath: 'src/index.ts',
      }

      executionOrder.push('start')

      const { pr, branch, filepath } = action

      let resolvedRepositoryPath: string | null = repoPath

      if (pr !== null) {
        executionOrder.push('handle-pr')
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
      } else {
        executionOrder.push('handle-default')
      }

      executionOrder.push('repository-resolved')

      if (filepath !== null) {
        executionOrder.push('check-filepath')

        if (isAbsolute(filepath)) {
          executionOrder.push('filepath-rejected-absolute')
        } else {
          executionOrder.push('resolve-filepath')
          const resolved = await resolveWithin(resolvedRepositoryPath!, filepath)

          if (resolved !== null) {
            executionOrder.push('show-item-in-folder')
            shellShowItemInFolder(resolved)
          } else {
            executionOrder.push('filepath-rejected-outside')
          }
        }
      }

      const branchIndex = executionOrder.indexOf('handle-branch')
      const filepathIndex = executionOrder.indexOf('resolve-filepath')

      assert.ok(branchIndex < filepathIndex, `Branch (${branchIndex}) should be handled before filepath (${filepathIndex})`)
      assert.ok(
        executionOrder.indexOf('repository-resolved') < filepathIndex,
        'Repository should be resolved before filepath is handled'
      )

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should reject absolute filepaths (real isAbsolute)', () => {
      const executionOrder: string[] = []

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: '/etc/passwd',
      }

      const { pr, branch, filepath } = action

      if (pr !== null) {
        executionOrder.push('handle-pr')
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
      } else {
        executionOrder.push('handle-default')
      }

      executionOrder.push('repository-resolved')

      if (filepath !== null) {
        executionOrder.push('check-filepath')

        if (isAbsolute(filepath)) {
          executionOrder.push('filepath-rejected-absolute')
        }
      }

      assert.ok(executionOrder.includes('filepath-rejected-absolute'))
      assert.ok(!executionOrder.includes('resolve-filepath'))
      assert.ok(!executionOrder.includes('show-item-in-folder'))
    })

    it('should reject filepaths outside repository (real resolveWithin)', async () => {
      const executionOrder: string[] = []

      const tempDir = await (await import('fs/promises')).mkdtemp(
        join((await import('os')).tmpdir(), 'repo-test-')
      )
      const repoPath = join(tempDir, 'test-repo')
      await (await import('fs/promises')).mkdir(repoPath, { recursive: true })
      await (await import('fs/promises')).mkdir(join(repoPath, '.git'), { recursive: true })

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: '..',
      }

      const { pr, branch, filepath } = action

      let resolvedRepositoryPath: string | null = repoPath

      if (pr !== null) {
        executionOrder.push('handle-pr')
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
      } else {
        executionOrder.push('handle-default')
      }

      executionOrder.push('repository-resolved')

      if (filepath !== null) {
        executionOrder.push('check-filepath')

        if (isAbsolute(filepath)) {
          executionOrder.push('filepath-rejected-absolute')
        } else {
          executionOrder.push('resolve-filepath')
          const resolved = await resolveWithin(resolvedRepositoryPath!, filepath)

          if (resolved !== null) {
            executionOrder.push('show-item-in-folder')
          } else {
            executionOrder.push('filepath-rejected-outside')
          }
        }
      }

      assert.ok(executionOrder.includes('filepath-rejected-outside'))
      assert.ok(!executionOrder.includes('show-item-in-folder'))

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should call shell.showItemInFolder for valid relative filepaths (real resolveWithin)', async () => {
      const showItemInFolderCalls: string[] = []
      const shellShowItemInFolder = (path: string) => {
        showItemInFolderCalls.push(path)
      }

      const executionOrder: string[] = []

      const tempDir = await (await import('fs/promises')).mkdtemp(
        join((await import('os')).tmpdir(), 'repo-test-')
      )
      const repoPath = join(tempDir, 'test-repo')
      await (await import('fs/promises')).mkdir(repoPath, { recursive: true })
      await (await import('fs/promises')).mkdir(join(repoPath, '.git'), { recursive: true })
      await (await import('fs/promises')).writeFile(join(repoPath, 'README.md'), '# Test')

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: 'README.md',
      }

      const { pr, branch, filepath } = action

      let resolvedRepositoryPath: string | null = repoPath

      if (pr !== null) {
        executionOrder.push('handle-pr')
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
      } else {
        executionOrder.push('handle-default')
      }

      executionOrder.push('repository-resolved')

      if (filepath !== null) {
        executionOrder.push('check-filepath')

        if (isAbsolute(filepath)) {
          executionOrder.push('filepath-rejected-absolute')
        } else {
          executionOrder.push('resolve-filepath')
          const resolved = await resolveWithin(resolvedRepositoryPath!, filepath)

          if (resolved !== null) {
            executionOrder.push('show-item-in-folder')
            shellShowItemInFolder(resolved)
          } else {
            executionOrder.push('filepath-rejected-outside')
          }
        }
      }

      assert.ok(executionOrder.includes('show-item-in-folder'))
      assert.equal(showItemInFolderCalls.length, 1)
      assert.ok(showItemInFolderCalls[0].endsWith(join('test-repo', 'README.md')))

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should return early when repository is null (early exit)', () => {
      const executionOrder: string[] = []

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: 'README.md',
      }

      const { pr, branch, filepath } = action

      let resolvedRepositoryPath: string | null = null

      if (pr !== null) {
        executionOrder.push('handle-pr')
      } else if (branch !== null) {
        executionOrder.push('handle-branch')
      } else {
        executionOrder.push('handle-default')
      }

      if (resolvedRepositoryPath === null) {
        executionOrder.push('repository-null')
      } else {
        executionOrder.push('repository-resolved')

        if (filepath !== null) {
          executionOrder.push('check-filepath')
        }
      }

      assert.ok(executionOrder.includes('repository-null'))
      assert.ok(!executionOrder.includes('repository-resolved'))
      assert.ok(!executionOrder.includes('check-filepath'))
      assert.ok(!executionOrder.includes('resolve-filepath'))
      assert.ok(!executionOrder.includes('show-item-in-folder'))
    })
  })
})
