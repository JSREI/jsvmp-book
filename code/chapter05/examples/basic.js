/**
 * 基本JavaScript功能测试
 */

// 变量声明和基本运算
let a = 10;
let b = 20;
let c = a + b;

// 输出结果
console.log("a =", a);
console.log("b =", b);
console.log("a + b =", c);

// 条件语句
if (a < b) {
  console.log("a 小于 b");
} else {
  console.log("a 不小于 b");
}

// 简单循环
console.log("计数到5:");
for (let i = 1; i <= 5; i++) {
  console.log(i);
}

// 简单函数
function add(x, y) {
  return x + y;
}

// 调用函数
let result = add(5, 7);
console.log("5 + 7 =", result); 