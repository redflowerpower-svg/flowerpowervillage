import fs from "fs";
import path from "path";

const DRIVE_NAMES = ["Il mio Drive", "My Drive", "Google Drive"];
const DRIVE_LETTERS = ["G", "H", "I", "F", "E", "D", "C", "J", "K", "L", "M", "N", "O", "P"];

/**
 * Resolves a subpath inside the local Google Drive "Red-Utilities-Apps" root.
 * Checks optional fallback subpaths if the primary folder does not exist yet.
 */
export function resolveDriveSubpath(
  primaryFolder: string,
  fallbackFolders: string[] = [],
  envOverride?: string
): string {
  if (envOverride && fs.existsSync(envOverride)) {
    return envOverride;
  }

  const candidates = [primaryFolder, ...fallbackFolders];
  const userProfile = process.env.USERPROFILE || "";

  for (const folderName of candidates) {
    const subpath = path.join("Red-Utilities-Apps", folderName);

    for (const letter of DRIVE_LETTERS) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path.join(`${letter}:\\`, driveName, subpath);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }

    if (userProfile) {
      for (const driveName of DRIVE_NAMES) {
        const candidate = path.join(userProfile, driveName, subpath);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }

  return path.join("G:\\Il mio Drive", "Red-Utilities-Apps", primaryFolder);
}
