/**
 * JSVMP 编译器测试脚本
 */
const { compileJS, serializeInstructions, compileFile } = require('./index');
const fs = require('fs');
const path = require('path');

// 测试样例
const testCases = [
  {
    name: '简单算术表达式',
    code: `
      let x = 10;
      let y = 20;
      let z = x + y * 2;
      console.log("结果:", z);
    `
  },
  {
    name: '条件语句',
    code: `
      let score = 85;
      let result;
      
      if (score >= 90) {
        result = "优秀";
      } else if (score >= 80) {
        result = "良好";
      } else if (score >= 60) {
        result = "及格";
      } else {
        result = "不及格";
      }
      
      console.log("成绩评定:", result);
    `
  },
  {
    name: '循环语句',
    code: `
      let sum = 0;
      for (let i = 1; i <= 10; i++) {
        sum += i;
      }
      console.log("1到10的和:", sum);
      
      let factorial = 1;
      let n = 5;
      while (n > 0) {
        factorial *= n;
        n--;
      }
      console.log("5的阶乘:", factorial);
    `
  },
  {
    name: '函数定义与调用',
    code: `
      function add(a, b) {
        return a + b;
      }
      
      function multiply(a, b) {
        return a * b;
      }
      
      let result = add(multiply(2, 3), 5);
      console.log("计算结果:", result);
    `
  },
  {
    name: '对象与数组操作',
    code: `
      let person = {
        name: "张三",
        age: 30,
        isStudent: false
      };
      
      person.city = "北京";
      
      let numbers = [1, 2, 3, 4, 5];
      let sum = 0;
      
      for (let i = 0; i < numbers.length; i++) {
        sum += numbers[i];
      }
      
      console.log("个人信息:", person);
      console.log("数组总和:", sum);
    `
  }
];

/**
 * 运行测试
 */
function runTests() {
  console.log('----------开始测试----------\n');
  
  // 创建测试输出目录
  const testOutputDir = path.join(__dirname, '../test_output');
  if (!fs.existsSync(testOutputDir)) {
    fs.mkdirSync(testOutputDir);
  }
  
  // 依次执行测试用例
  testCases.forEach((testCase, index) => {
    console.log(`测试 ${index + 1}: ${testCase.name}`);
    console.log('-'.repeat(50));
    
    // 编译代码
    const instructions = compileJS(testCase.code);
    
    // 序列化为字节码
    const bytecode = serializeInstructions(instructions);
    
    // 写入测试输出文件
    const outputFile = path.join(testOutputDir, `test${index + 1}.jsvmp`);
    fs.writeFileSync(outputFile, bytecode);
    
    console.log(`指令数量: ${instructions.length}`);
    console.log(`字节码大小: ${bytecode.length} bytes`);
    console.log(`输出文件: ${outputFile}`);
    console.log('\n');
  });
  
  console.log('----------测试完成----------');
}

// 执行测试
runTests(); 