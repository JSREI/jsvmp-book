/**
 * JSVMP 编译器主程序
 */
const fs = require('fs');
const path = require('path');
const ASTCompiler = require('./astCompiler');
const InstructionEncoder = require('./encoder');

/**
 * 将JavaScript代码编译为VM指令
 * @param {string} jsCode - JavaScript源代码
 * @returns {Array} 编译生成的指令序列
 */
function compileJS(jsCode) {
  const compiler = new ASTCompiler();
  const instructions = compiler.compile(jsCode);
  
  // 打印生成的指令
  console.log('生成的VM指令:');
  instructions.forEach((instr, i) => {
    const opcodeName = require('./instructionGenerator').getOpcodeName(instr.opcode);
    console.log(`${i}: ${opcodeName} ${instr.operands.join(', ')}`);
  });
  
  return instructions;
}

/**
 * 将指令序列序列化为二进制字节码
 * @param {Array} instructions - 指令序列
 * @returns {Uint8Array} 二进制字节码
 */
function serializeInstructions(instructions) {
  const encoder = new InstructionEncoder();
  
  // 写入头部信息: JSVMP魔数和版本号
  encoder.writeByte(0x4A); // 'J'
  encoder.writeByte(0x53); // 'S'
  encoder.writeByte(0x56); // 'V'
  encoder.writeByte(0x4D); // 'M'
  encoder.writeByte(0x50); // 'P'
  encoder.writeByte(0x01); // 主版本号
  encoder.writeByte(0x00); // 次版本号
  
  // 写入指令数量
  encoder.writeInt32(instructions.length);
  
  // 编码每条指令
  instructions.forEach(instruction => {
    encoder.encodeInstruction(instruction.opcode, ...instruction.operands);
  });
  
  return encoder.getBytes();
}

/**
 * 编译JavaScript源代码为JSVMP字节码文件
 * @param {string} inputFile - 输入的JavaScript文件路径
 * @param {string} outputFile - 输出的JSVMP字节码文件路径
 */
function compileFile(inputFile, outputFile) {
  try {
    console.log(`正在编译 ${inputFile} ...`);
    
    // 读取JavaScript源文件
    const jsCode = fs.readFileSync(inputFile, 'utf-8');
    
    // 编译为指令序列
    const instructions = compileJS(jsCode);
    
    // 序列化为字节码
    const bytecode = serializeInstructions(instructions);
    
    // 写入输出文件
    fs.writeFileSync(outputFile, bytecode);
    
    console.log(`编译成功! 输出文件: ${outputFile}`);
    console.log(`- 指令数量: ${instructions.length}`);
    console.log(`- 字节码大小: ${bytecode.length} bytes`);
  } catch (err) {
    console.error('编译失败:', err);
    process.exit(1);
  }
}

// 如果直接运行此文件
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.length < 1) {
    console.log('用法: node index.js <input.js> [output.jsvmp]');
    process.exit(1);
  }
  
  const inputFile = args[0];
  const outputFile = args[1] || inputFile.replace(/\.js$/, '.jsvmp');
  
  compileFile(inputFile, outputFile);
}

module.exports = {
  compileJS,
  serializeInstructions,
  compileFile
}; 