export class Board {
  constructor(width = 10, height = 20) {
    if (!Number.isInteger(width) || width <= 0) {
      throw new Error('Board width must be a positive integer');
    }
    if (!Number.isInteger(height) || height <= 0) {
      throw new Error('Board height must be a positive integer');
    }
    this.width = width;
    this.height = height;
    this.reset();
  }

  reset() {
    this.grid = Array.from({ length: this.height }, () => Array(this.width).fill(null));
  }

  isInside(x, y) {
    return Number.isInteger(x) && Number.isInteger(y)
      && x >= 0 && x < this.width
      && y >= 0 && y < this.height;
  }

  getCell(x, y) {
    return this.isInside(x, y) ? this.grid[y][x] : null;
  }

  canPlace(cells) {
    return cells.every(({ x, y }) => this.isInside(x, y) && this.grid[y][x] === null);
  }

  lock(cells, type) {
    for (const { x, y } of cells) {
      if (!this.isInside(x, y)) {
        throw new Error(`Cannot lock cell outside board: (${x}, ${y})`);
      }
      this.grid[y][x] = type;
    }
  }

  isRowFull(y) {
    return this.isInside(0, y) && this.grid[y].every((cell) => cell !== null);
  }

  getFullRows() {
    const rows = [];
    for (let y = 0; y < this.height; y += 1) {
      if (this.isRowFull(y)) rows.push(y);
    }
    return rows;
  }

  clearLines() {
    const remaining = this.grid.filter((row) => row.some((cell) => cell === null));
    const cleared = this.height - remaining.length;
    if (cleared > 0) {
      while (remaining.length < this.height) {
        remaining.unshift(Array(this.width).fill(null));
      }
      this.grid = remaining;
    }
    return cleared;
  }

  getDropDistance(cells) {
    let distance = 0;
    while (distance < this.height) {
      const shifted = cells.map((cell) => ({ x: cell.x, y: cell.y + distance + 1 }));
      if (!this.canPlace(shifted)) break;
      distance += 1;
    }
    return distance;
  }

  isEmpty() {
    return this.grid.every((row) => row.every((cell) => cell === null));
  }
}
