/**
 * 符号表类 - 用于跟踪作用域中的变量、函数等符号
 */
class SymbolTable {
  /**
   * 构造函数
   * @param {SymbolTable|null} parent - 父作用域的符号表
   */
  constructor(parent = null) {
    this.symbols = new Map(); // 符号名称 -> 符号信息
    this.parent = parent;     // 父级符号表，用于实现作用域链
  }
  
  /**
   * 定义一个新符号
   * @param {string} name - 符号名称
   * @param {string} type - 符号类型（如'variable', 'function'等）
   * @param {Object} info - 额外的符号信息
   * @returns {Object} 符号信息对象
   */
  define(name, type, info = {}) {
    const symbol = { 
      name, 
      type,
      used: false,
      ...info 
    };
    this.symbols.set(name, symbol);
    return symbol;
  }
  
  /**
   * 查找符号，如果当前作用域没有，则查找父作用域
   * @param {string} name - 符号名称
   * @returns {Object|null} 符号信息或null（如果未找到）
   */
  resolve(name) {
    if (this.symbols.has(name)) {
      const symbol = this.symbols.get(name);
      symbol.used = true;
      return symbol;
    }
    
    if (this.parent) {
      return this.parent.resolve(name);
    }
    
    return null;
  }
  
  /**
   * 检查符号是否在当前作用域中定义（不检查父作用域）
   * @param {string} name - 符号名称
   * @returns {boolean} 如果符号已在当前作用域中定义，则为true
   */
  has(name) {
    return this.symbols.has(name);
  }
  
  /**
   * 获取当前作用域中定义的所有符号
   * @returns {Array} 符号信息对象的数组
   */
  getSymbols() {
    return Array.from(this.symbols.values());
  }
  
  /**
   * 创建一个子符号表（新作用域）
   * @returns {SymbolTable} 新创建的子符号表
   */
  createChildScope() {
    return new SymbolTable(this);
  }
}

module.exports = SymbolTable; 