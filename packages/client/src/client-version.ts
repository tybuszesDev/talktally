// Client versions (ADR-0020): `me` returns the minimum version that may still call the API, and an
// older app shows a blocking "Update required" screen. Versions are major.minor.patch, the format
// that the API checks for the parameter and that release-please writes to package.json.

const semanticVersion = /^(\d+)\.(\d+)\.(\d+)$/;

function parts(version: string): [number, number, number] {
  const match = semanticVersion.exec(version);
  if (!match) throw new Error(`Not a version such as 1.2.3: ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Whether `appVersion` is older than `minimumVersion`. Throws when either is not `x.y.z`. */
export function isClientOutdated(appVersion: string, minimumVersion: string): boolean {
  const app = parts(appVersion);
  const minimum = parts(minimumVersion);
  for (let index = 0; index < app.length; index += 1) {
    const difference = (app[index] ?? 0) - (minimum[index] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
}
