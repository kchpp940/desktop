import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  openRepositoryFromUrl,
  selectActionHandler,
  IOpenInDesktopHandlerContext,
} from '../../src/lib/open-in-desktop-handler'
import {
  IOpenRepositoryFromURLAction,
  parseAppURL,
} from '../../src/lib/parse-app-url'
import {
  Repository,
  RepositoryWithGitHubRepository,
} from '../../src/models/repository'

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

describe('Open in Desktop Dispatcher Integration', () => {
  describe('selectActionHandler real URL parsing', () => {
    it('should select pull-request handler when pr is present in URL', () => {
      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      assert.equal(action.name, 'open-repository-from-url')
      assert.equal(action.pr, '123')
      assert.equal(selectActionHandler(action), 'pull-request')
    })

    it('should select branch handler when branch is present but pr is not', () => {
      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?branch=feature'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      assert.equal(action.name, 'open-repository-from-url')
      assert.equal(action.branch, 'feature')
      assert.equal(action.pr, null)
      assert.equal(selectActionHandler(action), 'branch')
    })

    it('should select open-or-clone handler when neither pr nor branch is present', () => {
      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      assert.equal(action.name, 'open-repository-from-url')
      assert.equal(action.branch, null)
      assert.equal(action.pr, null)
      assert.equal(selectActionHandler(action), 'open-or-clone')
    })

    it('should prioritize pr over branch when both are present in URL', () => {
      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123&branch=pr%2F123'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      assert.equal(action.name, 'open-repository-from-url')
      assert.equal(action.pr, '123')
      assert.equal(action.branch, 'pr/123')
      assert.equal(selectActionHandler(action), 'pull-request')
    })

    it('should parse filepath from URL', () => {
      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      assert.equal(action.name, 'open-repository-from-url')
      assert.equal(action.filepath, 'src/index.ts')
    })
  })

  describe('openRepositoryFromUrl execution order', () => {
    it('should call handlePullRequest before handleFilepath when pr is present', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockGitHubRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async (url, pr) => {
          callOrder.push(`handlePullRequest:${pr}`)
          return mockRepo
        },
        handleBranch: async () => {
          callOrder.push('handleBranch')
          return null
        },
        handleOpenOrClone: async () => {
          callOrder.push('handleOpenOrClone')
          return null
        },
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123&filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handlePullRequest:123')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
    })

    it('should call handleBranch before handleFilepath when branch is present', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          callOrder.push('handlePullRequest')
          return null
        },
        handleBranch: async (url, branch) => {
          callOrder.push(`handleBranch:${branch}`)
          return mockRepo
        },
        handleOpenOrClone: async () => {
          callOrder.push('handleOpenOrClone')
          return null
        },
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?branch=feature&filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handleBranch:feature')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
    })

    it('should call handleOpenOrClone before handleFilepath when neither pr nor branch is present', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          callOrder.push('handlePullRequest')
          return null
        },
        handleBranch: async () => {
          callOrder.push('handleBranch')
          return null
        },
        handleOpenOrClone: async (url) => {
          callOrder.push('handleOpenOrClone')
          return mockRepo
        },
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handleOpenOrClone')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
    })

    it('should not call handleFilepath when repository is null', async () => {
      const callOrder: string[] = []

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => {
          callOrder.push('handlePullRequest')
          return null
        },
        handleBranch: async () => {
          callOrder.push('handleBranch')
          return null
        },
        handleOpenOrClone: async () => {
          callOrder.push('handleOpenOrClone')
          return null
        },
        handleFilepath: async (repo, filepath) => {
          callOrder.push('handleFilepath')
        },
      }

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 1)
      assert.equal(callOrder[0], 'handleOpenOrClone')
      assert.equal(result.kind, 'no-repository')
      assert.equal(result.repository, null)
    })

    it('should prioritize pr over branch when both are present in URL', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockGitHubRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async (url, pr) => {
          callOrder.push(`handlePullRequest:${pr}`)
          return mockRepo
        },
        handleBranch: async (url, branch) => {
          callOrder.push(`handleBranch:${branch}`)
          return null
        },
        handleOpenOrClone: async () => {
          callOrder.push('handleOpenOrClone')
          return null
        },
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123&branch=pr%2F123'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 1)
      assert.equal(callOrder[0], 'handlePullRequest:123')
    })
  })

  describe('context adapter pattern (same as dispatcher)', () => {
    it('should work with dispatcher-style context adapters', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockRepository('/test/repo')

      class MockDispatcherContext {
        public getOpenInDesktopContext(): IOpenInDesktopHandlerContext {
          return {
            handlePullRequest: this.handlePullRequest.bind(this),
            handleBranch: this.handleBranch.bind(this),
            handleOpenOrClone: this.handleOpenOrClone.bind(this),
            handleFilepath: this.handleFilepath.bind(this),
          }
        }

        private async handlePullRequest(url: string, pr: string): Promise<RepositoryWithGitHubRepository | null> {
          callOrder.push(`dispatcher:handlePullRequest:${pr}`)
          return createMockGitHubRepository('/test/repo')
        }

        private async handleBranch(url: string, branch: string): Promise<Repository | null> {
          callOrder.push(`dispatcher:handleBranch:${branch}`)
          return mockRepo
        }

        private async handleOpenOrClone(url: string): Promise<Repository | null> {
          callOrder.push('dispatcher:handleOpenOrClone')
          return mockRepo
        }

        private async handleFilepath(repository: Repository, filepath: string): Promise<void> {
          callOrder.push(`dispatcher:handleFilepath:${filepath}`)
        }
      }

      const dispatcherContext = new MockDispatcherContext()
      const context = dispatcherContext.getOpenInDesktopContext()

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?branch=feature&filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'dispatcher:handleBranch:feature')
      assert.equal(callOrder[1], 'dispatcher:handleFilepath:src/index.ts')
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

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?filepath=src%2Findex.ts'
      const action = parseAppURL(url) as IOpenRepositoryFromURLAction

      await openRepositoryFromUrl(action, context)

      assert.equal(receivedRepo, mockRepo)
    })
  })

  describe('real URL parsing + handler integration', () => {
    it('should handle full URL with pr and filepath', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockGitHubRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async (url, pr) => {
          callOrder.push(`handlePullRequest:${pr}`)
          return mockRepo
        },
        handleBranch: async () => null,
        handleOpenOrClone: async () => null,
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/desktop/desktop',
        branch: null,
        pr: '123',
        filepath: 'src/index.ts',
      }

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handlePullRequest:123')
      assert.equal(callOrder[1], 'handleFilepath:src/index.ts')
      assert.equal(result.kind, 'filepath-handled')
      assert.equal(result.repository, mockRepo)
    })

    it('should handle full URL with branch and filepath', async () => {
      const callOrder: string[] = []
      const mockRepo = createMockRepository('/test/repo')

      const context: IOpenInDesktopHandlerContext = {
        handlePullRequest: async () => null,
        handleBranch: async (url, branch) => {
          callOrder.push(`handleBranch:${branch}`)
          return mockRepo
        },
        handleOpenOrClone: async () => null,
        handleFilepath: async (repo, filepath) => {
          callOrder.push(`handleFilepath:${filepath}`)
        },
      }

      const action: IOpenRepositoryFromURLAction = {
        name: 'open-repository-from-url',
        url: 'https://github.com/desktop/desktop',
        branch: 'feature-branch',
        pr: null,
        filepath: 'src/components/Button.tsx',
      }

      const result = await openRepositoryFromUrl(action, context)

      assert.equal(callOrder.length, 2)
      assert.equal(callOrder[0], 'handleBranch:feature-branch')
      assert.equal(callOrder[1], 'handleFilepath:src/components/Button.tsx')
      assert.equal(result.kind, 'filepath-handled')
      assert.equal(result.repository, mockRepo)
    })
  })
})
