/**
 * VMValue类 - 虚拟机中统一的值表示
 * 
 * 用于表示JavaScript中的各种数据类型，
 * 包括: number, string, boolean, object, null, undefined, function
 */
class VMValue {
  /**
   * 构造函数
   * @param {string} type - 值类型
   * @param {any} value - 实际值
   */
  constructor(type, value) {
    this.type = type;
    this.value = value;
  }
  
  // 类型检查方法
  isNumber() { return this.type === 'number'; }
  isString() { return this.type === 'string'; }
  isBoolean() { return this.type === 'boolean'; }
  isObject() { return this.type === 'object'; }
  isArray() { return this.type === 'object' && Array.isArray(this.value); }
  isUndefined() { return this.type === 'undefined'; }
  isNull() { return this.type === 'null'; }
  isFunction() { return this.type === 'function' || this.type === 'native-function'; }
  isNativeFunction() { return this.type === 'native-function'; }
  
  /**
   * 转换为数值
   * @returns {number} 数值表示
   */
  toNumber() {
    if (this.isNumber()) {
      return this.value;
    }
    if (this.isString()) {
      return Number(this.value);
    }
    if (this.isBoolean()) {
      return this.value ? 1 : 0;
    }
    if (this.isNull()) {
      return 0;
    }
    if (this.isUndefined()) {
      return NaN;
    }
    return NaN;
  }
  
  /**
   * 转换为字符串
   * @returns {string} 字符串表示
   */
  toString() {
    if (this.isString()) {
      return this.value;
    }
    if (this.isNumber()) {
      return String(this.value);
    }
    if (this.isBoolean()) {
      return String(this.value);
    }
    if (this.isNull()) {
      return 'null';
    }
    if (this.isUndefined()) {
      return 'undefined';
    }
    if (this.isFunction()) {
      return '[Function]';
    }
    if (this.isObject()) {
      try {
        return JSON.stringify(this.value);
      } catch (e) {
        return '[Object]';
      }
    }
    return '';
  }
  
  /**
   * 转换为布尔值
   * @returns {boolean} 布尔值表示
   */
  toBoolean() {
    if (this.isBoolean()) {
      return this.value;
    }
    if (this.isNumber()) {
      return this.value !== 0 && !isNaN(this.value);
    }
    if (this.isString()) {
      return this.value.length > 0;
    }
    if (this.isNull() || this.isUndefined()) {
      return false;
    }
    return true;
  }
  
  /**
   * 松散相等比较 (==)
   * @param {VMValue} other - 要比较的值
   * @returns {boolean} 是否相等
   */
  equals(other) {
    if (this.type === other.type) {
      return this.value === other.value;
    }
    if (this.isNumber() && other.isString()) {
      return this.value === Number(other.value);
    }
    if (this.isString() && other.isNumber()) {
      return Number(this.value) === other.value;
    }
    if (this.isNull() && other.isUndefined()) {
      return true;
    }
    if (this.isUndefined() && other.isNull()) {
      return true;
    }
    return false;
  }
  
  /**
   * 严格相等比较 (===)
   * @param {VMValue} other - 要比较的值
   * @returns {boolean} 是否严格相等
   */
  strictEquals(other) {
    return this.type === other.type && this.value === other.value;
  }
  
  /**
   * 获取对象属性
   * @param {string} key - 属性名
   * @returns {VMValue}
   */
  getProperty(key) {
    if (!this.isObject() && !this.isFunction()) {
      return VMValue.undefined();
    }
    
    const value = this.value[key];
    
    if (value === undefined) {
      return VMValue.undefined();
    }
    
    // 如果是函数，需要特殊处理：绑定所属对象作为 this，并明确标成 native-function，
    // 否则 VM 会把它当成"VM 函数"去读 func.instructionPointer（那是一个普通 JS 函数，没有这个字段）。
    if (typeof value === 'function') {
      return new VMValue('native-function', value.bind(this.value));
    }
    
    return value instanceof VMValue ? value : VMValue.fromNative(value);
  }
  
  /**
   * 设置属性值
   * @param {string|VMValue} prop - 属性名
   * @param {VMValue} value - 属性值
   */
  setProperty(prop, value) {
    if (!this.isObject() && !this.isFunction()) {
      throw new Error(`Cannot set property of ${this.type}`);
    }
    
    const propName = prop instanceof VMValue ? prop.toString() : String(prop);
    this.value[propName] = value;
  }
  
  /**
   * 将JavaScript原生值转换为VMValue
   * @param {any} nativeValue - JavaScript原生值
   * @returns {VMValue} 转换后的VMValue
   */
  static fromNative(nativeValue) {
    if (nativeValue === null) {
      return new VMValue('null', null);
    }
    if (nativeValue === undefined) {
      return new VMValue('undefined', undefined);
    }
    if (typeof nativeValue === 'number') {
      return new VMValue('number', nativeValue);
    }
    if (typeof nativeValue === 'string') {
      return new VMValue('string', nativeValue);
    }
    if (typeof nativeValue === 'boolean') {
      return new VMValue('boolean', nativeValue);
    }
    if (typeof nativeValue === 'function') {
      // 来自宿主的函数一律是原生函数；VM 函数对象由 DEF_FUNC 直接构造，不走这条路径
      return new VMValue('native-function', nativeValue);
    }
    if (typeof nativeValue === 'object') {
      return new VMValue('object', nativeValue);
    }
    return new VMValue('undefined', undefined);
  }
  
  /**
   * 创建未定义值
   * @returns {VMValue} 未定义值
   */
  static undefined() {
    return new VMValue('undefined', undefined);
  }
  
  /**
   * 创建空值
   * @returns {VMValue} 空值
   */
  static null() {
    return new VMValue('null', null);
  }
  
  /**
   * 创建数字值
   * @param {number} value - 数字值
   * @returns {VMValue} VMValue包装的数字
   */
  static number(value) {
    return new VMValue('number', Number(value));
  }
  
  /**
   * 创建字符串值
   * @param {string} value - 字符串值
   * @returns {VMValue} VMValue包装的字符串
   */
  static string(value) {
    return new VMValue('string', String(value));
  }
  
  /**
   * 创建布尔值
   * @param {boolean} value - 布尔值
   * @returns {VMValue} VMValue包装的布尔值
   */
  static boolean(value) {
    return new VMValue('boolean', Boolean(value));
  }
  
  /**
   * 创建对象值
   * @param {Object} value - JavaScript对象
   * @returns {VMValue} VMValue包装的对象
   */
  static object(value = {}) {
    return new VMValue('object', value);
  }
}

module.exports = VMValue; 