/**
 * JSVMP 虚拟机解释器测试脚本
 */
const fs = require('fs');
const path = require('path');
const VM = require('./vm');
const { runBytecodeFile } = require('./index');

// 测试用例目录
const TEST_BYTECODE_DIR = path.join(__dirname, '../test_bytecode');
// 从第4章编译器产生的字节码目录
const CHAPTER4_OUTPUT_DIR = path.join(__dirname, '../../chapter04/test_output');

/**
 * 测试指定的字节码文件
 * @param {string} filePath - 字节码文件路径
 * @param {string} description - 测试描述
 */
function testBytecodeFile(filePath, description) {
  console.log('\n' + '='.repeat(60));
  console.log(`测试: ${description}`);
  console.log('='.repeat(60));
  
  try {
    // 运行字节码文件
    runBytecodeFile(filePath);
    console.log('测试通过!');
  } catch (err) {
    console.error('测试失败:', err);
  }
}

/**
 * 运行所有测试
 */
function runAllTests() {
  console.log('开始测试JSVMP虚拟机解释器...\n');
  
  // 创建测试目录
  if (!fs.existsSync(TEST_BYTECODE_DIR)) {
    fs.mkdirSync(TEST_BYTECODE_DIR);
  }
  
  // 1. 测试内置的示例字节码文件
  const examples = [
    { file: 'simple.jsvmp', desc: '简单算术运算' },
    { file: 'factorial.jsvmp', desc: '递归阶乘函数' },
    { file: 'objects.jsvmp', desc: '对象和数组操作' }
  ];
  
  for (const example of examples) {
    const filePath = path.join(TEST_BYTECODE_DIR, example.file);
    if (fs.existsSync(filePath)) {
      testBytecodeFile(filePath, example.desc);
    } else {
      console.log(`跳过测试 ${example.desc}: 文件 ${filePath} 不存在`);
    }
  }
  
  // 2. 测试第4章编译器生成的字节码
  if (fs.existsSync(CHAPTER4_OUTPUT_DIR)) {
    const files = fs.readdirSync(CHAPTER4_OUTPUT_DIR)
      .filter(file => file.endsWith('.jsvmp'));
    
    for (const file of files) {
      const filePath = path.join(CHAPTER4_OUTPUT_DIR, file);
      testBytecodeFile(filePath, `第4章编译器生成的字节码: ${file}`);
    }
  } else {
    console.log('第4章编译器输出目录不存在，跳过相关测试');
  }
  
  console.log('\n所有测试完成!');
}

// 直接运行此脚本时执行所有测试
if (require.main === module) {
  runAllTests();
}

module.exports = {
  testBytecodeFile,
  runAllTests
}; 