import { TestContext } from 'node:test'
import { mkdtemp, mkdir, writeFile, symlink, realpath } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve, basename, isAbsolute } from 'path'
import { URLActionType, IOpenRepositoryFromURLAction } from '../../src/lib/parse-app-url'
import { MockIPC } from './mock-ipc'

export interface ITestShell {
  showItemInFolderCalls: string[]
  showItemInFolder: (path: string) => void
  openExternalCalls: string[]
  openExternal: (path: string) => Promise<boolean>
  beepCalls: number
  beep: () => void
  reset: () => void
}

export interface ITestURLActionQueue {
  enqueuedActions: URLActionType[]
  isLoaded: boolean
  enqueue: (action: URLActionType) => void
  flush: () => URLActionType[]
  setLoaded: (loaded: boolean) => void
  reset: () => void
}

export interface ITestRepository {
  path: string
  name: string
}

export class TempDirectoryManager {
  private readonly directories: string[] = []

  public constructor(private readonly t: TestContext) {}

  public async createTempDirectory(prefix: string = 'desktop-test'): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), `${prefix}-`))
    this.directories.push(dir)
    return dir
  }

  public async createTestRepository(name: string): Promise<ITestRepository> {
    const root = await this.createTempDirectory('repo-test')
    const repoPath = join(root, name)
    await mkdir(repoPath, { recursive: true })
    await mkdir(join(repoPath, '.git'), { recursive: true })
    await writeFile(join(repoPath, 'README.md'), '# Test Repository')
    return { path: repoPath, name }
  }

  public async createFile(dir: string, filename: string, content: string = ''): Promise<string> {
    const filePath = join(dir, filename)
    const parentDir = resolve(filePath, '..')
    await mkdir(parentDir, { recursive: true })
    await writeFile(filePath, content)
    return filePath
  }

  public async createSymlink(target: string, linkPath: string): Promise<void> {
    await symlink(target, linkPath)
  }

  public async getRealPath(path: string): Promise<string> {
    return realpath(path)
  }
}

export class TestShell implements ITestShell {
  public showItemInFolderCalls: string[] = []
  public openExternalCalls: string[] = []
  public beepCalls: number = 0

  public showItemInFolder(path: string): void {
    this.showItemInFolderCalls.push(path)
  }

  public openExternal(path: string): Promise<boolean> {
    this.openExternalCalls.push(path)
    return Promise.resolve(true)
  }

  public beep(): void {
    this.beepCalls++
  }

  public reset(): void {
    this.showItemInFolderCalls = []
    this.openExternalCalls = []
    this.beepCalls = 0
  }
}

export class TestURLActionQueue implements ITestURLActionQueue {
  public enqueuedActions: URLActionType[] = []
  public isLoaded: boolean = false
  private onFlushCallback: ((action: URLActionType) => void) | null = null

  public constructor(onFlush?: (action: URLActionType) => void) {
    this.onFlushCallback = onFlush || null
  }

  public enqueue(action: URLActionType): void {
    if (this.isLoaded) {
      this.onFlushCallback?.(action)
    } else {
      this.enqueuedActions.push(action)
    }
  }

  public flush(): URLActionType[] {
    const actions = [...this.enqueuedActions]
    if (this.onFlushCallback) {
      for (const action of actions) {
        this.onFlushCallback(action)
      }
    }
    this.enqueuedActions = []
    return actions
  }

  public setLoaded(loaded: boolean): void {
    this.isLoaded = loaded
    if (loaded && this.enqueuedActions.length > 0) {
      this.flush()
    }
  }

  public setOnFlushCallback(callback: (action: URLActionType) => void): void {
    this.onFlushCallback = callback
  }

  public reset(): void {
    this.enqueuedActions = []
    this.isLoaded = false
    this.onFlushCallback = null
  }
}

export class OpenInDesktopTestHarness {
  public readonly temp: TempDirectoryManager
  public readonly shell: TestShell
  public readonly ipc: MockIPC
  public readonly urlActionQueue: TestURLActionQueue

  private testRepo: ITestRepository | null = null

  public constructor(private readonly t: TestContext) {
    this.temp = new TempDirectoryManager(t)
    this.shell = new TestShell()
    this.ipc = new MockIPC()
    this.urlActionQueue = new TestURLActionQueue()

    this.setupDefaultIpcHandlers()
  }

  private setupDefaultIpcHandlers(): void {
    this.ipc.onInvoke('show-item-in-folder', async (path: string) => {
      this.shell.showItemInFolder(path)
    })

    this.ipc.onInvoke('get-path', async (pathType: string) => {
      return join(tmpdir(), `mock-${pathType}`)
    })

    this.ipc.onInvoke('open-external', async (path: string) => {
      return this.shell.openExternal(path)
    })
  }

  public async createTestRepository(name: string = 'test-repo'): Promise<ITestRepository> {
    this.testRepo = await this.temp.createTestRepository(name)
    return this.testRepo
  }

  public getTestRepository(): ITestRepository {
    if (!this.testRepo) {
      throw new Error('Test repository not created. Call createTestRepository first.')
    }
    return this.testRepo
  }

  public createOpenRepositoryAction(options: {
    url: string
    pr?: string | null
    branch?: string | null
    filepath?: string | null
  }): IOpenRepositoryFromURLAction {
    return {
      name: 'open-repository-from-url',
      url: options.url,
      pr: options.pr ?? null,
      branch: options.branch ?? null,
      filepath: options.filepath ?? null,
    }
  }

  public createGitHubURLAction(options: {
    owner: string
    repo: string
    pr?: number | null
    branch?: string | null
    filepath?: string | null
  }): IOpenRepositoryFromURLAction {
    const url = `https://github.com/${options.owner}/${options.repo}`
    return this.createOpenRepositoryAction({
      url,
      pr: options.pr?.toString() ?? null,
      branch: options.branch ?? null,
      filepath: options.filepath ?? null,
    })
  }

  public emitURLAction(action: URLActionType): void {
    this.ipc.emit('url-action', action)
  }

  public enqueueURLAction(action: URLActionType): void {
    this.urlActionQueue.enqueue(action)
  }

  public flushURLActions(): URLActionType[] {
    return this.urlActionQueue.flush()
  }

  public setAppLoaded(loaded: boolean): void {
    this.urlActionQueue.setLoaded(loaded)
  }

  public reset(): void {
    this.shell.reset()
    this.ipc.reset()
    this.urlActionQueue.reset()
    this.testRepo = null
    this.setupDefaultIpcHandlers()
  }

  public getShowItemInFolderCalls(): readonly string[] {
    return this.shell.showItemInFolderCalls
  }

  public getLastShowItemInFolderCall(): string | null {
    const calls = this.shell.showItemInFolderCalls
    return calls.length > 0 ? calls[calls.length - 1] : null
  }

  public assertShowItemInFolderNotCalled(): void {
    if (this.shell.showItemInFolderCalls.length > 0) {
      throw new Error(
        `Expected showItemInFolder not to be called, but it was called ${this.shell.showItemInFolderCalls.length} times`
      )
    }
  }

  public assertShowItemInFolderCalledWith(expectedPath: string): void {
    const lastCall = this.getLastShowItemInFolderCall()
    if (lastCall === null) {
      throw new Error('Expected showItemInFolder to be called, but it was not')
    }
    if (lastCall !== expectedPath) {
      throw new Error(
        `Expected showItemInFolder to be called with '${expectedPath}', but got '${lastCall}'`
      )
    }
  }
}

export function createOpenInDesktopHarness(t: TestContext): OpenInDesktopTestHarness {
  return new OpenInDesktopTestHarness(t)
}
