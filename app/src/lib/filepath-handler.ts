import { isAbsolute } from 'path'
import { resolveWithin } from './path'
import { shell } from './app-shell'

export interface IFilepathHandlerContext {
  readonly showItemInFolder: (path: string) => void
  readonly logError: (message: string) => void
}

export const DefaultFilepathHandlerContext: IFilepathHandlerContext = {
  showItemInFolder: (path: string) => shell.showItemInFolder(path),
  logError: (message: string) => log.error(message),
}

export enum FilepathValidationResult {
  Valid = 'valid',
  AbsolutePath = 'absolute-path',
  OutsideRepository = 'outside-repository',
  NullByte = 'null-byte',
}

export function validateFilepath(filepath: string): FilepathValidationResult {
  if (isAbsolute(filepath)) {
    return FilepathValidationResult.AbsolutePath
  }

  if (filepath.indexOf('\0') !== -1) {
    return FilepathValidationResult.NullByte
  }

  return FilepathValidationResult.Valid
}

export async function resolveAndOpenFilepath(
  repositoryPath: string,
  filepath: string,
  context: IFilepathHandlerContext = DefaultFilepathHandlerContext
): Promise<FilepathValidationResult> {
  const validationResult = validateFilepath(filepath)

  if (validationResult !== FilepathValidationResult.Valid) {
    if (validationResult === FilepathValidationResult.AbsolutePath) {
      context.logError(`Refusing to open absolute path: ${filepath}`)
    }
    return validationResult
  }

  const resolved = await resolveWithin(repositoryPath, filepath)

  if (resolved !== null) {
    context.showItemInFolder(resolved)
    return FilepathValidationResult.Valid
  } else {
    context.logError(
      `Prevented attempt to open path outside of the repository root: ${filepath}`
    )
    return FilepathValidationResult.OutsideRepository
  }
}

export async function handleFilepath(
  repositoryPath: string,
  filepath: string,
  context: IFilepathHandlerContext = DefaultFilepathHandlerContext
): Promise<void> {
  await resolveAndOpenFilepath(repositoryPath, filepath, context)
}
