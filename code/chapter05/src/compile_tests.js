const fs = require('fs');
const path = require('path');
const Assembler = require('./assembler');

/**
 * 编译单个文件
 * @param {string} sourceFile - 源文件路径
 */
function compileFile(sourceFile) {
  const outputFile = sourceFile.replace('.jsvmp', '.bin');
  console.log(`编译 ${path.basename(sourceFile)} ...`);
  
  try {
    const source = fs.readFileSync(sourceFile, 'utf8');
    const assembler = new Assembler();
    const bytecode = assembler.assemble(source);
    fs.writeFileSync(outputFile, bytecode);
    console.log(`  -> ${path.basename(outputFile)}`);
  } catch (error) {
    console.error(`  编译失败: ${error.message}`);
  }
}

/**
 * 编译目录下的所有测试文件
 * @param {string} testDir - 测试目录路径
 */
function compileAllTests(testDir) {
  console.log('开始编译测试文件...\n');
  
  // 获取所有.jsvmp文件
  const files = fs.readdirSync(testDir)
    .filter(file => file.endsWith('.jsvmp'))
    .map(file => path.join(testDir, file));
  
  // 编译每个文件
  for (const file of files) {
    compileFile(file);
  }
  
  console.log('\n所有文件编译完成！');
}

// 如果直接运行此文件
if (require.main === module) {
  const testDir = path.join(__dirname, '..', 'test_bytecode');
  compileAllTests(testDir);
} 