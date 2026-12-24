/**
 * VM函数类
 * 表示一个JSVMP函数对象
 */
class VMFunction {
  /**
   * 构造函数
   * @param {string} name - 函数名
   * @param {number} paramCount - 参数个数
   * @param {number} instructionPointer - 函数体起始指令地址
   * @param {Environment} [capturedEnv] - 捕获的环境（闭包）
   */
  constructor(name, paramCount, instructionPointer, capturedEnv = null, paramNames = []) {
    this.name = name;
    this.paramCount = paramCount;
    this.instructionPointer = instructionPointer;
    this.capturedEnv = capturedEnv;
    this.paramNames = paramNames;
  }
  
  /**
   * 获取函数名
   * @returns {string}
   */
  getName() {
    return this.name;
  }
  
  /**
   * 获取参数个数
   * @returns {number}
   */
  getParamCount() {
    return this.paramCount;
  }
  
  /**
   * 获取函数体起始指令地址
   * @returns {number}
   */
  getInstructionPointer() {
    return this.instructionPointer;
  }
  
  /**
   * 获取捕获的环境（闭包）
   * @returns {Environment|null}
   */
  getCapturedEnv() {
    return this.capturedEnv;
  }
  
  /**
   * 设置捕获的环境（闭包）
   * @param {Environment} env - 要捕获的环境
   */
  setCapturedEnv(env) {
    this.capturedEnv = env;
  }
  
  /**
   * 转换为字符串表示
   * @returns {string}
   */
  toString() {
    return `[Function: ${this.name}]`;
  }
  
  /**
   * 创建闭包函数
   * @param {VMFunction} func - 原函数
   * @param {Object} env - 捕获的环境
   * @returns {VMFunction} 闭包函数
   */
  static createClosure(func, env) {
    return new VMFunction(
      func.name,
      func.paramCount,
      func.instructionPointer,
      env
    );
  }
  
  /**
   * 创建匿名函数
   * @param {number} paramCount - 参数数量
   * @param {number} instructionPointer - 函数体指令地址
   * @param {Object} env - 函数的词法环境
   * @returns {VMFunction} 匿名函数
   */
  static createAnonymous(paramCount, instructionPointer, env = null) {
    return new VMFunction('', paramCount, instructionPointer, env);
  }
  
  /**
   * 检查函数是否为闭包
   * @returns {boolean} 是否为闭包
   */
  isClosure() {
    return this.capturedEnv !== null;
  }
}

module.exports = VMFunction; 