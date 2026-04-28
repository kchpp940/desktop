import { URLActionType } from './parse-app-url'

export type SendURLActionFn = (action: URLActionType) => void

export class URLActionQueue {
  private queuedActions: URLActionType[] = []
  private isFlushing: boolean = false
  private sendAction: SendURLActionFn | null = null

  public constructor() {}

  public setSender(sender: SendURLActionFn): void {
    this.sendAction = sender
  }

  public enqueue(action: URLActionType): void {
    this.queuedActions.push(action)
  }

  public flush(): void {
    if (this.isFlushing) {
      return
    }

    if (this.sendAction === null) {
      return
    }

    this.isFlushing = true

    const actions = this.queuedActions
    this.queuedActions = []

    for (const action of actions) {
      this.sendAction(action)
    }

    this.isFlushing = false
  }

  public getQueuedCount(): number {
    return this.queuedActions.length
  }

  public clear(): void {
    this.queuedActions = []
  }
}

export const urlActionQueue = new URLActionQueue()
