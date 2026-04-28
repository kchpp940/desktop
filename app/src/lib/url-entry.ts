import { parseAppURL, URLActionType } from './parse-app-url'
import { urlActionQueue } from './url-action-queue'

export type LogCallback = (message: string) => void

export function handleAppURL(
  url: string,
  logCallback?: LogCallback
): void {
  if (logCallback) {
    logCallback('Processing protocol url')
  }
  const action = parseAppURL(url)
  urlActionQueue.enqueue(action)
  urlActionQueue.flush()
}

export { urlActionQueue, URLActionQueue, SendURLActionFn } from './url-action-queue'
