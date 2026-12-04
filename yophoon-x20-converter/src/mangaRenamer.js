import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IMAGE_EXTENSIONS as ALL_IMAGE_EXTENSIONS, imageFileNeedsX20Conversion, ensureX20ImageBuffer } from './imageCompatibility.js';
import { OUTPUT_SUBFOLDER, cleanPathInput, sanitizeFilenameStem } from './config.js';

export const IMAGE_EXTENSIONS = new Set(ALL_IMAGE_EXTENSIONS);

export const PAD_MODES = {
  AUTO: 'auto',
  FIXED_2: 'fixed_2',
  FIXED_3: 'fixed_3',
  FIXED_4: 'fixed_4',
  FIXED_5: 'fixed_5'
};

const MAX_AUTO_NUMBER_DIGITS = 5; // Ignore 6+ digit IDs/timestamps when calculating auto pad width

/**
 * Determine target padding width for numbers in a list of stems/names.
 */
export function computePaddingWidth(names, padMode = PAD_MODES.AUTO) {
  if (padMode === PAD_MODES.FIXED_2) return 2;
  if (padMode === PAD_MODES.FIXED_3) return 3;
  if (padMode === PAD_MODES.FIXED_4) return 4;
  if (padMode === PAD_MODES.FIXED_5) return 5;

  let maxDigits = 2;
  for (const name of names) {
    const matches = String(name || '').match(/\d+/g);
    if (!matches) continue;
    for (const seq of matches) {
      if (seq.length <= MAX_AUTO_NUMBER_DIGITS && seq.length > maxDigits) {
        maxDigits = seq.length;
      }
    }
  }
  return maxDigits;
}

/**
 * Zero-pad short numeric sequences inside a filename stem or folder name.
 */
export function padNumbersInName(stem, targetWidth, normalizeNames = false) {
  const base = normalizeNames ? sanitizeFilenameStem(stem) : String(stem || '');
  return base.replace(/\d+/g, (seq) => {
    if (seq.length >= targetWidth || seq.length > MAX_AUTO_NUMBER_DIGITS) {
      return seq;
    }
    return seq.padStart(targetWidth, '0');
  });
}

function isIgnoredEntryName(name) {
  return (
    name.startsWith('.') ||
    name.startsWith('$') ||
    name === OUTPUT_SUBFOLDER ||
    name === 'node_modules' ||
    name === 'System Volume Information'
  );
}

/**
 * Plan renames inside a single set of sibling entries (files or folders), checking collisions.
 */
async function planSiblingRenames(entries, parentDir, padMode, normalizeNames, isDirectory = false, deviceId = 'x20') {
  const stems = entries.map((e) => (isDirectory ? e.name : path.parse(e.name).name));
  const padWidth = computePaddingWidth(stems, padMode);

  const rawPlans = [];
  for (const entry of entries) {
    const oldName = entry.name;
    const needsConversion = !isDirectory && deviceId !== 'k8' && await imageFileNeedsX20Conversion(path.join(parentDir, oldName));
    const ext = isDirectory ? '' : needsConversion ? '.jpg' : path.extname(oldName);
    const stem = isDirectory ? oldName : path.parse(oldName).name;
    const newStem = padNumbersInName(stem, padWidth, normalizeNames);
    const newName = `${newStem}${ext}`;

    rawPlans.push({
      oldName,
      newName,
      oldPath: path.join(parentDir, oldName),
      newPath: path.join(parentDir, newName),
      needsConversion,
      needsRename: newName !== oldName || needsConversion
    });
  }

  // Count every expected final lowercase name in this directory to catch collisions
  const targetCounts = new Map();
  for (const item of rawPlans) {
    const key = item.newName.toLowerCase();
    targetCounts.set(key, (targetCounts.get(key) || 0) + 1);
  }

  // Also check against non-target files (e.g. non-image files in the same folder)
  const items = rawPlans.map((item) => {
    if (!item.needsRename) {
      return { ...item, conflict: null };
    }
    const key = item.newName.toLowerCase();
    const sameCaseOnly = item.oldName.toLowerCase() === key;
    if (!sameCaseOnly && (targetCounts.get(key) || 0) > 1) {
      return {
        ...item,
        conflict: `Trùng tên đích "${item.newName}" trong cùng thư mục`
      };
    }
    return { ...item, conflict: null };
  });

  return { padWidth, items };
}

async function walkDirectories(rootPath, includeSubfolders, depth = 0, acc = []) {
  let entries;
  try {
    entries = await fs.readdir(rootPath, { withFileTypes: true });
  } catch {
    return acc;
  }

  const subdirs = [];
  const imageFiles = [];
  const otherFiles = [];

  for (const entry of entries) {
    if (isIgnoredEntryName(entry.name)) continue;
    if (entry.isDirectory()) {
      subdirs.push(entry);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (IMAGE_EXTENSIONS.has(ext)) {
        imageFiles.push(entry);
      } else {
        otherFiles.push(entry);
      }
    }
  }

  subdirs.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
  imageFiles.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

  acc.push({
    dirPath: rootPath,
    depth,
    subdirs,
    imageFiles,
    otherFileNamesLower: new Set(otherFiles.map((f) => f.name.toLowerCase()))
  });

  if (includeSubfolders) {
    for (const sub of subdirs) {
      await walkDirectories(path.join(rootPath, sub.name), true, depth + 1, acc);
    }
  }

  return acc;
}

/**
 * Scan a root manga folder (e.g. I:\IMG\manga) and build a complete rename plan.
 */
export async function scanMangaFolder(rawRootPath, options = {}) {
  const cleaned = cleanPathInput(rawRootPath);
  if (!cleaned) {
    throw new Error('Vui lòng nhập hoặc chọn đường dẫn thư mục chứa truyện');
  }

  const rootPath = path.resolve(cleaned);
  let stat;
  try {
    stat = await fs.stat(rootPath);
  } catch {
    throw new Error(`Không tìm thấy thư mục: ${rootPath}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Đường dẫn này không phải thư mục: ${rootPath}`);
  }

  const padMode = Object.values(PAD_MODES).includes(options.padMode)
    ? options.padMode
    : PAD_MODES.AUTO;
  const includeSubfolders = options.includeSubfolders !== false;
  const renameFolders = options.renameFolders !== false;
  const normalizeNames = Boolean(options.normalizeNames);

  const visitedDirs = await walkDirectories(rootPath, includeSubfolders);

  const groups = [];
  const folderRenames = [];
  let totalImages = 0;
  let totalFilesToRename = 0;
  let totalConflicts = 0;

  for (const dirInfo of visitedDirs) {
    // 1. Plan image renames inside this directory
    if (dirInfo.imageFiles.length > 0) {
      totalImages += dirInfo.imageFiles.length;
      const { padWidth, items } = await planSiblingRenames(
        dirInfo.imageFiles,
        dirInfo.dirPath,
        padMode,
        normalizeNames,
        false, options.deviceId
      );

      const finalItems = items.map((item) => {
        if (
          item.needsRename &&
          !item.conflict &&
          dirInfo.otherFileNamesLower.has(item.newName.toLowerCase())
        ) {
          return { ...item, conflict: `Đã tồn tại file khác tên "${item.newName}"` };
        }
        return item;
      });

      const renameItems = finalItems.filter((i) => i.needsRename && !i.conflict);
      const conflictItems = finalItems.filter((i) => i.conflict);
      const unchangedItems = finalItems.filter((i) => !i.needsRename);

      totalFilesToRename += renameItems.length;
      totalConflicts += conflictItems.length;

      const relPath = path.relative(rootPath, dirInfo.dirPath) || '.';
      groups.push({
        folderPath: dirInfo.dirPath,
        relativePath: relPath,
        folderName: path.basename(dirInfo.dirPath),
        padWidth,
        totalImages: dirInfo.imageFiles.length,
        renameCount: renameItems.length,
        unchangedCount: unchangedItems.length,
        conflictCount: conflictItems.length,
        needsChange: renameItems.length > 0 || conflictItems.length > 0,
        renameItems,
        conflictItems,
        sampleUnchanged: unchangedItems.slice(0, 3).map((i) => i.oldName)
      });
    }

    // 2. Plan sibling subfolder renames (never renaming rootPath itself)
    if (renameFolders && includeSubfolders && dirInfo.subdirs.length > 0) {
      const { padWidth: folderPadWidth, items: subPlans } = await planSiblingRenames(
        dirInfo.subdirs,
        dirInfo.dirPath,
        padMode,
        normalizeNames,
        true
      );

      for (const sub of subPlans) {
        if (!sub.needsRename) continue;
        if (sub.conflict) totalConflicts += 1;
        folderRenames.push({
          ...sub,
          parentPath: dirInfo.dirPath,
          relativePath: path.relative(rootPath, sub.oldPath),
          newRelativePath: path.relative(rootPath, sub.newPath),
          depth: dirInfo.depth + 1,
          padWidth: folderPadWidth
        });
      }
    }
  }

  // Deepest folders first so child renames never invalidate parent paths during bottom-up pass
  folderRenames.sort((a, b) => b.depth - a.depth || a.oldName.localeCompare(b.oldName, 'vi'));

  const validFolderRenames = folderRenames.filter((f) => !f.conflict);

  return {
    rootPath,
    padMode,
    includeSubfolders,
    renameFolders,
    normalizeNames,
    summary: {
      totalDirectoriesScanned: visitedDirs.length,
      mangaFoldersWithImages: groups.length,
      foldersWithImageChanges: groups.filter((g) => g.renameCount > 0).length,
      totalImages,
      filesToRename: totalFilesToRename,
      foldersToRename: validFolderRenames.length,
      conflicts: totalConflicts
    },
    groups,
    folderRenames
  };
}

/**
 * Safely rename a batch of sibling items via a temporary filename to support cycles & case changes.
 */
async function twoPhaseRenameBatch(items, parentDir, isDirectory) {
  if (items.length === 0) return { renamed: 0, errors: [] };

  const staged = [];
  const errors = [];

  // Phase 1: Move originals to unique temporary paths
  for (const item of items) {
    const ext = isDirectory ? '' : path.extname(item.oldName);
    const tempName = `.tmp_ren_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const tempPath = path.join(parentDir, tempName);
    try {
      await fs.rename(item.oldPath, tempPath);
      staged.push({ ...item, tempPath });
    } catch (err) {
      errors.push({ path: item.oldPath, error: err.message });
    }
  }

  // Phase 2: Move temporary paths to final target names
  let renamed = 0;
  for (const item of staged) {
    try {
      if (item.needsConversion) {
        const result = await ensureX20ImageBuffer(await fs.readFile(item.tempPath), path.extname(item.oldName));
        await fs.writeFile(item.newPath, result.buffer, { flag: 'wx' });
        await fs.unlink(item.tempPath);
      } else {
        await fs.rename(item.tempPath, item.newPath);
      }
      renamed += 1;
    } catch (err) {
      // Best-effort rollback back to original path if final rename fails
      await fs.rename(item.tempPath, item.oldPath).catch(() => {});
      errors.push({ path: item.oldPath, error: err.message });
    }
  }

  return { renamed, errors };
}

/**
 * Execute manga image & chapter subfolder renames safely based on a fresh scan of rootPath.
 */
export async function executeMangaRename(rawRootPath, options = {}) {
  const plan = await scanMangaFolder(rawRootPath, options);
  const selectedFolders = Array.isArray(options.selectedFolderPaths)
    ? new Set(options.selectedFolderPaths.map((p) => path.resolve(cleanPathInput(p))))
    : null;
  const selectedSubfolders = Array.isArray(options.selectedSubfolderPaths)
    ? new Set(options.selectedSubfolderPaths.map((p) => path.resolve(cleanPathInput(p))))
    : null;
  const applyFolderRenames = options.applyFolderRenames !== false;

  let renamedFiles = 0;
  let renamedFolders = 0;
  const errors = [];

  // Step 1: Rename image files inside selected manga/chapter folders
  for (const group of plan.groups) {
    if (selectedFolders && !selectedFolders.has(path.resolve(group.folderPath))) {
      continue;
    }
    if (group.renameItems.length === 0) continue;

    const res = await twoPhaseRenameBatch(group.renameItems, group.folderPath, false);
    renamedFiles += res.renamed;
    errors.push(...res.errors);
  }

  // Step 2: Rename chapter/manga subfolders bottom-up (deepest first), grouped by parent+depth
  if (applyFolderRenames && plan.folderRenames.length > 0) {
    const validFolders = plan.folderRenames.filter((f) => {
      if (f.conflict) return false;
      const resolvedOld = path.resolve(f.oldPath);
      if (selectedSubfolders) {
        return selectedSubfolders.has(resolvedOld);
      }
      if (!selectedFolders) return true;
      for (const sel of selectedFolders) {
        if (sel === resolvedOld || sel.startsWith(resolvedOld + path.sep)) {
          return true;
        }
      }
      return false;
    });

    // Group by depth & parent directory so sibling folder renames run cleanly together
    const byParent = new Map();
    for (const item of validFolders) {
      const key = `${item.depth}::${item.parentPath}`;
      if (!byParent.has(key)) byParent.set(key, { depth: item.depth, parentPath: item.parentPath, items: [] });
      byParent.get(key).items.push(item);
    }

    const batches = Array.from(byParent.values()).sort((a, b) => b.depth - a.depth);
    for (const batch of batches) {
      const res = await twoPhaseRenameBatch(batch.items, batch.parentPath, true);
      renamedFolders += res.renamed;
      errors.push(...res.errors);
    }
  }

  return {
    rootPath: plan.rootPath,
    renamedFiles,
    renamedFolders,
    conflictsSkipped: plan.summary.conflicts,
    errors
  };
}
