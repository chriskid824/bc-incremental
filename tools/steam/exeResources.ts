/**
 * Gives the packaged exe the game's own icon and names (tools/steam/package.ts), in place of
 * Electron's: the taskbar, the window and Explorer show the exe's icon group 1, and Task Manager
 * shows its FileDescription. resedit edits the resources in pure JavaScript, so this runs on Linux
 * without Wine. Electron's signature no longer matches the edited exe and is dropped; Steam does
 * not need one.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import * as ResEdit from 'resedit';

export interface ExeNames {
  /** "Archefuse" or "Archefuse Demo": ProductName, FileDescription and the file names. */
  readonly title: string;
  /** The game's version (package.json), as ProductVersion. */
  readonly version: string;
  readonly company: string;
}

/** The language of Electron's own resources, which are replaced in place. */
const EN_US = 1033;
const UNICODE = 1200;

/** `exe` with `ico`'s icons as icon group 1 and `names` in its version strings. */
export function brandExe(exe: Uint8Array, ico: Uint8Array, names: ExeNames): Uint8Array {
  const image = ResEdit.NtExecutable.from(exe, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(image);
  const icon = ResEdit.Data.IconFile.from(ico);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    EN_US,
    icon.icons.map((item) => item.data),
  );
  const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (info === undefined) throw new Error('the exe has no version resource');
  const [major = 0, minor = 0, patch = 0] = names.version.split('.').map(Number);
  info.setProductVersion(major, minor, patch, 0, EN_US);
  info.setStringValues(
    { lang: EN_US, codepage: UNICODE },
    {
      CompanyName: names.company,
      FileDescription: names.title,
      InternalName: `${names.title}.exe`,
      LegalCopyright: `Copyright (C) ${names.company}`,
      OriginalFilename: `${names.title}.exe`,
      ProductName: names.title,
      ProductVersion: names.version,
    },
  );
  info.outputToResourceEntries(res.entries);
  res.outputResource(image);
  return new Uint8Array(image.generate());
}

/** brandExe on the file at `exePath`, written back in place; checks the result reads back. */
export function brandExeFile(exePath: string, icoPath: string, names: ExeNames): void {
  const out = brandExe(readFileSync(exePath), readFileSync(icoPath), names);
  const check = ResEdit.Resource.VersionInfo.fromEntries(
    ResEdit.NtExecutableResource.from(ResEdit.NtExecutable.from(out)).entries,
  )[0];
  const product = check?.getStringValues({ lang: EN_US, codepage: UNICODE }).ProductName;
  if (product !== names.title) throw new Error(`the branded exe reads back as ${String(product)}`);
  writeFileSync(exePath, out);
}
