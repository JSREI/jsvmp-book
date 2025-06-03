/**
 * 简单算术运算示例
 * 这个示例将用于测试JSVMP虚拟机的基本功能
 */

// 基本算术运算
let x = 10;
let y = 5;

// 加减乘除
let sum = x + y;        // 15
let difference = x - y; // 5
let product = x * y;    // 50
let quotient = x / y;   // 2

console.log("x =", x);
console.log("y =", y);
console.log("求和:", sum);
console.log("求差:", difference);
console.log("求积:", product);
console.log("求商:", quotient);

// 条件判断
if (x > y) {
  console.log("x大于y");
} else {
  console.log("x不大于y");
}

// 循环结构
console.log("从1累加到10:");
let total = 0;
for (let i = 1; i <= 10; i++) {
  total += i;
}
console.log("结果:", total); // 55

// 函数定义与调用
function multiply(a, b) {
  return a * b;
}

let result = multiply(6, 7);
console.log("6 * 7 =", result); // 42 