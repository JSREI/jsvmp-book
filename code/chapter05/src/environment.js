/**
 * Environment类 - 环境记录
 * 用于管理变量作用域
 */
class Environment {
  /**
   * 构造函数
   * @param {Environment} [parent] - 父环境
   */
  constructor(parent = null) {
    this.parent = parent;
    this.variables = new Map();
  }
  
  /**
   * 定义新变量
   * @param {string} name - 变量名
   * @param {*} value - 变量值
   */
  define(name, value) {
    this.variables.set(name, value);
  }
  
  /**
   * 获取变量值
   * @param {string} name - 变量名
   * @returns {*} 变量值
   */
  get(name) {
    return this.variables.get(name);
  }
  
  /**
   * 设置变量值
   * @param {string} name - 变量名
   * @param {*} value - 变量值
   * @returns {boolean} 是否成功设置
   */
  set(name, value) {
    // 先在当前环境中查找
    if (this.variables.has(name)) {
      this.variables.set(name, value);
      return true;
    }
    
    // 如果当前环境没有，则在父环境中查找并设置
    if (this.parent) {
      return this.parent.set(name, value);
    }
    
    // 如果找不到变量，则在当前环境中创建
    this.variables.set(name, value);
    return true;
  }
  
  /**
   * 检查变量是否存在
   * @param {string} name - 变量名
   * @returns {boolean}
   */
  has(name) {
    return this.variables.has(name) || (this.parent && this.parent.has(name));
  }
  
  /**
   * 在当前环境及其父环境中查找变量
   * @param {string} name - 变量名
   * @returns {*} 变量值
   */
  lookup(name) {
    if (this.variables.has(name)) {
      return this.variables.get(name);
    }
    if (this.parent) {
      return this.parent.lookup(name);
    }
    return undefined;
  }
  
  /**
   * 获取父环境
   * @returns {Environment|null}
   */
  getParent() {
    return this.parent;
  }
}

module.exports = Environment; 