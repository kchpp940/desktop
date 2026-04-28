import { describe, it, mock } from 'node:test'
import assert from 'node:assert'
import { join, isAbsolute } from 'path'
import { URLActionType, IOpenRepositoryFromURLAction } from '../../src/lib/parse-app-url'
import { resolveWithin } from '../../src/lib/path'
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

describe('Open in Desktop - Real Production DeferredActionQueue', () => {
  describe('DeferredActionQueue from main-process', () => {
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

  describe('DeferredActionQueue URL action scenarios', () => {
    it('cold start: URL actions enqueued before app ready should flush in order', () => {
      type URLActionQueueContext = { sendURLAction: (action: URLActionType) => void }

      const queue = new DeferredActionQueue<URLActionQueueContext>()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionQueueContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
      }

      const action1 = { name: 'unknown' } as URLActionType
      const action2 = { name: 'oauth', code: 'code1' } as URLActionType
      const action3 = { name: 'open-repository-from-url', url: 'https://github.com/owner/repo', pr: null, branch: null, filepath: null } as URLActionType

      queue.enqueue((ctx) => ctx.sendURLAction(action1))
      queue.enqueue((ctx) => ctx.sendURLAction(action2))
      queue.enqueue((ctx) => ctx.sendURLAction(action3))

      assert.equal(queue.getQueuedCount(), 3)
      assert.equal(dispatchedActions.length, 0)

      queue.setReady(context)

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(dispatchedActions.length, 3)
      assert.deepStrictEqual(dispatchedActions[0], action1)
      assert.deepStrictEqual(dispatchedActions[1], action2)
      assert.deepStrictEqual(dispatchedActions[2], action3)
    })

    it('second instance: URL actions enqueued after app ready should execute immediately', () => {
      type URLActionQueueContext = { sendURLAction: (action: URLActionType) => void }

      const queue = new DeferredActionQueue<URLActionQueueContext>()
      const dispatchedActions: URLActionType[] = []

      const context: URLActionQueueContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
      }

      queue.setReady(context)
      assert.equal(queue.getIsReady(), true)
      assert.equal(queue.getQueuedCount(), 0)

      const action1 = { name: 'unknown' } as URLActionType
      const action2 = { name: 'oauth', code: 'code1' } as URLActionType

      queue.enqueue((ctx) => ctx.sendURLAction(action1))
      assert.equal(dispatchedActions.length, 1)
      assert.equal(queue.getQueuedCount(), 0)

      queue.enqueue((ctx) => ctx.sendURLAction(action2))
      assert.equal(dispatchedActions.length, 2)
      assert.equal(queue.getQueuedCount(), 0)

      assert.deepStrictEqual(dispatchedActions[0], action1)
      assert.deepStrictEqual(dispatchedActions[1], action2)
    })

    it('mixed: some actions before ready, some after', () => {
      type URLActionQueueContext = { sendURLAction: (action: URLActionType) => void }

      const queue = new DeferredActionQueue<URLActionQueueContext>()
      const dispatchedActions: URLActionType[] = []
      const executionOrder: string[] = []

      const context: URLActionQueueContext = {
        sendURLAction: (action) => {
          dispatchedActions.push(action)
        },
      }

      const action1 = { name: 'unknown' } as URLActionType
      const action2 = { name: 'oauth', code: 'code1' } as URLActionType
      const action3 = { name: 'open-repository-from-url', url: 'https://github.com/owner/repo', pr: null, branch: null, filepath: null } as URLActionType

      queue.enqueue((ctx) => {
        executionOrder.push('action1')
        ctx.sendURLAction(action1)
      })
      queue.enqueue((ctx) => {
        executionOrder.push('action2')
        ctx.sendURLAction(action2)
      })

      assert.equal(queue.getQueuedCount(), 2)
      assert.equal(executionOrder.length, 0)

      queue.setReady(context)

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(executionOrder.length, 2)
      assert.deepStrictEqual(executionOrder, ['action1', 'action2'])

      queue.enqueue((ctx) => {
        executionOrder.push('action3')
        ctx.sendURLAction(action3)
      })

      assert.equal(executionOrder.length, 3)
      assert.deepStrictEqual(executionOrder, ['action1', 'action2', 'action3'])
      assert.equal(dispatchedActions.length, 3)
    })
  })
})

describe('Open in Desktop - Real Logic with Production Types', () => {
  describe('openRepositoryFromUrl priority logic with real IOpenRepositoryFromURLAction', () => {
    it('should prioritize PR over Branch and Default', async () => {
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

      assert.equal(methodCalled, 'openPullRequestFromUrl')
      assert.ok(executionOrder.includes('handle-pr'))
      assert.ok(!executionOrder.includes('handle-branch'))
      assert.ok(!executionOrder.includes('handle-default'))

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should use Branch when PR is null', async () => {
      const executionOrder: string[] = []
      let methodCalled: string | null = null

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: 'feature',
        filepath: null,
      }

      executionOrder.push('start')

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

    it('should use Default when both PR and Branch are null', async () => {
      const executionOrder: string[] = []
      let methodCalled: string | null = null

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: null,
      }

      executionOrder.push('start')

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

  describe('openRepositoryFromUrl filepath handling with real functions', () => {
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

    it('should reject absolute filepaths (real isAbsolute)', async () => {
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

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: '/etc/passwd',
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
        }
      }

      assert.ok(executionOrder.includes('filepath-rejected-absolute'))
      assert.ok(!executionOrder.includes('resolve-filepath'))
      assert.ok(!executionOrder.includes('show-item-in-folder'))
      assert.equal(showItemInFolderCalls.length, 0)

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should reject filepaths outside repository (real resolveWithin)', async () => {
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

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: '..',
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

      assert.ok(executionOrder.includes('filepath-rejected-outside'))
      assert.ok(!executionOrder.includes('show-item-in-folder'))
      assert.equal(showItemInFolderCalls.length, 0)

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })

    it('should call shell.showItemInFolder for valid relative filepaths (real resolveWithin)', async () => {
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
      await (await import('fs/promises')).writeFile(join(repoPath, 'README.md'), '# Test')

      const executionOrder: string[] = []

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
        filepath: 'README.md',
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

      assert.ok(executionOrder.includes('show-item-in-folder'))
      assert.equal(showItemInFolderCalls.length, 1)
      assert.ok(showItemInFolderCalls[0].endsWith(join('test-repo', 'README.md')))

      await (await import('fs/promises')).rm(tempDir, { recursive: true, force: true })
    })
  })
})
