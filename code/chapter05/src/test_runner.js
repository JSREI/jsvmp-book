const fs = require('fs');
const path = require('path');
const VM = require('./vm');
const VMDecoder = require('./decoder');

/**
 * 运行单个测试文件
 * @param {string} testFile - 测试文件路径
 */
async function runTest(testFile) {
  console.log(`\n运行测试: ${path.basename(testFile)}`);
  console.log('='.repeat(50));
  
  try {
    // 读取字节码文件
    const bytecode = fs.readFileSync(testFile);
    
    // 创建VM实例
    const vm = new VM();
    
    // 加载并运行字节码
    vm.loadBytecode(bytecode);
    vm.run();
    
    console.log('-'.repeat(50));
    console.log('测试完成\n');
  } catch (error) {
    console.error('测试失败:', error);
  }
}

/**
 * 运行目录下的所有测试
 * @param {string} testDir - 测试目录路径
 */
async function runAllTests(testDir) {
  console.log('开始运行所有测试...\n');
  
  // 获取所有.bin文件
  const files = fs.readdirSync(testDir)
    .filter(file => file.endsWith('.bin'))
    .map(file => path.join(testDir, file));
  
  // 按顺序运行所有测试
  for (const file of files) {
    await runTest(file);
  }
  
  console.log('所有测试运行完成！');
}

// 如果直接运行此文件
if (require.main === module) {
  const testDir = path.join(__dirname, '..', 'test_bytecode');
  runAllTests(testDir);
} 