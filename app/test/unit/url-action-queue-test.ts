import { describe, it } from 'node:test'
import assert from 'node:assert'
import { URLActionQueue, SendURLActionFn } from '../../src/lib/url-action-queue'
import {
  URLActionType,
  IOpenRepositoryFromURLAction,
  IOAuthAction,
  IUnknownAction,
} from '../../src/lib/parse-app-url'

function createOpenRepositoryAction(
  url: string,
  branch?: string,
  pr?: string,
  filepath?: string
): IOpenRepositoryFromURLAction {
  return {
    name: 'open-repository-from-url',
    url,
    branch: branch ?? null,
    pr: pr ?? null,
    filepath: filepath ?? null,
  }
}

function createOAuthAction(code: string, state: string): IOAuthAction {
  return {
    name: 'oauth',
    code,
    state,
  }
}

function createUnknownAction(url: string): IUnknownAction {
  return {
    name: 'unknown',
    url,
  }
}

describe('URLActionQueue', () => {
  describe('enqueue', () => {
    it('should enqueue actions without a sender', () => {
      const queue = new URLActionQueue()
      const action = createOpenRepositoryAction('https://github.com/desktop/desktop')

      queue.enqueue(action)

      assert.equal(queue.getQueuedCount(), 1)
    })

    it('should enqueue multiple actions in order', () => {
      const queue = new URLActionQueue()
      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')
      const action3 = createOAuthAction('code123', 'state456')

      queue.enqueue(action1)
      queue.enqueue(action2)
      queue.enqueue(action3)

      assert.equal(queue.getQueuedCount(), 3)
    })
  })

  describe('flush', () => {
    it('should do nothing when no sender is set', () => {
      const queue = new URLActionQueue()
      const action = createOpenRepositoryAction('https://github.com/desktop/desktop')

      queue.enqueue(action)
      queue.flush()

      assert.equal(queue.getQueuedCount(), 1)
    })

    it('should send all queued actions in order when sender is set', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')
      const action3 = createOAuthAction('code123', 'state456')

      queue.enqueue(action1)
      queue.enqueue(action2)
      queue.enqueue(action3)

      queue.setSender(sender)
      queue.flush()

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 3)
      assert.deepStrictEqual(sentActions[0], action1)
      assert.deepStrictEqual(sentActions[1], action2)
      assert.deepStrictEqual(sentActions[2], action3)
    })

    it('should not reflush during flush', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []

      const sender: SendURLActionFn = (action) => {
        sentActions.push(action)
        if (sentActions.length === 1) {
          queue.flush()
        }
      }

      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')

      queue.enqueue(action1)
      queue.enqueue(action2)
      queue.setSender(sender)
      queue.flush()

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 2)
    })

    it('should clear queue after flush', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action = createOpenRepositoryAction('https://github.com/desktop/desktop')

      queue.enqueue(action)
      queue.setSender(sender)
      queue.flush()

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 1)

      queue.flush()
      assert.equal(sentActions.length, 1)
    })
  })

  describe('cold start scenario', () => {
    it('should queue actions before sender is set, then flush after sender is set', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')

      queue.enqueue(action1)
      queue.enqueue(action2)

      assert.equal(queue.getQueuedCount(), 2)
      assert.equal(sentActions.length, 0)

      queue.setSender(sender)
      queue.flush()

      assert.equal(queue.getQueuedCount(), 0)
      assert.equal(sentActions.length, 2)
    })

    it('should send actions immediately after sender is set and flush is called', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      queue.setSender(sender)

      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      queue.enqueue(action1)
      queue.flush()

      assert.equal(sentActions.length, 1)
      assert.equal(queue.getQueuedCount(), 0)

      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')
      queue.enqueue(action2)
      queue.flush()

      assert.equal(sentActions.length, 2)
      assert.equal(queue.getQueuedCount(), 0)
    })

    it('should not duplicate actions when flush is called multiple times', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action = createOpenRepositoryAction('https://github.com/desktop/desktop')

      queue.enqueue(action)
      queue.setSender(sender)

      queue.flush()
      queue.flush()
      queue.flush()

      assert.equal(sentActions.length, 1)
    })
  })

  describe('clear', () => {
    it('should clear all queued actions', () => {
      const queue = new URLActionQueue()
      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')

      queue.enqueue(action1)
      queue.enqueue(action2)
      assert.equal(queue.getQueuedCount(), 2)

      queue.clear()
      assert.equal(queue.getQueuedCount(), 0)
    })
  })

  describe('setSender', () => {
    it('should allow changing sender', () => {
      const queue = new URLActionQueue()
      const sentActions1: URLActionType[] = []
      const sentActions2: URLActionType[] = []
      const sender1: SendURLActionFn = (action) => sentActions1.push(action)
      const sender2: SendURLActionFn = (action) => sentActions2.push(action)

      const action1 = createOpenRepositoryAction('https://github.com/desktop/desktop')
      const action2 = createOpenRepositoryAction('https://github.com/foo/bar')

      queue.setSender(sender1)
      queue.enqueue(action1)
      queue.flush()

      queue.setSender(sender2)
      queue.enqueue(action2)
      queue.flush()

      assert.equal(sentActions1.length, 1)
      assert.equal(sentActions2.length, 1)
    })
  })

  describe('action types', () => {
    it('should handle open-repository-from-url actions', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action = createOpenRepositoryAction(
        'https://github.com/desktop/desktop',
        'main',
        undefined,
        'src/index.ts'
      )

      queue.enqueue(action)
      queue.setSender(sender)
      queue.flush()

      assert.equal(sentActions.length, 1)
      const sentAction = sentActions[0] as IOpenRepositoryFromURLAction
      assert.equal(sentAction.name, 'open-repository-from-url')
      assert.equal(sentAction.url, 'https://github.com/desktop/desktop')
      assert.equal(sentAction.branch, 'main')
      assert.equal(sentAction.pr, null)
      assert.equal(sentAction.filepath, 'src/index.ts')
    })

    it('should handle oauth actions', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action = createOAuthAction('auth-code-123', 'state-456')

      queue.enqueue(action)
      queue.setSender(sender)
      queue.flush()

      assert.equal(sentActions.length, 1)
      const sentAction = sentActions[0] as IOAuthAction
      assert.equal(sentAction.name, 'oauth')
      assert.equal(sentAction.code, 'auth-code-123')
      assert.equal(sentAction.state, 'state-456')
    })

    it('should handle unknown actions', () => {
      const queue = new URLActionQueue()
      const sentActions: URLActionType[] = []
      const sender: SendURLActionFn = (action) => sentActions.push(action)

      const action = createUnknownAction('invalid-protocol://something')

      queue.enqueue(action)
      queue.setSender(sender)
      queue.flush()

      assert.equal(sentActions.length, 1)
      const sentAction = sentActions[0] as IUnknownAction
      assert.equal(sentAction.name, 'unknown')
      assert.equal(sentAction.url, 'invalid-protocol://something')
    })
  })
})
