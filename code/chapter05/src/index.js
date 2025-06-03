/**
 * JSVMP 虚拟机解释器入口
 */
const fs = require('fs');
const path = require('path');
const VM = require('./vm');
const VMDecoder = require('./decoder');
const { execSync } = require('child_process');

/**
 * 从字节码文件运行JSVMP程序
 * @param {string} filePath - 字节码文件路径
 */
function runBytecodeFile(filePath) {
  try {
    // 读取字节码文件
    const bytecode = fs.readFileSync(filePath);
    
    // 创建并初始化虚拟机
    const vm = new VM();
    
    // 加载字节码
    vm.loadBytecode(bytecode);
    
    // 运行虚拟机
    vm.run();
    
    return true;
  } catch (err) {
    console.error('运行字节码文件时出错:', err);
    throw err;
  }
}

/**
 * 编译并运行JavaScript文件
 * @param {string} inputFile - JavaScript源文件路径
 */
function runCompiledCode(inputFile) {
  try {
    // 确保第4章的编译器存在
    const compilerPath = path.join(__dirname, '../../chapter04/src/index.js');
    if (!fs.existsSync(compilerPath)) {
      throw new Error('找不到JSVMP编译器，请确保第4章的代码已经实现');
    }
    
    // 创建临时输出文件
    const outputFile = path.join(
      path.dirname(inputFile),
      `${path.basename(inputFile, path.extname(inputFile))}.jsvmp`
    );
    
    console.log('编译JavaScript文件...');
    
    // 调用编译器
    const cmd = `node "${compilerPath}" "${inputFile}" "${outputFile}"`;
    execSync(cmd, { stdio: 'inherit' });
    
    console.log('运行编译后的字节码...\n');
    
    // 运行生成的字节码
    runBytecodeFile(outputFile);
    
    console.log('\n执行完成');
    
    // 清理临时文件
    fs.unlinkSync(outputFile);
    
    return true;
  } catch (err) {
    console.error('编译并运行代码时出错:', err);
    throw err;
  }
}

/**
 * 直接解释执行JavaScript代码
 * @param {string} jsCode - JavaScript代码
 */
function interpretJS(jsCode) {
  try {
    // 创建临时JS文件
    const tmpDir = path.join(__dirname, '../tmp');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir);
    }
    
    const tmpFile = path.join(tmpDir, 'temp.js');
    fs.writeFileSync(tmpFile, jsCode);
    
    // 编译并运行
    const result = runCompiledCode(tmpFile);
    
    // 清理临时文件
    fs.unlinkSync(tmpFile);
    
    return result;
  } catch (err) {
    console.error('解释执行JavaScript代码时出错:', err);
    throw err;
  }
}

/**
 * 显示使用帮助
 */
function showUsage() {
  console.log('JSVMP 虚拟机解释器');
  console.log('用法:');
  console.log('  node index.js run <bytecode-file>     运行JSVMP字节码文件');
  console.log('  node index.js interpret <js-file>     解释执行JavaScript文件');
  console.log('  node index.js help                    显示帮助信息');
  console.log('\n示例:');
  console.log('  node index.js run ../test_bytecode/factorial.jsvmp');
  console.log('  node index.js interpret ../examples/factorial.js');
}

/**
 * 主函数 - 处理命令行参数
 */
function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === 'help') {
    showUsage();
    return;
  }
  
  const command = args[0];
  
  switch (command) {
    case 'run':
      if (args.length < 2) {
        console.error('错误: 缺少字节码文件路径');
        showUsage();
        process.exit(1);
      }
      runBytecodeFile(args[1]);
      break;
      
    case 'interpret':
      if (args.length < 2) {
        console.error('错误: 缺少JavaScript文件路径');
        showUsage();
        process.exit(1);
      }
      runCompiledCode(args[1]);
      break;
      
    default:
      console.error(`错误: 未知命令 '${command}'`);
      showUsage();
      process.exit(1);
  }
}

// 如果直接运行此文件
if (require.main === module) {
  main();
}

module.exports = {
  runBytecodeFile,
  runCompiledCode,
  interpretJS
}; 