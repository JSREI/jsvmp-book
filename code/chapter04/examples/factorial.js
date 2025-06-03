/**
 * 递归计算阶乘的函数
 * 这个示例将用来演示JSVMP编译器的功能
 */

// 计算阶乘的递归函数
function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}

// 测试不同数值的阶乘
for (let i = 1; i <= 10; i++) {
  console.log(`${i}! = ${factorial(i)}`);
}

// 计算较大数值的阶乘可能导致数值溢出
const largeResult = factorial(20);
console.log(`20! = ${largeResult}`); 