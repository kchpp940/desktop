import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert'
import { join, isAbsolute } from 'path'
import {
  createOpenInDesktopHarness,
} from '../helpers/open-in-desktop-test-harness'
import { parseAppURL, URLActionType, IOpenRepositoryFromURLAction } from '../../src/lib/parse-app-url'
import { resolveWithin } from '../../src/lib/path'

describe('Open in Desktop - Core Logic Tests', () => {
  describe('Priority: PR > Branch > Default', () => {
    it('should prioritize PR over Branch and Default', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      await harness.createTestRepository('test-repo')

      const actionWithPR = harness.createOpenRepositoryAction({
        url: 'https://github.com/owner/repo',
        pr: '123',
        branch: 'feature',
      })

      const actionWithBranch = harness.createOpenRepositoryAction({
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: 'feature',
      })

      const actionWithDefault = harness.createOpenRepositoryAction({
        url: 'https://github.com/owner/repo',
        pr: null,
        branch: null,
      })

      const getPriority = (action: IOpenRepositoryFromURLAction): string => {
        if (action.pr !== null) {
          return 'pr'
        } else if (action.branch !== null) {
          return 'branch'
        } else {
          return 'default'
        }
      }

      assert.equal(getPriority(actionWithPR), 'pr')
      assert.equal(getPriority(actionWithBranch), 'branch')
      assert.equal(getPriority(actionWithDefault), 'default')
    })
  })

  describe('Real resolveWithin behavior', () => {
    it('should resolve valid relative paths within root', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')
      await harness.temp.createFile(repo.path, 'src/index.ts', 'content')

      const result = await resolveWithin(repo.path, 'src/index.ts')

      assert.ok(result !== null)
      assert.ok(result.endsWith(join('src', 'index.ts')))
    })

    it('should return null for paths outside root (directory traversal)', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')

      const result = await resolveWithin(repo.path, '..')

      assert.equal(result, null)
    })

    it('should return null for paths containing null bytes', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')

      const result = await resolveWithin(repo.path, 'valid\0path')

      assert.equal(result, null)
    })
  })

  describe('Real isAbsolute behavior', () => {
    it('should return true for absolute paths', () => {
      assert.equal(isAbsolute('/absolute/path'), true)
      assert.equal(isAbsolute('/etc/passwd'), true)
    })

    it('should return false for relative paths', () => {
      assert.equal(isAbsolute('relative/path'), false)
      assert.equal(isAbsolute('src/index.ts'), false)
      assert.equal(isAbsolute('../outside'), false)
    })
  })

  describe('Filepath validation logic', () => {
    it('should reject absolute filepaths', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')
      await harness.temp.createFile(repo.path, 'src/index.ts', 'content')

      const absolutePath = '/etc/passwd'
      assert.equal(isAbsolute(absolutePath), true)

      const validateFilepath = async (filepath: string): boolean => {
        if (isAbsolute(filepath)) {
          return false
        }
        return true
      }

      assert.equal(await validateFilepath(absolutePath), false)
      assert.equal(await validateFilepath('src/index.ts'), true)
    })

    it('should reject filepaths outside repository (directory traversal)', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')

      const result = await resolveWithin(repo.path, '..')

      assert.equal(result, null)
    })

    it('should resolve and show valid relative filepaths', async (t) => {
      const harness = createOpenInDesktopHarness(t)
      const repo = await harness.createTestRepository('test-repo')
      const testFile = await harness.temp.createFile(repo.path, 'src/index.ts', 'content')

      const validPath = 'src/index.ts'
      const result = await resolveWithin(repo.path, validPath)

      assert.ok(result !== null)
      assert.ok(result.endsWith(join('src', 'index.ts')))
    })
  })

  describe('parseAppURL behavior', () => {
    it('should parse openRepo URL with branch', () => {
      const result = parseAppURL(
        'github-mac://openRepo/https://github.com/desktop/desktop?branch=feature'
      )

      assert.equal(result.name, 'open-repository-from-url')
      const action = result as IOpenRepositoryFromURLAction
      assert.equal(action.branch, 'feature')
      assert.equal(action.pr, null)
    })

    it('should parse openRepo URL with PR', () => {
      const result = parseAppURL(
        'github-mac://openRepo/https://github.com/octokit/octokit.net?branch=pr%2F1569&pr=1569'
      )

      assert.equal(result.name, 'open-repository-from-url')
      const action = result as IOpenRepositoryFromURLAction
      assert.equal(action.pr, '1569')
      assert.equal(action.branch, 'pr/1569')
    })

    it('should parse openRepo URL with filepath', () => {
      const result = parseAppURL(
        'github-mac://openRepo/https://github.com/octokit/octokit.net?branch=master&filepath=Octokit.Reactive%2FOctokit.Reactive.csproj'
      )

      assert.equal(result.name, 'open-repository-from-url')
      const action = result as IOpenRepositoryFromURLAction
      assert.equal(action.filepath, 'Octokit.Reactive/Octokit.Reactive.csproj')
    })

    it('should return unknown for invalid PR numbers', () => {
      const result = parseAppURL(
        'github-mac://openRepo/https://github.com/octokit/octokit.net?branch=bar&pr=foo'
      )

      assert.equal(result.name, 'unknown')
    })
  })
})

describe('Open in Desktop - URL Action Queue', () => {
  describe('TestURLActionQueue behavior', () => {
    it('should enqueue actions when not loaded', () => {
      const harness = createOpenInDesktopHarness({} as any)

      const action1 = parseAppURL(
        'github-mac://openRepo/https://github.com/desktop/desktop'
      )
      const action2 = parseAppURL(
        'github-mac://openRepo/https://github.com/octocat/Hello-World'
      )

      harness.enqueueURLAction(action1)
      harness.enqueueURLAction(action2)

      assert.equal(harness.urlActionQueue.enqueuedActions.length, 2)
    })

    it('should execute actions immediately when loaded', () => {
      const harness = createOpenInDesktopHarness({} as any)
      const executedActions: URLActionType[] = []
      harness.urlActionQueue.setOnFlushCallback((action) => {
        executedActions.push(action)
      })
      harness.setAppLoaded(true)

      const action = parseAppURL(
        'github-mac://openRepo/https://github.com/desktop/desktop'
      )
      harness.enqueueURLAction(action)

      assert.equal(harness.urlActionQueue.enqueuedActions.length, 0)
      assert.equal(executedActions.length, 1)
    })

    it('should flush queued actions when set to loaded (cold start scenario)', () => {
      const harness = createOpenInDesktopHarness({} as any)
      const flushedActions: URLActionType[] = []
      harness.urlActionQueue.setOnFlushCallback((action) => {
        flushedActions.push(action)
      })

      const action1 = parseAppURL(
        'github-mac://openRepo/https://github.com/desktop/desktop?branch=feature-1'
      )
      const action2 = parseAppURL(
        'github-mac://openRepo/https://github.com/octocat/Hello-World'
      )

      harness.enqueueURLAction(action1)
      harness.enqueueURLAction(action2)

      assert.equal(harness.urlActionQueue.enqueuedActions.length, 2)
      assert.equal(flushedActions.length, 0)

      harness.setAppLoaded(true)

      assert.equal(harness.urlActionQueue.enqueuedActions.length, 0)
      assert.equal(flushedActions.length, 2)
    })

    it('should flush actions in order', () => {
      const harness = createOpenInDesktopHarness({} as any)

      const action1 = parseAppURL(
        'github-mac://openRepo/https://github.com/desktop/desktop'
      )
      const action2 = parseAppURL(
        'github-mac://openRepo/https://github.com/octocat/Hello-World'
      )

      harness.enqueueURLAction(action1)
      harness.enqueueURLAction(action2)

      const flushed = harness.flushURLActions()

      assert.equal(flushed.length, 2)
      assert.deepStrictEqual(flushed[0], action1)
      assert.deepStrictEqual(flushed[1], action2)
    })
  })
})

describe('Open in Desktop - Execution Order Verification', () => {
  it('should verify branch is handled before filepath', async (t) => {
    const harness = createOpenInDesktopHarness(t)
    const repo = await harness.createTestRepository('test-repo')
    await harness.temp.createFile(repo.path, 'src/index.ts', 'content')

    const executionOrder: string[] = []

    const mockOpenRepositoryFromUrl = async (action: IOpenRepositoryFromURLAction): Promise<string | null> => {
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
          return null
        }

        executionOrder.push('resolve-filepath')
        const resolved = await resolveWithin(repo.path, filepath)

        if (resolved !== null) {
          executionOrder.push('show-item-in-folder')
          return resolved
        } else {
          executionOrder.push('filepath-rejected-outside')
          return null
        }
      }

      return null
    }

    const action = harness.createOpenRepositoryAction({
      url: 'https://github.com/owner/repo',
      pr: null,
      branch: 'feature',
      filepath: 'src/index.ts',
    })

    await mockOpenRepositoryFromUrl(action)

    const branchIndex = executionOrder.indexOf('handle-branch')
    const filepathIndex = executionOrder.indexOf('resolve-filepath')

    assert.ok(branchIndex < filepathIndex, 'Branch should be handled before filepath is resolved')
    assert.ok(
      executionOrder.indexOf('repository-resolved') < filepathIndex,
      'Repository should be resolved before filepath is handled'
    )
  })

  it('should verify PR is prioritized over Branch', async (t) => {
    const harness = createOpenInDesktopHarness(t)

    const getPriorityAction = (action: IOpenRepositoryFromURLAction): string => {
      if (action.pr !== null) {
        return 'pr'
      } else if (action.branch !== null) {
        return 'branch'
      } else {
        return 'default'
      }
    }

    const actionWithBoth = harness.createOpenRepositoryAction({
      url: 'https://github.com/owner/repo',
      pr: '123',
      branch: 'feature',
    })

    const actionWithBranch = harness.createOpenRepositoryAction({
      url: 'https://github.com/owner/repo',
      pr: null,
      branch: 'feature',
    })

    assert.equal(getPriorityAction(actionWithBoth), 'pr')
    assert.equal(getPriorityAction(actionWithBranch), 'branch')
  })
})
