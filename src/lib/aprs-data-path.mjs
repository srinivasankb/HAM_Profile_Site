import path from 'node:path';

/** Directory for vu35kb-beacons.json (shared by worker + API). */
export function getAprsDataDir(cwd = process.cwd()) {
  if (process.env.APRS_DATA_DIR) {
    return path.resolve(process.env.APRS_DATA_DIR);
  }
  return path.join(cwd, 'data');
}

export function getBeaconFilePath(cwd = process.cwd()) {
  return path.join(getAprsDataDir(cwd), 'vu35kb-beacons.json');
}