import { join } from 'node:path'

/**
 * The folder name the app has always stored its data under (settings.json, progress.json, pgdata/, and now packs/,
 * progress/, interviews/, private/). It is the package.json `name` from when the app was "SQL Server Guide".
 * Electron derives userData from the app NAME, so renaming package.json `name` (or adding `productName`) would
 * silently point the app at an empty folder and the learner would appear to lose all progress.
 * We therefore pin the path explicitly. Do not change this string without migrating the folder (see HANDOVER.md).
 */
export const USER_DATA_FOLDER = 'sql-server-guide'

/** %APPDATA%\sql-server-guide on Windows, ~/Library/Application Support/sql-server-guide on macOS, ~/.config/sql-server-guide on Linux. */
export function pinnedUserDataPath(appDataDir: string): string {
  return join(appDataDir, USER_DATA_FOLDER)
}
