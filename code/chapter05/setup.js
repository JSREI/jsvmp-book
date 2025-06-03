/**
 * JSVMP虚拟机解释器初始化脚本
 * 
 * 此脚本用于创建项目所需的目录结构，并准备测试环境
 */

const fs = require('fs-extra');
const path = require('path');

// 目录列表
const directories = [
  'test_bytecode', // 测试字节码目录
  'tmp',           // 临时文件目录
];

// 创建目录
console.log('创建项目目录结构...');
directories.forEach(dir => {
  const dirPath = path.join(__dirname, dir);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`创建目录: ${dir}`);
  } else {
    console.log(`目录已存在: ${dir}`);
  }
});

// 检查第4章编译器
const compilerPath = path.join(__dirname, '../chapter04/src/index.js');
if (fs.existsSync(compilerPath)) {
  console.log('检测到第4章编译器，可以正常使用。');
} else {
  console.warn('警告: 未找到第4章编译器。请先完成第4章的实现，或者手动提供字节码文件用于测试。');
}

// 创建一个简单的示例字节码文件(如果不存在)
const sampleBytecodeFile = path.join(__dirname, 'test_bytecode', 'hello.jsvmp');
if (!fs.existsSync(sampleBytecodeFile)) {
  console.log('创建示例字节码文件...');
  
  // 这是一个手动构造的字节码，打印"Hello, JSVMP World!"
  // 注意：这不是从真实JavaScript代码编译而来，仅作为示例
  const bytecode = Buffer.from([
    // JSVMP文件头
    0x4A, 0x53, 0x56, 0x4D, 0x50, 0x01, 0x00,
    
    // 指令数量 (7)
    0x07, 0x00, 0x00, 0x00,
    
    // LOAD_CONST r0, "Hello, JSVMP World!"
    0x01, 0x00, 0x02, 0x13, 0x00, 0x00, 0x00, 
    0x48, 0x65, 0x6C, 0x6C, 0x6F, 0x2C, 0x20, 0x4A, 0x53, 0x56, 0x4D, 0x50, 0x20, 0x57, 0x6F, 0x72, 0x6C, 0x64, 0x21,
    
    // LOAD_VAR r1, "console" 
    0x02, 0x01, 0x07, 0x00, 0x00, 0x00, 0x63, 0x6F, 0x6E, 0x73, 0x6F, 0x6C, 0x65,
    
    // LOAD_CONST r2, "log"
    0x01, 0x02, 0x02, 0x03, 0x00, 0x00, 0x00, 0x6C, 0x6F, 0x67,
    
    // GET_PROP r3, r1, r2
    0x42, 0x03, 0x01, 0x02,
    
    // CALL r4, r3, 1, r0
    0x33, 0x04, 0x03, 0x01, 0x00,
    
    // LOAD_CONST r5, undefined
    0x01, 0x05, 0x05,
    
    // END
    0xFF
  ]);
  
  fs.writeFileSync(sampleBytecodeFile, bytecode);
  console.log(`示例字节码已保存到: ${sampleBytecodeFile}`);
}

console.log('\n初始化完成! 现在您可以运行虚拟机解释器了。');
console.log('\n示例命令:');
console.log('  node src/index.js run test_bytecode/hello.jsvmp');
console.log('  node examples/compile-and-run.js');
console.log('  npm test'); 