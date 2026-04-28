import { URLActionType, parseAppURL } from '../lib/parse-app-url'
import { DeferredActionQueue } from './deferred-action-queue'

export type SendURLActionFn = (action: URLActionType) => void
export type FocusWindowFn = () => void
export type LogInfoFn = (message: string) => void

export interface URLActionHandlerContext {
  sendURLAction: SendURLActionFn
  focusWindow: FocusWindowFn
}

export interface URLActionManagerOptions {
  logInfo?: LogInfoFn
}

export class URLActionManager {
  private readonly queue: DeferredActionQueue<URLActionHandlerContext> =
    new DeferredActionQueue<URLActionHandlerContext>()
  private readonly logInfo: LogInfoFn

  public constructor(options: URLActionManagerOptions = {}) {
    this.logInfo = options.logInfo ?? (() => {})
  }

  public handleAppURL(url: string): void {
    this.logInfo('Processing protocol url')
    const action = parseAppURL(url)
    this.queue.enqueue((context) => {
      context.focusWindow()
      context.sendURLAction(action)
    })
  }

  public setReady(context: URLActionHandlerContext): void {
    this.queue.setReady(context)
  }

  public getQueuedCount(): number {
    return this.queue.getQueuedCount()
  }

  public getIsReady(): boolean {
    return this.queue.getIsReady()
  }

  public reset(): void {
    this.queue.reset()
  }
}

function createDefaultLogInfo(): LogInfoFn {
  return (message: string) => {
    const g = global as any
    if (g.log && typeof g.log.info === 'function') {
      g.log.info(message)
    }
  }
}

export const urlActionManager = new URLActionManager({
  logInfo: createDefaultLogInfo(),
})

export function handleAppURL(url: string): void {
  urlActionManager.handleAppURL(url)
}
