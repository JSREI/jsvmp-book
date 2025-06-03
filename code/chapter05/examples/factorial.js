/**
 * 递归阶乘函数示例
 * 这个示例展示了函数递归调用的实现
 */

// 递归计算阶乘
function factorial(n) {
  // 基础情况
  if (n <= 1) {
    return 1;
  }
  // 递归情况
  return n * factorial(n - 1);
}

// 测试阶乘函数
console.log("阶乘计算结果:");
for (let i = 1; i <= 10; i++) {
  console.log(`${i}! = ${factorial(i)}`);
}

// 计算较大的阶乘
let n = 15;
console.log(`\n${n}的阶乘是: ${factorial(n)}`);

// 演示闭包
function createCounter(start) {
  let count = start;
  return function() {
    return count++;
  };
}

const counter = createCounter(1);
console.log("\n计数器示例:");
console.log("计数:", counter()); // 1
console.log("计数:", counter()); // 2
console.log("计数:", counter()); // 3 