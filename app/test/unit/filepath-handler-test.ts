import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  validateFilepath,
  resolveAndOpenFilepath,
  FilepathValidationResult,
  IFilepathHandlerContext,
} from '../../src/lib/filepath-handler'
import { join } from 'path'
import { promises } from 'fs'
import { tmpdir } from 'os'

const { mkdir, writeFile, rm } = promises

function createTempDirPrefix(): string {
  return join(tmpdir(), `filepath-test-${Date.now()}-${Math.random().toString(36).slice(2)}`)
}

async function createTempDir(): Promise<string> {
  const prefix = createTempDirPrefix()
  return mkdir(prefix, { recursive: true })
}

async function cleanupTempDir(dir: string): Promise<void> {
  try {
    await rm(dir, { recursive: true, force: true })
  } catch {
    // Ignore cleanup errors
  }
}

describe('filepath-handler', () => {
  describe('validateFilepath', () => {
    it('should return Valid for relative paths', () => {
      assert.equal(validateFilepath('src/index.ts'), FilepathValidationResult.Valid)
      assert.equal(validateFilepath('./src/index.ts'), FilepathValidationResult.Valid)
      assert.equal(validateFilepath('../folder/file.txt'), FilepathValidationResult.Valid)
    })

    it('should return AbsolutePath for absolute paths on Unix', () => {
      assert.equal(
        validateFilepath('/absolute/path/to/file'),
        FilepathValidationResult.AbsolutePath
      )
      assert.equal(
        validateFilepath('/usr/bin'),
        FilepathValidationResult.AbsolutePath
      )
    })

    it('should return NullByte for paths containing null bytes', () => {
      assert.equal(
        validateFilepath('src\0index.ts'),
        FilepathValidationResult.NullByte
      )
      assert.equal(
        validateFilepath('\0test'),
        FilepathValidationResult.NullByte
      )
    })

    if (__WIN32__) {
      it('should return AbsolutePath for absolute paths on Windows', () => {
        assert.equal(
          validateFilepath('C:\\Windows\\System32'),
          FilepathValidationResult.AbsolutePath
        )
        assert.equal(
          validateFilepath('D:/Documents/file.txt'),
          FilepathValidationResult.AbsolutePath
        )
      })
    }
  })

  describe('resolveAndOpenFilepath', () => {
    it('should reject absolute paths without calling showItemInFolder', async () => {
      let showItemInFolderCalled = false
      let logErrorCalled = false

      const context: IFilepathHandlerContext = {
        showItemInFolder: (path) => {
          showItemInFolderCalled = true
        },
        logError: (message) => {
          logErrorCalled = true
        },
      }

      const result = await resolveAndOpenFilepath(
        '/repo/path',
        '/absolute/path',
        context
      )

      assert.equal(result, FilepathValidationResult.AbsolutePath)
      assert.equal(showItemInFolderCalled, false)
      assert.equal(logErrorCalled, true)
    })

    it('should reject paths with null bytes', async () => {
      let showItemInFolderCalled = false

      const context: IFilepathHandlerContext = {
        showItemInFolder: (path) => {
          showItemInFolderCalled = true
        },
        logError: (message) => {},
      }

      const result = await resolveAndOpenFilepath(
        '/repo/path',
        'src\0index.ts',
        context
      )

      assert.equal(result, FilepathValidationResult.NullByte)
      assert.equal(showItemInFolderCalled, false)
    })

    it('should handle valid relative paths correctly', async () => {
      const tempDir = await createTempDir()
      const testFile = join(tempDir, 'test-file.txt')
      await writeFile(testFile, 'test content')

      let showItemInFolderCalled = false
      let shownPath: string | null = null

      const context: IFilepathHandlerContext = {
        showItemInFolder: (path) => {
          showItemInFolderCalled = true
          shownPath = path
        },
        logError: (message) => {},
      }

      try {
        const result = await resolveAndOpenFilepath(
          tempDir,
          'test-file.txt',
          context
        )

        assert.equal(result, FilepathValidationResult.Valid)
        assert.equal(showItemInFolderCalled, true)
        assert.equal(shownPath, testFile)
      } finally {
        await cleanupTempDir(tempDir)
      }
    })

    it('should reject paths that traverse outside the repository root', async () => {
      const tempDir = await createTempDir()
      const repoDir = join(tempDir, 'repo')
      await mkdir(repoDir)

      const outsideFile = join(tempDir, 'outside-repo.txt')
      await writeFile(outsideFile, 'outside content')

      let showItemInFolderCalled = false
      let logErrorCalled = false

      const context: IFilepathHandlerContext = {
        showItemInFolder: (path) => {
          showItemInFolderCalled = true
        },
        logError: (message) => {
          logErrorCalled = true
        },
      }

      try {
        const result = await resolveAndOpenFilepath(
          repoDir,
          '../outside-repo.txt',
          context
        )

        assert.equal(result, FilepathValidationResult.OutsideRepository)
        assert.equal(showItemInFolderCalled, false)
        assert.equal(logErrorCalled, true)
      } finally {
        await cleanupTempDir(tempDir)
      }
    })

    it('should handle nested relative paths correctly', async () => {
      const tempDir = await createTempDir()
      const nestedDir = join(tempDir, 'src', 'components')
      await mkdir(nestedDir, { recursive: true })
      const testFile = join(nestedDir, 'Button.tsx')
      await writeFile(testFile, 'export const Button = () => {}')

      let showItemInFolderCalled = false
      let shownPath: string | null = null

      const context: IFilepathHandlerContext = {
        showItemInFolder: (path) => {
          showItemInFolderCalled = true
          shownPath = path
        },
        logError: (message) => {},
      }

      try {
        const result = await resolveAndOpenFilepath(
          tempDir,
          'src/components/Button.tsx',
          context
        )

        assert.equal(result, FilepathValidationResult.Valid)
        assert.equal(showItemInFolderCalled, true)
        assert.equal(shownPath, testFile)
      } finally {
        await cleanupTempDir(tempDir)
      }
    })

    it('should use default context when not provided', async () => {
      const tempDir = await createTempDir()
      const testFile = join(tempDir, 'test-file.txt')
      await writeFile(testFile, 'test content')

      try {
        const result = await resolveAndOpenFilepath(tempDir, 'test-file.txt')
        assert.equal(result, FilepathValidationResult.Valid)
      } finally {
        await cleanupTempDir(tempDir)
      }
    })
  })
})
