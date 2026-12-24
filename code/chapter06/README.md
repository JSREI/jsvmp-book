# 第 6 章 · JSVMP 混淆器（Node 版）

实现与站点 `site/src/vm/obfuscate.ts` 同一套算法的命令行版本，用于把第 4 章产出的字节码
做多层变换，并可验证"混淆只改变形态、不改变语义"。

## 四层可单独开关的变换

| 变换 | 实现 | 可逆 |
| --- | --- | --- |
| 操作码重映射 | `buildKey()` 用种子生成置换表（双射） | ✓ 反查表 |
| 操作数加密 | 位置相关异或 `a ^ (key + i*17)` | ✓ 同式再异或 |
| 常量位加密 | 字符串哈希成 32 位整数 | 教材版用原文找回 |
| NOP 注入 | `injectNops()` 插空指令并重映射跳转目标 | ✓ 下标映射 |

## 运行

```bash
cd code/chapter06
npm test                                        # 语义不变、双射、跳转重映射的回归测试（无需 npm install）
node src/index.js ../chapter05/test_bytecode/factorial.jsvmp /tmp/out.json
```

CLI 会打印指令条数变化、字节熵与映射样例，并自检"还原后的指令条数一致"。
输出是 JSON 形态的"写盘表示"——教材版不额外定义二进制容器格式，
真正的解密执行走 `decodeWithKey()`（见 `test/obfuscate.test.js`）。

## 目录

```
src/obfuscator.js   # 四种变换 + 密钥生成 + 熵计算
src/index.js        # 命令行入口
test/               # node --test 回归测试
```

> 与书稿第 6 章对应：6.3 指令混淆、6.4 数据保护、6.6 混淆器实现。
> 书中提到的控制流重组 / 虚假分支属于"进阶练习"，本实现未包含，也不在示例里假装提供。
