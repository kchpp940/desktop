import { IOpenRepositoryFromURLAction } from './parse-app-url'
import { Repository, RepositoryWithGitHubRepository } from '../models/repository'

export interface IOpenInDesktopHandlerContext {
  readonly handlePullRequest: (
    url: string,
    pr: string
  ) => Promise<RepositoryWithGitHubRepository | null>

  readonly handleBranch: (
    url: string,
    branch: string
  ) => Promise<Repository | null>

  readonly handleOpenOrClone: (url: string) => Promise<Repository | null>

  readonly handleFilepath: (
    repository: Repository,
    filepath: string
  ) => Promise<void>
}

export interface IOpenInDesktopResult {
  readonly kind: 'success' | 'no-repository' | 'filepath-handled'
  readonly repository: Repository | null
}

export async function openRepositoryFromUrl(
  action: IOpenRepositoryFromURLAction,
  context: IOpenInDesktopHandlerContext
): Promise<IOpenInDesktopResult> {
  const { url, pr, branch, filepath } = action

  let repository: Repository | null

  if (pr !== null) {
    repository = await context.handlePullRequest(url, pr)
  } else if (branch !== null) {
    repository = await context.handleBranch(url, branch)
  } else {
    repository = await context.handleOpenOrClone(url)
  }

  if (repository === null) {
    return { kind: 'no-repository', repository: null }
  }

  if (filepath !== null) {
    await context.handleFilepath(repository, filepath)
    return { kind: 'filepath-handled', repository }
  }

  return { kind: 'success', repository }
}

export function selectActionHandler(
  action: IOpenRepositoryFromURLAction
): 'pull-request' | 'branch' | 'open-or-clone' {
  if (action.pr !== null) {
    return 'pull-request'
  }
  if (action.branch !== null) {
    return 'branch'
  }
  return 'open-or-clone'
}
