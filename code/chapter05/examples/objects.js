/**
 * 对象和数组操作示例
 * 这个示例展示了JSVMP虚拟机处理对象和数组操作的能力
 */

// 创建对象
let person = {
  name: "张三",
  age: 30,
  isStudent: false,
  scores: [85, 92, 78]
};

// 访问和修改对象属性
console.log("个人信息:");
console.log("姓名:", person.name);
console.log("年龄:", person.age);

// 添加新属性
person.city = "北京";
console.log("城市:", person.city);

// 使用方括号访问属性
let prop = "isStudent";
console.log("是学生?", person[prop]);

// 数组操作
let numbers = [1, 2, 3, 4, 5];
console.log("\n数组操作:");
console.log("原始数组:", numbers);

// 数组追加元素
numbers.push(6);
console.log("追加后:", numbers);

// 数组求和
let sum = 0;
for (let i = 0; i < numbers.length; i++) {
  sum += numbers[i];
}
console.log("数组元素之和:", sum);

// 嵌套对象
let company = {
  name: "示例科技",
  employees: [
    { id: 1, name: "张三", department: "研发" },
    { id: 2, name: "李四", department: "销售" },
    { id: 3, name: "王五", department: "市场" }
  ],
  address: {
    city: "上海",
    street: "某某路123号"
  }
};

// 访问嵌套属性
console.log("\n公司信息:");
console.log("公司名称:", company.name);
console.log("员工数量:", company.employees.length);
console.log("第一个员工:", company.employees[0].name);
console.log("公司地址:", company.address.city, company.address.street); 