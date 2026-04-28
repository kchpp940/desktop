import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  openRepositoryFromUrl,
  selectActionHandler,
  IOpenInDesktopHandlerContext,
} from '../../src/lib/open-in-desktop-handler'
import { IOpenRepositoryFromURLAction } from '../../src/lib/parse-app-url'
import {
  Repository,
  RepositoryWithGitHubRepository,
} from '../../src/models/repository'

function createOpenRepositoryAction(options: {
  url: string
  branch?: string | null
  pr?: string | null
  filepath?: string | null
}): IOpenRepositoryFromURLAction {
  return {
    name: 'open-repository-from-url',
    url: options.url,
    branch: options.branch ?? null,
    pr: options.pr ?? null,
    filepath: options.filepath ?? null,
  }
}

function createMockRepository(path: string = '/repo/path'): Repository {
  return {
    id: 1,
    path,
    gitHubRepository: null,
    missing: false,
    isTutorialRepository: false,
  } as Repository
}

function createMockGitHubRepository(
  path: string = '/repo/path'
): RepositoryWithGitHubRepository {
  return {
    id: 1,
    path,
    gitHubRepository: {
      dbID: 1,
      name: 'desktop',
      owner: { login: 'desktop', endpoint: 'https://api.github.com' },
      fullName: 'desktop/desktop',
      cloneURL: 'https://github.com/desktop/desktop.git',
      htmlURL: 'https://github.com/desktop/desktop',
      endpoint: 'https://api.github.com',
      isPrivate: false,
      parent: null,
    },
    missing: false,
    isTutorialRepository: false,
  } as RepositoryWithGitHubRepository
}

describe('open-in-desktop-handler', () => {
  describe('selectActionHandler', () => {
    it('should select pull-request handler when pr is present', () => {
      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
        branch: 'feature-branch',
      })

      const result = selectActionHandler(action)

      assert.equal(result, 'pull-request')
    })

    it('should select branch handler when branch is present but pr is not', () => {
      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        branch: 'feature-branch',
      })

      const result = selectActionHandler(action)

      assert.equal(result, 'branch')
    })

    it('should select open-or-clone handler when neither pr nor branch is present', () => {
      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
      })

      const result = selectActionHandler(action)

      assert.equal(result, 'open-or-clone')
    })

    it('should prioritize pr over branch when both are present', () => {
      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
        branch: 'pr/123',
      })

      const result = selectActionHandler(action)

      assert.equal(result, 'pull-request')
    })
  })

  describe('openRepositoryFromUrl', () => {
    it('should call handlePullRequest when pr is present', async () => {
      let pullRequestCalled = false
      let branchCalled = false
      let openOrCloneCalled = false

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async (url, pr) => {
          pullRequestCalled = true
          assert.equal(url, 'https://github.com/desktop/desktop')
          assert.equal(pr, '123')
          return createMockGitHubRepository()
        },
        handleBranch: async () => {
          branchCalled = true
          return null
        },
        handleOpenOrClone: async () => {
          openOrCloneCalled = true
          return null
        },
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
        branch: 'feature-branch',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(pullRequestCalled, true)
      assert.equal(branchCalled, false)
      assert.equal(openOrCloneCalled, false)
      assert.equal(result.kind, 'success')
      assert.notEqual(result.repository, null)
    })

    it('should call handleBranch when branch is present but pr is not', async () => {
      let pullRequestCalled = false
      let branchCalled = false
      let openOrCloneCalled = false

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          pullRequestCalled = true
          return null
        },
        handleBranch: async (url, branch) => {
          branchCalled = true
          assert.equal(url, 'https://github.com/desktop/desktop')
          assert.equal(branch, 'feature-branch')
          return createMockRepository()
        },
        handleOpenOrClone: async () => {
          openOrCloneCalled = true
          return null
        },
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        branch: 'feature-branch',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(pullRequestCalled, false)
      assert.equal(branchCalled, true)
      assert.equal(openOrCloneCalled, false)
      assert.equal(result.kind, 'success')
    })

    it('should call handleOpenOrClone when neither pr nor branch is present', async () => {
      let pullRequestCalled = false
      let branchCalled = false
      let openOrCloneCalled = false

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          pullRequestCalled = true
          return null
        },
        handleBranch: async () => {
          branchCalled = true
          return null
        },
        handleOpenOrClone: async (url) => {
          openOrCloneCalled = true
          assert.equal(url, 'https://github.com/desktop/desktop')
          return createMockRepository()
        },
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(pullRequestCalled, false)
      assert.equal(branchCalled, false)
      assert.equal(openOrCloneCalled, true)
      assert.equal(result.kind, 'success')
    })

    it('should return no-repository when handlePullRequest returns null', async () => {
      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => null,
        handleBranch: async () => createMockRepository(),
        handleOpenOrClone: async () => createMockRepository(),
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(result.kind, 'no-repository')
      assert.equal(result.repository, null)
    })

    it('should return no-repository when handleBranch returns null', async () => {
      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => createMockGitHubRepository(),
        handleBranch: async () => null,
        handleOpenOrClone: async () => createMockRepository(),
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        branch: 'feature-branch',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(result.kind, 'no-repository')
      assert.equal(result.repository, null)
    })

    it('should return no-repository when handleOpenOrClone returns null', async () => {
      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => createMockGitHubRepository(),
        handleBranch: async () => createMockRepository(),
        handleOpenOrClone: async () => null,
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(result.kind, 'no-repository')
      assert.equal(result.repository, null)
    })

    it('should call handleFilepath after repository is opened and filepath is present', async () => {
      let filepathCalled = false
      let filepathRepo: Repository | null = null
      let filepathPath: string | null = null

      const mockRepo = createMockRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => createMockGitHubRepository(),
        handleBranch: async () => createMockRepository(),
        handleOpenOrClone: async () => mockRepo,
        handleFilepath: async (repo, filepath) => {
          filepathCalled = true
          filepathRepo = repo
          filepathPath = filepath
        },
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        filepath: 'src/index.ts',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(filepathCalled, true)
      assert.equal(filepathRepo, mockRepo)
      assert.equal(filepathPath, 'src/index.ts')
      assert.equal(result.kind, 'filepath-handled')
      assert.equal(result.repository, mockRepo)
    })

    it('should not call handleFilepath when repository is null', async () => {
      let filepathCalled = false

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => null,
        handleBranch: async () => null,
        handleOpenOrClone: async () => null,
        handleFilepath: async () => {
          filepathCalled = true
        },
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        filepath: 'src/index.ts',
      })

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(filepathCalled, false)
      assert.equal(result.kind, 'no-repository')
    })

    it('should prioritize pr over branch when both are present', async () => {
      let pullRequestCalled = false
      let branchCalled = false

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          pullRequestCalled = true
          return createMockGitHubRepository()
        },
        handleBranch: async () => {
          branchCalled = true
          return createMockRepository()
        },
        handleOpenOrClone: async () => createMockRepository(),
        handleFilepath: async () => {},
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
        branch: 'pr/123',
      })

      await openRepositoryFromUrl(action, context)

      assert.equal(pullRequestCalled, true)
      assert.equal(branchCalled, false)
    })

    it('should process filepath only after branch is handled', async () => {
      const callOrder: string[] = []

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => createMockGitHubRepository(),
        handleBranch: async (url, branch) => {
          callOrder.push(`handleBranch:${branch}`)
          return createMockRepository()
        },
        handleOpenOrClone: async () => createMockRepository(),
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        branch: 'feature-branch',
        filepath: 'src/index.ts',
      })

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handleBranch:feature-branch')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
    })

    it('should process filepath only after pr is handled', async () => {
      const callOrder: string[] = []

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async (url, pr) => {
          callOrder.push(`handlePullRequest:${pr}`)
          return createMockGitHubRepository()
        },
        handleBranch: async () => createMockRepository(),
        handleOpenOrClone: async () => createMockRepository(),
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        pr: '123',
        filepath: 'src/index.ts',
      })

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handlePullRequest:123')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
    })

    it('should pass repository to handleFilepath', async () => {
      const mockRepo = createMockRepository('/test/repo/path')
      let receivedRepo: Repository | null = null

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => createMockGitHubRepository(),
        handleBranch: async () => createMockRepository(),
        handleOpenOrClone: async () => mockRepo,
        handleFilepath: async (repo, filepath) => {
          receivedRepo = repo
        },
      }

      const action = createOpenRepositoryAction({
        url: 'https://github.com/desktop/desktop',
        filepath: 'src/index.ts',
      })

      await openRepositoryFromUrl(action, context)

      assert.equal(receivedRepo, mockRepo)
    })
  })
})
