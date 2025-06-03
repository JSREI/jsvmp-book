/**
 * JSVMP混淆器配置选项
 */
const defaultConfig = {
  // 指令混淆配置
  instruction: {
    // 是否启用动态指令编码
    enableDynamicEncoding: true,
    
    // 是否启用指令多态变换
    enablePolymorphism: true,
    
    // 水印强度：'low', 'medium', 'high'
    watermarkLevel: 'medium',
    
    // 指令映射表更新频率（指令数）
    mappingUpdateInterval: 1000,
    
    // 是否启用指令重排序
    enableReordering: true
  },

  // 控制流混淆配置
  controlFlow: {
    // 是否启用虚假跳转
    enableFakeJumps: true,
    
    // 基本块重排序级别：'low', 'medium', 'high'
    blockReorderingLevel: 'medium',
    
    // 循环变形级别：'low', 'medium', 'high'
    loopTransformLevel: 'medium',
    
    // 虚假分支注入概率（0-1）
    fakeBranchProbability: 0.3,
    
    // 是否启用不透明谓词
    enableOpaquePredicate: true
  },

  // 数据保护配置
  data: {
    // 字符串加密算法：'none', 'base64', 'aes', 'custom'
    stringEncryption: 'aes',
    
    // 是否启用常量保护
    constantProtection: true,
    
    // 白盒保护级别：'low', 'medium', 'high'
    whiteBoxLevel: 'medium',
    
    // 是否启用动态解密
    enableDynamicDecryption: true,
    
    // 加密密钥更新间隔（毫秒）
    keyUpdateInterval: 300000
  },

  // 反调试保护配置
  antiDebug: {
    // 是否检测开发者工具
    enableDevToolsCheck: true,
    
    // 是否检测时间差
    enableTimeCheck: true,
    
    // 是否检测堆栈跟踪
    enableStackTrace: true,
    
    // 检测间隔（毫秒）
    checkInterval: 1000,
    
    // 检测到调试行为时的处理：'warn', 'error', 'crash'
    debugAction: 'error'
  },

  // 性能相关配置
  performance: {
    // 是否启用性能优化
    enableOptimization: true,
    
    // 最大混淆迭代次数
    maxIterations: 3,
    
    // 是否保留源码映射
    sourceMap: false,
    
    // 是否压缩混淆后的代码
    compress: true
  }
};

/**
 * 合并用户配置和默认配置
 * @param {Object} userConfig - 用户提供的配置
 * @returns {Object} 合并后的配置
 */
function mergeConfig(userConfig = {}) {
  const result = { ...defaultConfig };
  
  // 递归合并配置对象
  function deepMerge(target, source) {
    for (const key in source) {
      if (source[key] instanceof Object && !Array.isArray(source[key])) {
        target[key] = deepMerge(target[key] || {}, source[key]);
      } else {
        target[key] = source[key];
      }
    }
    return target;
  }
  
  return deepMerge(result, userConfig);
}

module.exports = {
  defaultConfig,
  mergeConfig
}; 