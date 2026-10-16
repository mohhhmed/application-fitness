/**
 * Uniquement pour Docker sous Windows/macOS.
 *
 * Les modifications faites sur la machine hôte ne génèrent pas d'événements
 * de fichiers (inotify) dans le conteneur, et Metro n'a pas de mode "polling".
 * Ce script scrute les fichiers du projet et, quand l'un d'eux change, le
 * ré-horodate depuis le conteneur : Metro reçoit alors un événement et recharge.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IGNORED = new Set(['node_modules', '.expo', '.git', 'dist', 'web-build']);
const INTERVAL_MS = 1000;

function scan(dir, files = new Map()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(fullPath, files);
    } else if (entry.isFile()) {
      files.set(fullPath, fs.statSync(fullPath).mtimeMs);
    }
  }
  return files;
}

let previous = scan(ROOT);

setInterval(() => {
  let current;
  try {
    current = scan(ROOT);
  } catch {
    return; // fichier supprimé pendant le scan : on réessaie au prochain tour
  }
  for (const [file, mtime] of current) {
    if (previous.get(file) !== mtime) {
      try {
        const now = new Date();
        fs.utimesSync(file, now, now);
        current.set(file, fs.statSync(file).mtimeMs);
      } catch {
        // fichier supprimé entre-temps
      }
    }
  }
  previous = current;
}, INTERVAL_MS);
