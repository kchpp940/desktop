export type OnReadyFn<T> = (context: T) => void

export class DeferredActionQueue<T> {
  private queuedActions: Array<OnReadyFn<T>> | null = []
  private readyContext: T | null = null

  public enqueue(fn: OnReadyFn<T>): void {
    if (this.queuedActions) {
      this.queuedActions.push(fn)
    } else {
      if (this.readyContext !== null) {
        fn(this.readyContext)
      }
    }
  }

  public setReady(context: T): void {
    if (this.queuedActions === null) {
      return
    }

    const actions = this.queuedActions
    this.queuedActions = null
    this.readyContext = context

    for (const fn of actions) {
      fn(context)
    }
  }

  public getQueuedCount(): number {
    return this.queuedActions?.length ?? 0
  }

  public getIsReady(): boolean {
    return this.queuedActions === null
  }

  public getReadyContext(): T | null {
    return this.readyContext
  }

  public reset(): void {
    this.queuedActions = []
    this.readyContext = null
  }
}

export function createDeferredActionQueue<T>(): DeferredActionQueue<T> {
  return new DeferredActionQueue<T>()
}
