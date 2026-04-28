import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  matchGitHubRepository,
  urlMatchesRemote,
  urlMatchesCloneURL,
  getRepositoryMatchType,
  findRepositoryByUrl,
  RepositoryMatchType,
} from '../../src/lib/repository-matching'
import {
  parseAppURL,
  IOpenRepositoryFromURLAction,
} from '../../src/lib/parse-app-url'
import { resolveWithin } from '../../src/lib/path'
import { Account } from '../../src/models/account'
import { GitHubRepository } from '../../src/models/github-repository'
import { Repository } from '../../src/models/repository'
import { gitHubRepoFixture } from '../helpers/github-repo-builder'
import { join, basename } from 'path'
import { promises } from 'fs'
import { tmpdir } from 'os'

const { rm, mkdtemp, mkdir, writeFile } = promises

describe('repository-matching', () => {
  describe('matchGitHubRepository', () => {
    it('matches HTTPS URLs', () => {
      const accounts = [
        new Account(
          'alovelace',
          'https://api.github.com',
          '',
          [],
          '',
          1,
          '',
          'free'
        ),
      ]
      const repo = matchGitHubRepository(
        accounts,
        'https://github.com/someuser/somerepo.git'
      )
      assert(repo !== null)
      assert.equal(repo.name, 'somerepo')
      assert.equal(repo.owner, 'someuser')
    })

    it('matches HTTPS URLs without the git extension', () => {
      const accounts = [
        new Account(
          'alovelace',
          'https://api.github.com',
          '',
          [],
          '',
          1,
          '',
          'free'
        ),
      ]
      const repo = matchGitHubRepository(
        accounts,
        'https://github.com/someuser/somerepo'
      )
      assert(repo !== null)
      assert.equal(repo.name, 'somerepo')
      assert.equal(repo.owner, 'someuser')
    })

    it('matches git URLs', () => {
      const accounts = [
        new Account(
          'alovelace',
          'https://api.github.com',
          '',
          [],
          '',
          1,
          '',
          'free'
        ),
      ]
      const repo = matchGitHubRepository(
        accounts,
        'git:github.com/someuser/somerepo.git'
      )
      assert(repo !== null)
      assert.equal(repo.name, 'somerepo')
      assert.equal(repo.owner, 'someuser')
    })

    it('matches SSH URLs', () => {
      const accounts = [
        new Account(
          'alovelace',
          'https://api.github.com',
          '',
          [],
          '',
          1,
          '',
          'free'
        ),
      ]
      const repo = matchGitHubRepository(
        accounts,
        'git@github.com:someuser/somerepo.git'
      )
      assert(repo !== null)
      assert.equal(repo.name, 'somerepo')
      assert.equal(repo.owner, 'someuser')
    })

    it(`doesn't match if there aren't any users with that endpoint`, () => {
      const accounts = [
        new Account(
          'alovelace',
          'https://github.babbageinc.com',
          '',
          [],
          '',
          1,
          '',
          'free'
        ),
      ]
      const repo = matchGitHubRepository(
        accounts,
        'https://github.com/someuser/somerepo.git'
      )
      assert(repo === null)
    })
  })

  describe('urlMatchesRemote', () => {
    describe('with HTTPS remote', () => {
      const remote = {
        name: 'origin',
        url: 'https://github.com/shiftkey/desktop',
      }
      const remoteWithSuffix = {
        name: 'origin',
        url: 'https://github.com/shiftkey/desktop.git',
      }

      it('does not match null', () => {
        assert(!urlMatchesRemote(null, remoteWithSuffix))
      })

      it('matches cloneURL from API', () => {
        const cloneURL = 'https://github.com/shiftkey/desktop.git'
        assert(urlMatchesRemote(cloneURL, remoteWithSuffix))
      })

      it('matches cloneURL from API with different casing', () => {
        const cloneURL = 'https://GITHUB.COM/SHIFTKEY/DESKTOP.git'
        assert(urlMatchesRemote(cloneURL, remoteWithSuffix))
      })

      it('matches cloneURL from API without suffix', () => {
        const cloneURL = 'https://github.com/shiftkey/desktop.git'
        assert(urlMatchesRemote(cloneURL, remote))
      })

      it('matches htmlURL from API', () => {
        const htmlURL = 'https://github.com/shiftkey/desktop'
        assert(urlMatchesRemote(htmlURL, remoteWithSuffix))
      })

      it('matches htmlURL from API with different casing', () => {
        const htmlURL = 'https://GITHUB.COM/SHIFTKEY/DESKTOP'
        assert(urlMatchesRemote(htmlURL, remoteWithSuffix))
      })

      it('matches htmlURL from API without suffix', () => {
        const htmlURL = 'https://github.com/shiftkey/desktop'
        assert(urlMatchesRemote(htmlURL, remote))
      })
    })

    describe('with SSH remote', () => {
      const remote = {
        name: 'origin',
        url: 'git@github.com:shiftkey/desktop.git',
      }
      it('does not match null', () => {
        assert(!urlMatchesRemote(null, remote))
      })

      it('matches cloneURL from API', () => {
        const cloneURL = 'https://github.com/shiftkey/desktop.git'
        assert(urlMatchesRemote(cloneURL, remote))
      })

      it('matches htmlURL from API', () => {
        const htmlURL = 'https://github.com/shiftkey/desktop'
        assert(urlMatchesRemote(htmlURL, remote))
      })
    })
  })

  describe('cloneUrlMatches', () => {
    const repository = gitHubRepoFixture({
      name: 'desktop',
      owner: 'shiftkey',
      isPrivate: false,
    })

    const repositoryWithoutCloneURL: GitHubRepository = {
      dbID: 1,
      name: 'desktop',
      fullName: 'shiftkey/desktop',
      cloneURL: null,
      owner: {
        login: 'shiftkey',
        id: 1234,
        endpoint: 'https://api.github.com/',
      },
      isPrivate: false,
      htmlURL: 'https://github.com/shiftkey/desktop',
      parent: null,
      endpoint: 'https://api.github.com/',
      fork: true,
      hash: 'whatever',
      issuesEnabled: true,
      isArchived: false,
      permissions: null,
    }

    it('returns true for exact match', () => {
      assert.equal(
        urlMatchesCloneURL(
          'https://github.com/shiftkey/desktop.git',
          repository
        ),
        true
      )
    })

    it(`returns true when URL doesn't have a .git suffix`, () => {
      assert.equal(
        urlMatchesCloneURL('https://github.com/shiftkey/desktop', repository),
        true
      )
    })

    it(`returns false when URL belongs to a different owner`, () => {
      assert.equal(
        urlMatchesCloneURL(
          'https://github.com/outofambit/desktop.git',
          repository
        ),
        false
      )
    })

    it(`returns false if GitHub repository does't have a cloneURL set`, () => {
      assert.equal(
        urlMatchesCloneURL(
          'https://github.com/shiftkey/desktop',
          repositoryWithoutCloneURL
        ),
        false
      )
    })
  })

  describe('getRepositoryMatchType', () => {
    it('returns origin when URL matches origin repository', () => {
      const upstreamRepo = gitHubRepoFixture({
        owner: 'upstream',
        name: 'repo',
      })
      const localRepo = new Repository('/path/to/repo', 1, upstreamRepo, false)
      const url = 'https://github.com/upstream/repo'

      assert.equal(
        getRepositoryMatchType(localRepo, url),
        'origin' as RepositoryMatchType
      )
    })

    it('returns upstream when URL matches parent repository (fork)', () => {
      const upstreamRepo = gitHubRepoFixture({
        owner: 'upstream',
        name: 'repo',
      })
      const forkRepo = gitHubRepoFixture({
        owner: 'user',
        name: 'repo',
        parent: upstreamRepo,
      })
      const localFork = new Repository('/path/to/fork', 1, forkRepo, false)
      const url = 'https://github.com/upstream/repo'

      assert.equal(
        getRepositoryMatchType(localFork, url),
        'upstream' as RepositoryMatchType
      )
    })

    it('returns none when URL does not match', () => {
      const repo = gitHubRepoFixture({
        owner: 'user',
        name: 'repo',
      })
      const localRepo = new Repository('/path/to/repo', 1, repo, false)
      const url = 'https://github.com/other/other-repo'

      assert.equal(
        getRepositoryMatchType(localRepo, url),
        'none' as RepositoryMatchType
      )
    })

    it('returns none for non-GitHub repository', () => {
      const localRepo = new Repository('/path/to/repo', 1, null, false)
      const url = 'https://github.com/user/repo'

      assert.equal(
        getRepositoryMatchType(localRepo, url),
        'none' as RepositoryMatchType
      )
    })
  })

  describe('findRepositoryByUrl', () => {
    const upstreamGitHubRepo = gitHubRepoFixture({
      owner: 'upstream',
      name: 'repo',
    })
    const forkGitHubRepo = gitHubRepoFixture({
      owner: 'user',
      name: 'repo',
      parent: upstreamGitHubRepo,
    })

    const upstreamLocalRepo = new Repository(
      '/path/to/upstream',
      1,
      upstreamGitHubRepo,
      false
    )
    const forkLocalRepo = new Repository(
      '/path/to/fork',
      2,
      forkGitHubRepo,
      false
    )

    it('prefers origin match over upstream match', () => {
      const repos = [forkLocalRepo, upstreamLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result !== undefined)
      assert.equal(result.path, '/path/to/upstream')
    })

    it('returns upstream match when no origin match exists', () => {
      const repos = [forkLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result !== undefined)
      assert.equal(result.path, '/path/to/fork')
    })

    it('returns fork when URL matches fork origin', () => {
      const repos = [forkLocalRepo, upstreamLocalRepo]
      const url = 'https://github.com/user/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result !== undefined)
      assert.equal(result.path, '/path/to/fork')
    })

    it('returns undefined when multiple origin matches exist', () => {
      const anotherUpstreamGitHubRepo = gitHubRepoFixture({
        owner: 'upstream',
        name: 'repo',
      })
      const anotherUpstreamLocalRepo = new Repository(
        '/path/to/another-upstream',
        3,
        anotherUpstreamGitHubRepo,
        false
      )

      const repos = [upstreamLocalRepo, anotherUpstreamLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result === undefined)
    })

    it('returns undefined when multiple upstream matches exist', () => {
      const anotherForkGitHubRepo = gitHubRepoFixture({
        owner: 'another-user',
        name: 'repo',
        parent: upstreamGitHubRepo,
      })
      const anotherForkLocalRepo = new Repository(
        '/path/to/another-fork',
        3,
        anotherForkGitHubRepo,
        false
      )

      const repos = [forkLocalRepo, anotherForkLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result === undefined)
    })

    it('returns undefined when no matches exist', () => {
      const otherGitHubRepo = gitHubRepoFixture({
        owner: 'other',
        name: 'other-repo',
      })
      const otherLocalRepo = new Repository(
        '/path/to/other',
        3,
        otherGitHubRepo,
        false
      )

      const repos = [otherLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result === undefined)
    })

    it('correctly handles scenario: fork + upstream both exist, URL points to upstream', () => {
      const repos = [forkLocalRepo, upstreamLocalRepo]
      const url = 'https://github.com/upstream/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result !== undefined)
      assert.equal(result.path, '/path/to/upstream')
      assert.notEqual(result.path, '/path/to/fork')
    })

    it('correctly handles scenario: fork + upstream both exist, URL points to fork', () => {
      const repos = [forkLocalRepo, upstreamLocalRepo]
      const url = 'https://github.com/user/repo'

      const result = findRepositoryByUrl(repos, url)

      assert(result !== undefined)
      assert.equal(result.path, '/path/to/fork')
      assert.notEqual(result.path, '/path/to/upstream')
    })
  })

  describe('open-repository-from-url integration', () => {
    it('full flow: URL with filepath opens correct repository and resolves filepath', async () => {
      const tempDir = await mkdtemp(join(tmpdir(), 'open-repo-test-'))

      try {
        const upstreamRepoPath = join(tempDir, 'upstream-repo')
        const forkRepoPath = join(tempDir, 'fork-repo')

        await mkdir(upstreamRepoPath)
        await mkdir(forkRepoPath)

        const upstreamFile = join(upstreamRepoPath, 'upstream-file.txt')
        const forkFile = join(forkRepoPath, 'fork-file.txt')

        await writeFile(upstreamFile, 'upstream content')
        await writeFile(forkFile, 'fork content')

        const upstreamGitHubRepo = gitHubRepoFixture({
          owner: 'upstream',
          name: 'repo',
        })
        const forkGitHubRepo = gitHubRepoFixture({
          owner: 'user',
          name: 'repo',
          parent: upstreamGitHubRepo,
        })

        const upstreamLocalRepo = new Repository(
          upstreamRepoPath,
          1,
          upstreamGitHubRepo,
          false
        )
        const forkLocalRepo = new Repository(
          forkRepoPath,
          2,
          forkGitHubRepo,
          false
        )

        const repos = [forkLocalRepo, upstreamLocalRepo]

        const openInDesktopUrl =
          'github-mac://openRepo/https://github.com/upstream/repo?filepath=upstream-file.txt'

        const action = parseAppURL(openInDesktopUrl)

        assert.equal(action.name, 'open-repository-from-url')

        const openAction = action as IOpenRepositoryFromURLAction
        assert.equal(openAction.url, 'https://github.com/upstream/repo')
        assert.equal(openAction.filepath, 'upstream-file.txt')

        const matchedRepo = findRepositoryByUrl(repos, openAction.url)

        assert(matchedRepo !== undefined)
        assert.equal(matchedRepo.path, upstreamRepoPath)
        assert.notEqual(matchedRepo.path, forkRepoPath)

        if (openAction.filepath !== null) {
          const resolved = await resolveWithin(matchedRepo.path, openAction.filepath)

          assert(resolved !== null)
          assert.equal(resolved, upstreamFile)
        }
      } finally {
        await rm(tempDir, { recursive: true })
      }
    })

    it('full flow: fork repository matched when URL points to fork, not upstream', async () => {
      const tempDir = await mkdtemp(join(tmpdir(), 'open-repo-test-'))

      try {
        const upstreamRepoPath = join(tempDir, 'upstream-repo')
        const forkRepoPath = join(tempDir, 'fork-repo')

        await mkdir(upstreamRepoPath)
        await mkdir(forkRepoPath)

        const upstreamFile = join(upstreamRepoPath, 'upstream-file.txt')
        const forkFile = join(forkRepoPath, 'fork-file.txt')

        await writeFile(upstreamFile, 'upstream content')
        await writeFile(forkFile, 'fork content')

        const upstreamGitHubRepo = gitHubRepoFixture({
          owner: 'upstream',
          name: 'repo',
        })
        const forkGitHubRepo = gitHubRepoFixture({
          owner: 'user',
          name: 'repo',
          parent: upstreamGitHubRepo,
        })

        const upstreamLocalRepo = new Repository(
          upstreamRepoPath,
          1,
          upstreamGitHubRepo,
          false
        )
        const forkLocalRepo = new Repository(
          forkRepoPath,
          2,
          forkGitHubRepo,
          false
        )

        const repos = [upstreamLocalRepo, forkLocalRepo]

        const openInDesktopUrl =
          'github-mac://openRepo/https://github.com/user/repo?filepath=fork-file.txt'

        const action = parseAppURL(openInDesktopUrl)

        assert.equal(action.name, 'open-repository-from-url')

        const openAction = action as IOpenRepositoryFromURLAction
        assert.equal(openAction.url, 'https://github.com/user/repo')
        assert.equal(openAction.filepath, 'fork-file.txt')

        const matchedRepo = findRepositoryByUrl(repos, openAction.url)

        assert(matchedRepo !== undefined)
        assert.equal(matchedRepo.path, forkRepoPath)
        assert.notEqual(matchedRepo.path, upstreamRepoPath)

        if (openAction.filepath !== null) {
          const resolved = await resolveWithin(matchedRepo.path, openAction.filepath)

          assert(resolved !== null)
          assert.equal(resolved, forkFile)
        }
      } finally {
        await rm(tempDir, { recursive: true })
      }
    })

    it('full flow: filepath from wrong repository does not resolve in matched repository', async () => {
      const tempDir = await mkdtemp(join(tmpdir(), 'open-repo-test-'))

      try {
        const upstreamRepoPath = join(tempDir, 'upstream-repo')
        const forkRepoPath = join(tempDir, 'fork-repo')

        await mkdir(upstreamRepoPath)
        await mkdir(forkRepoPath)

        const upstreamFile = join(upstreamRepoPath, 'only-in-upstream.txt')
        const forkFile = join(forkRepoPath, 'only-in-fork.txt')

        await writeFile(upstreamFile, 'only upstream has this')
        await writeFile(forkFile, 'only fork has this')

        const upstreamGitHubRepo = gitHubRepoFixture({
          owner: 'upstream',
          name: 'repo',
        })
        const forkGitHubRepo = gitHubRepoFixture({
          owner: 'user',
          name: 'repo',
          parent: upstreamGitHubRepo,
        })

        const upstreamLocalRepo = new Repository(
          upstreamRepoPath,
          1,
          upstreamGitHubRepo,
          false
        )
        const forkLocalRepo = new Repository(
          forkRepoPath,
          2,
          forkGitHubRepo,
          false
        )

        const repos = [forkLocalRepo, upstreamLocalRepo]

        const openInDesktopUrl =
          'github-mac://openRepo/https://github.com/upstream/repo?filepath=only-in-fork.txt'

        const action = parseAppURL(openInDesktopUrl)
        const openAction = action as IOpenRepositoryFromURLAction

        const matchedRepo = findRepositoryByUrl(repos, openAction.url)

        assert(matchedRepo !== undefined)
        assert.equal(matchedRepo.path, upstreamRepoPath)

        if (openAction.filepath !== null) {
          const resolved = await resolveWithin(matchedRepo.path, openAction.filepath)

          assert(resolved === null)
        }
      } finally {
        await rm(tempDir, { recursive: true })
      }
    })

    it('same repo name different owners: only correct owner is matched', () => {
      const repo1 = gitHubRepoFixture({
        owner: 'owner1',
        name: 'my-project',
      })
      const repo2 = gitHubRepoFixture({
        owner: 'owner2',
        name: 'my-project',
      })

      const localRepo1 = new Repository('/path/to/owner1/my-project', 1, repo1, false)
      const localRepo2 = new Repository('/path/to/owner2/my-project', 2, repo2, false)

      const repos = [localRepo1, localRepo2]

      const matchedForOwner1 = findRepositoryByUrl(
        repos,
        'https://github.com/owner1/my-project'
      )
      assert(matchedForOwner1 !== undefined)
      assert.equal(matchedForOwner1.path, '/path/to/owner1/my-project')

      const matchedForOwner2 = findRepositoryByUrl(
        repos,
        'https://github.com/owner2/my-project'
      )
      assert(matchedForOwner2 !== undefined)
      assert.equal(matchedForOwner2.path, '/path/to/owner2/my-project')
    })
  })
})
