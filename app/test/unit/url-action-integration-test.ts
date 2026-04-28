import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert'
import { parseAppURL } from '../../src/lib/parse-app-url'
import { handleAppURL, urlActionQueue, SendURLActionFn } from '../../src/lib/url-entry'

describe('Main Process URL Entry Integration', () => {
  describe('handleAppURL real entry point test', () => {
    beforeEach(() => {
      urlActionQueue.clear()
      urlActionQueue.setSender(null as unknown as SendURLActionFn)
    })

    afterEach(() => {
      urlActionQueue.clear()
      urlActionQueue.setSender(null as unknown as SendURLActionFn)
    })

    it('macOS open-url entry: handleAppURL should enqueue to urlActionQueue', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      urlActionQueue.setSender(sender)

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123'
      handleAppURL(url)

      assert.equal(sentActions.length, 1)
      assert.equal(sentActions[0].name, 'open-repository-from-url')
    })

    it('second-instance entry: handleAppURL should use the same urlActionQueue', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      urlActionQueue.setSender(sender)

      const coldStartUrl = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      const secondInstanceUrl = 'x-github-client://openrepo/https://github.com/foo/bar'

      handleAppURL(coldStartUrl)
      handleAppURL(secondInstanceUrl)

      assert.equal(sentActions.length, 2)
      assert.equal(sentActions[0].name, 'open-repository-from-url')
      assert.equal(sentActions[1].name, 'open-repository-from-url')
    })

    it('cold start entry: handleAppURL should queue before sender is set, then flush', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const coldStartUrl1 = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      const coldStartUrl2 = 'x-github-client://openrepo/https://github.com/foo/bar'

      handleAppURL(coldStartUrl1)
      handleAppURL(coldStartUrl2)

      assert.equal(urlActionQueue.getQueuedCount(), 2)
      assert.equal(sentActions.length, 0)

      urlActionQueue.setSender(sender)
      urlActionQueue.flush()

      assert.equal(urlActionQueue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 2)
    })

    it('all entry points should enter the same urlActionQueue via handleAppURL', () => {
      const sentActions: Array<{ name: string; pr?: string; branch?: string; filepath?: string }> = []
      const sender: SendURLActionFn = (action) => {
        const typedAction = action as { name: string; pr?: string; branch?: string; filepath?: string }
        sentActions.push(typedAction)
      }

      urlActionQueue.setSender(sender)

      const macOpenUrl = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123'
      const secondInstanceUrl = 'x-github-client://openrepo/https://github.com/foo/bar?branch=feature'
      const coldStartUrl = 'x-github-client://openrepo/https://github.com/baz/qux?filepath=src%2Findex.ts'

      handleAppURL(macOpenUrl)
      handleAppURL(secondInstanceUrl)
      handleAppURL(coldStartUrl)

      assert.equal(sentActions.length, 3)
      assert.equal(sentActions[0].name, 'open-repository-from-url')
      assert.equal(sentActions[0].pr, '123')
      assert.equal(sentActions[1].name, 'open-repository-from-url')
      assert.equal(sentActions[1].branch, 'feature')
      assert.equal(sentActions[2].name, 'open-repository-from-url')
      assert.equal(sentActions[2].filepath, 'src/index.ts')
    })

    it('parseAppURL + handleAppURL integration should work correctly', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      urlActionQueue.setSender(sender)

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop/pull/123?branch=feature&filepath=src%2Findex.ts'
      const parsedAction = parseAppURL(url)

      assert.equal(parsedAction.name, 'open-repository-from-url')

      handleAppURL(url)

      assert.equal(sentActions.length, 1)
      assert.deepStrictEqual(sentActions[0], parsedAction)
    })

    it('handleAppURL should not duplicate actions when called multiple times', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      urlActionQueue.setSender(sender)

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop'

      handleAppURL(url)
      handleAppURL(url)
      handleAppURL(url)

      assert.equal(sentActions.length, 3)
      assert.equal(urlActionQueue.getQueuedCount(), 0)
    })

    it('handleAppURL should queue actions before sender is set, not send them', () => {
      const sentActions: Array<{ name: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const url1 = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      const url2 = 'x-github-client://openrepo/https://github.com/foo/bar'

      handleAppURL(url1)
      handleAppURL(url2)

      assert.equal(urlActionQueue.getQueuedCount(), 2)
      assert.equal(sentActions.length, 0)

      urlActionQueue.setSender(sender)

      assert.equal(urlActionQueue.getQueuedCount(), 2)
      assert.equal(sentActions.length, 0)

      urlActionQueue.flush()

      assert.equal(urlActionQueue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 2)
    })

    it('handleAppURL should support optional log callback', () => {
      const sentActions: Array<{ name: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      let logMessages: string[] = []
      const logCallback = (msg: string) => logMessages.push(msg)

      urlActionQueue.setSender(sender)

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      handleAppURL(url, logCallback)

      assert.equal(sentActions.length, 1)
      assert.equal(logMessages.length, 1)
      assert.equal(logMessages[0], 'Processing protocol url')
    })

    it('handleAppURL should work without log callback', () => {
      const sentActions: Array<{ name: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      urlActionQueue.setSender(sender)

      const url = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      handleAppURL(url)

      assert.equal(sentActions.length, 1)
    })
  })

  describe('URLActionQueue flush behavior during cold start', () => {
    beforeEach(() => {
      urlActionQueue.clear()
      urlActionQueue.setSender(null as unknown as SendURLActionFn)
    })

    afterEach(() => {
      urlActionQueue.clear()
      urlActionQueue.setSender(null as unknown as SendURLActionFn)
    })

    it('should maintain order when flushing queued actions', () => {
      const sentActions: Array<{ name: string; pr?: string; branch?: string }> = []
      const sender: SendURLActionFn = (action) => {
        const typedAction = action as { name: string; pr?: string; branch?: string }
        sentActions.push(typedAction)
      }

      const prUrl = 'x-github-client://openrepo/https://github.com/desktop/desktop?pr=123'
      const branchUrl = 'x-github-client://openrepo/https://github.com/foo/bar?branch=feature'
      const defaultUrl = 'x-github-client://openrepo/https://github.com/baz/qux'

      handleAppURL(prUrl)
      handleAppURL(branchUrl)
      handleAppURL(defaultUrl)

      assert.equal(urlActionQueue.getQueuedCount(), 3)

      urlActionQueue.setSender(sender)
      urlActionQueue.flush()

      assert.equal(urlActionQueue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 3)
      assert.equal(sentActions[0].pr, '123')
      assert.equal(sentActions[1].branch, 'feature')
      assert.equal(sentActions[2].pr, undefined)
      assert.equal(sentActions[2].branch, undefined)
    })

    it('should not reflush during flush', () => {
      const sentActions: Array<{ name: string }> = []

      const sender: SendURLActionFn = (action) => {
        sentActions.push(action)
        if (sentActions.length === 1) {
          urlActionQueue.flush()
        }
      }

      const url1 = 'x-github-client://openrepo/https://github.com/desktop/desktop'
      const url2 = 'x-github-client://openrepo/https://github.com/foo/bar'

      handleAppURL(url1)
      handleAppURL(url2)

      urlActionQueue.setSender(sender)
      urlActionQueue.flush()

      assert.equal(sentActions.length, 2)
    })

    it('should handle mixed scenarios: some queued, some sent immediately', () => {
      const sentActions: Array<{ name: string; url?: string }> = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const url1 = 'x-github-client://openrepo/https://github.com/first'
      const url2 = 'x-github-client://openrepo/https://github.com/second'
      const url3 = 'x-github-client://openrepo/https://github.com/third'

      handleAppURL(url1)
      assert.equal(urlActionQueue.getQueuedCount(), 1)
      assert.equal(sentActions.length, 0)

      urlActionQueue.setSender(sender)
      urlActionQueue.flush()
      assert.equal(urlActionQueue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 1)

      handleAppURL(url2)
      handleAppURL(url3)
      assert.equal(sentActions.length, 3)
      assert.equal(urlActionQueue.getQueuedCount(), 0)
    })
  })
})
