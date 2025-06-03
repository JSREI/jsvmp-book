/**
 * 编译JavaScript示例并用虚拟机运行
 * 
 * 本脚本演示如何将JavaScript代码编译为JSVMP字节码，
 * 然后使用虚拟机解释器执行该字节码。
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 示例文件
const exampleFiles = [
  'simple.js',
  'factorial.js', 
  'objects.js'
];

// 字节码输出目录
const bytecodeDir = path.join(__dirname, '../test_bytecode');

// 确保输出目录存在
if (!fs.existsSync(bytecodeDir)) {
  fs.mkdirSync(bytecodeDir);
}

// 编译器路径
const compilerPath = path.join(__dirname, '../../chapter04/src/index.js');

/**
 * 编译JavaScript示例为字节码
 */
function compileExamples() {
  console.log('开始编译JavaScript示例...\n');
  
  exampleFiles.forEach(file => {
    const sourcePath = path.join(__dirname, file);
    const outputPath = path.join(bytecodeDir, file.replace('.js', '.jsvmp'));
    
    console.log(`编译 ${file}...`);
    
    try {
      // 调用第4章的编译器
      const cmd = `node "${compilerPath}" "${sourcePath}" "${outputPath}"`;
      execSync(cmd, { stdio: 'inherit' });
      console.log(`成功: ${outputPath}\n`);
    } catch (err) {
      console.error(`编译 ${file} 失败:`, err.message);
    }
  });
  
  console.log('编译完成!');
}

/**
 * 运行编译后的字节码文件
 */
function runCompiledExamples() {
  console.log('\n开始运行编译后的字节码...\n');
  
  const vmRunner = require('../src/index');
  
  exampleFiles.forEach(file => {
    const bytecodeFile = path.join(bytecodeDir, file.replace('.js', '.jsvmp'));
    
    if (fs.existsSync(bytecodeFile)) {
      console.log(`运行 ${file.replace('.js', '.jsvmp')}...\n`);
      
      try {
        vmRunner.runBytecodeFile(bytecodeFile);
        console.log(`\n成功执行 ${file}\n`);
        console.log('-'.repeat(50));
      } catch (err) {
        console.error(`运行 ${file} 失败:`, err);
      }
    } else {
      console.log(`跳过 ${file}: 字节码文件不存在`);
    }
  });
  
  console.log('\n所有示例运行完成!');
}

// 如果直接运行此脚本
if (require.main === module) {
  // 先编译
  compileExamples();
  
  // 然后运行
  runCompiledExamples();
}

module.exports = {
  compileExamples,
  runCompiledExamples
}; 