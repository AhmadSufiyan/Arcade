/**
 * Generic zero-allocation object pool using swap-and-pop active tracking.
 */
export class ObjectPool {
  /**
   * @template T
   * @param {() => T} factory
   * @param {number} initialCapacity
   * @param {number} maxCapacity
   */
  constructor(factory, initialCapacity = 64, maxCapacity = 1024) {
    this._factory = factory;
    this._maxCapacity = maxCapacity;
    this._free = [];
    this.active = [];

    for (let i = 0; i < initialCapacity; i++) {
      this._free.push(this._factory());
    }
  }

  /**
   * Acquire an inactive instance, or recycle the oldest active item if at capacity.
   */
  acquire() {
    let item;
    if (this._free.length > 0) {
      item = this._free.pop();
    } else if (this.active.length + this._free.length < this._maxCapacity) {
      item = this._factory();
    } else {
      // Recycle oldest active instance to guarantee bounded memory
      item = this.active[0];
      this.active[0] = this.active[this.active.length - 1];
      this.active.pop();
    }
    this.active.push(item);
    return item;
  }

  /**
   * Update every active object; release any item whose callback returns false.
   * @param {(item: any) => boolean} fn
   */
  update(fn) {
    let i = 0;
    while (i < this.active.length) {
      const item = this.active[i];
      if (fn(item) === false) {
        this._releaseAt(i);
      } else {
        i += 1;
      }
    }
  }

  _releaseAt(index) {
    const lastIdx = this.active.length - 1;
    const item = this.active[index];
    if (index !== lastIdx) {
      this.active[index] = this.active[lastIdx];
    }
    this.active.pop();
    this._free.push(item);
  }

  clear() {
    while (this.active.length > 0) {
      this._free.push(this.active.pop());
    }
  }
}
