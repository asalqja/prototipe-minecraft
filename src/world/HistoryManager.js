const MAX_HISTORY = 40;

export class HistoryManager {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
  }

  record(changes, label = 'aksi') {
    if (!Array.isArray(changes) || changes.length === 0) return;
    const filtered = changes.filter((c) => c.prevId !== c.nextId);
    if (filtered.length === 0) return;

    this.undoStack.push({ changes: filtered, label });
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo(world, onColumnUpdate) {
    if (this.undoStack.length === 0) return null;
    const entry = this.undoStack.pop();
    for (let i = entry.changes.length - 1; i >= 0; i--) {
      const c = entry.changes[i];
      world.setBlock(c.x, c.y, c.z, c.prevId);
      if (onColumnUpdate) onColumnUpdate(c.x, c.z);
    }
    this.redoStack.push(entry);
    return { count: entry.changes.length, label: entry.label };
  }

  redo(world, onColumnUpdate) {
    if (this.redoStack.length === 0) return null;
    const entry = this.redoStack.pop();
    for (let i = 0; i < entry.changes.length; i++) {
      const c = entry.changes[i];
      world.setBlock(c.x, c.y, c.z, c.nextId);
      if (onColumnUpdate) onColumnUpdate(c.x, c.z);
    }
    this.undoStack.push(entry);
    return { count: entry.changes.length, label: entry.label };
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  getCounts() {
    return {
      undo: this.undoStack.length,
      redo: this.redoStack.length,
    };
  }
}
