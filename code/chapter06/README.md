# JSVMP混淆器

本项目实现了JSVMP的代码混淆与保护功能，包括指令混淆、控制流混淆、数据保护和反调试等特性。

## 项目结构

```
src/
  ├── obfuscator/           # 混淆器核心实现
  │   ├── instruction.js    # 指令混淆
  │   ├── controlflow.js    # 控制流混淆
  │   ├── data.js          # 数据保护
  │   └── antidebug.js     # 反调试实现
  ├── utils/               # 工具函数
  │   ├── crypto.js        # 加密工具
  │   ├── random.js        # 随机数生成
  │   └── transform.js     # 代码转换工具
  ├── config.js           # 配置文件
  └── index.js            # 入口文件
test/                    # 测试用例
  ├── instruction.test.js
  ├── controlflow.test.js
  ├── data.test.js
  └── antidebug.test.js
examples/               # 示例代码
  ├── simple.js         # 简单示例
  ├── advanced.js       # 高级示例
  └── run.js           # 运行示例
```

## 功能特性

1. 指令混淆
   - 动态指令编码
   - 操作码映射
   - 指令多态变换
   - 指令流水印

2. 控制流混淆
   - 基本块重排序
   - 虚假分支注入
   - 循环变形
   - 间接跳转

3. 数据保护
   - 字符串加密
   - 常量保护
   - 动态解密
   - 白盒加密

4. 反调试保护
   - 开发者工具检测
   - 断点检测
   - 时间差检测
   - 环境检测

## 使用方法

1. 安装依赖：
```bash
npm install
```

2. 运行测试：
```bash
npm test
```

3. 构建项目：
```bash
npm run build
```

4. 运行示例：
```bash
npm run example
```

## 配置选项

在`src/config.js`中可以配置混淆参数：

```javascript
{
  instruction: {
    enableDynamicEncoding: true,    // 启用动态指令编码
    enablePolymorphism: true,       // 启用指令多态
    watermarkLevel: 'medium'        // 水印强度
  },
  controlFlow: {
    enableFakeJumps: true,         // 启用虚假跳转
    blockReorderingLevel: 'high',   // 块重排序级别
    loopTransformLevel: 'medium'    // 循环变形级别
  },
  data: {
    stringEncryption: 'aes',       // 字符串加密算法
    constantProtection: true,      // 常量保护
    whiteBoxLevel: 'high'         // 白盒保护级别
  },
  antiDebug: {
    enableDevToolsCheck: true,     // 检测开发者工具
    enableTimeCheck: true,         // 检测时间差
    enableStackTrace: true         // 检测堆栈跟踪
  }
}
```

## API文档

### 基本用法

```javascript
const { obfuscate } = require('jsvmp-obfuscator');

// 混淆代码
const result = obfuscate(sourceCode, {
  // 配置选项
});

// 输出混淆后的代码
console.log(result.code);
```

### 高级用法

```javascript
const { createObfuscator } = require('jsvmp-obfuscator');

// 创建混淆器实例
const obfuscator = createObfuscator({
  // 自定义配置
});

// 添加自定义转换器
obfuscator.addTransformer(myCustomTransformer);

// 执行混淆
const result = obfuscator.process(sourceCode);
```

## 注意事项

1. 混淆会增加代码体积，建议只对关键代码进行保护
2. 过度混淆可能影响性能，请根据实际需求调整配置
3. 某些混淆选项可能与特定浏览器不兼容，使用前请充分测试
4. 建议保留原始代码映射，以便调试和维护 