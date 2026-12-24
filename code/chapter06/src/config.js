/**
 * 混淆器配置——只保留实现真正支持的开关。
 * 书稿里提过的 watermarkLevel / AES 字符串加密 / 控制流重组属于完整产品的能力，
 * 教学实现没有提供；这里不列虚假选项，避免"配置项写了、代码里没有"的落差。
 */
const defaultConfig = {
  remapOpcode: true,      // 操作码重映射
  encryptOperands: true,  // 操作数异或加密
  encryptPool: true,      // 常量位加密
  nopDensity: 0.5,        // NOP 注入密度（0 表示关闭）
  seed: 1337,             // 置换与密钥的种子；同一种子 → 同一份混淆结果
};

module.exports = { defaultConfig };
