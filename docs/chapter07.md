# 第7章：性能优化

虚拟机保护虽然能提供较强的代码安全性，但不可避免会带来性能开销。本章将探讨如何优化JSVMP的性能，在保证保护效果的同时，尽可能减少性能损失。我们将从指令优化、运行时优化、内存管理等多个方面入手，实现一个高效的JSVMP系统。

## 7.1 性能瓶颈分析

### 7.1.1 常见性能问题

1. **指令解释开销**
```javascript
// 未优化的指令解释
function executeInstruction(instruction) {
    switch (instruction.opcode) {
        case 'ADD':
            return instruction.operand1 + instruction.operand2;
        case 'SUB':
            return instruction.operand1 - instruction.operand2;
        // ...更多指令
    }
}
```

2. **内存访问延迟**
- 频繁的堆内存分配
- 垃圾回收暂停
- 缓存未命中

3. **函数调用开销**
- 虚拟机栈操作
- 参数传递开销
- 上下文切换

4. **动态类型检查**
```javascript
// 频繁的类型检查
function add(a, b) {
    if (typeof a === 'number' && typeof b === 'number') {
        return a + b;
    }
    // 其他类型组合的处理...
}
```

### 7.1.2 性能分析工具

1. **CPU分析器使用**
```javascript
console.profile('VM Execution');
// 执行代码
console.profileEnd();
```

2. **内存分析器**
```javascript
const heapSnapshot = window.performance.memory;
console.log('Used JS Heap:', heapSnapshot.usedJSHeapSize);
```

3. **性能基准测试**
```javascript
class VMBenchmark {
    constructor() {
        this.results = new Map();
    }

    measure(name, fn, iterations = 1000) {
        const start = performance.now();
        for (let i = 0; i < iterations; i++) {
            fn();
        }
        const end = performance.now();
        this.results.set(name, (end - start) / iterations);
    }

    report() {
        console.table(Object.fromEntries(this.results));
    }
}
```

## 7.2 指令级优化

### 7.2.1 指令编码优化

1. **指令格式简化**
```javascript
// 优化前的指令格式
{
    opcode: 'ADD',
    operand1: { type: 'register', value: 1 },
    operand2: { type: 'register', value: 2 },
    result: { type: 'register', value: 3 }
}

// 优化后的指令格式
[0x01, 1, 2, 3] // [ADD, r1, r2, r3]
```

2. **操作数编码优化**
```javascript
// 使用位运算压缩操作数
const encodeOperands = (r1, r2, r3) => {
    return (r1 << 16) | (r2 << 8) | r3;
};
```

3. **指令缓存**
```javascript
class InstructionCache {
    constructor(size = 1024) {
        this.cache = new Map();
        this.maxSize = size;
    }

    get(key) {
        return this.cache.get(key);
    }

    set(key, value) {
        if (this.cache.size >= this.maxSize) {
            const firstKey = this.cache.keys().next().value;
            this.cache.delete(firstKey);
        }
        this.cache.set(key, value);
    }
}
```

### 7.2.2 指令调度优化

1. **基本块重排序**
```javascript
class BasicBlock {
    constructor(instructions) {
        this.instructions = instructions;
        this.frequency = 0;  // 执行频率
    }

    reorder() {
        // 根据频率重排序基本块
        return this.frequency > THRESHOLD;
    }
}
```

2. **指令流水线：为什么 JS 里的"流水线"必然打折**

CPU 的流水线靠"同时处理多条指令的不同阶段"来提速，但它有一个硬前提：**每条指令的阶段耗时相近**。
JSVMP 的指令恰恰不满足这一点——`LOAD_CONST` 是几个字段的比较，`CALL` 可能要建立一整个栈帧、
遍历闭包链、触发宿主函数。把两者塞进同一条流水线，只会让整条线等最慢的那一级。

`site/src/vm/vm.ts` 没有真的写分阶段执行；它提供的单步接口
让**你能自己量出每条指令的真实耗时**，这比凭空写一个 `fetch/decode/execute/writeback` 的空壳有用得多：

```javascript
// 量出每条指令的耗时，再决定要不要为它做流水线优化
const program = compile(source);     // source：要分析的源码
const costs = new Map();
const vm = new VM(program);
while (!vm.isHalted()) {
  const pc = vm.snapshot().pc;
  const t0 = performance.now();
  vm.step();
  const name = program.code[pc]?.name ?? 'END';
  const prev = costs.get(name) ?? { total: 0, n: 0 };
  costs.set(name, { total: prev.total + (performance.now() - t0), n: prev.n + 1 });
}

// 按总耗时排序，先看最贵的那几条
const worst = [...costs.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5);
console.table(worst.map(([name, c]) => ({ name, 次数: c.n, 总耗时ms: c.total.toFixed(3) })));
```

**真实的教训**：在 JavaScript 里做"多级流水"，收益常常被测量本身的开销吃掉——
上面这段代码里的 `performance.now()` 就比大多数指令本身还贵，所以它适合**采样分析**，
不适合当成运行时开销。真正有效的软件优化通常是**减少分派次数**（把热指令提前判断）、
**减少对象分配**（复用栈帧与寄存器数组），而不是把执行器切成更多阶段。

## 7.3 运行时优化

### 7.3.1 即时编译（JIT）

1. **热点代码检测**
```javascript
class HotspotDetector {
    constructor(threshold = 1000) {
        this.counters = new Map();
        this.threshold = threshold;
    }

    increment(blockId) {
        const count = (this.counters.get(blockId) || 0) + 1;
        this.counters.set(blockId, count);
        return count >= this.threshold;
    }
}
```

2. **基本块JIT**
```javascript
class BlockJIT {
    compile(block) {
        return new Function('vm', `
            const r = vm.registers;
            ${this.generateNativeCode(block)}
            return r[${block.result}];
        `);
    }
}
```

3. **跟踪JIT**
```javascript
class TraceJIT {
    constructor() {
        this.traces = new Map();
        this.recording = false;
    }

    startTrace(point) {
        this.recording = true;
        this.currentTrace = [];
    }

    recordStep(instruction) {
        if (this.recording) {
            this.currentTrace.push(instruction);
        }
    }

    endTrace() {
        if (this.recording) {
            this.compileTrace(this.currentTrace);
            this.recording = false;
        }
    }
}
```

### 7.3.2 内联缓存

1. **属性访问优化**
```javascript
class InlineCache {
    constructor() {
        this.cachedShape = null;
        this.cachedOffset = -1;
    }

    get(obj, prop) {
        const shape = obj.__shape__;
        if (shape === this.cachedShape) {
            return obj[this.cachedOffset];
        }
        return this.updateCache(obj, prop);
    }
}
```

2. **多态调用优化**
```javascript
class PolymorphicCache {
    constructor(maxTypes = 4) {
        this.caches = new Map();
        this.maxTypes = maxTypes;
    }

    add(type, method) {
        if (this.caches.size < this.maxTypes) {
            this.caches.set(type, method);
        } else {
            this.megamorphic = true;
        }
    }
}
```

## 7.4 内存管理优化

### 7.4.1 对象布局优化

1. **隐藏类实现**
```javascript
class HiddenClass {
    constructor() {
        this.properties = new Map();
        this.nextClass = new Map();
    }

    addProperty(name) {
        const offset = this.properties.size;
        const newClass = new HiddenClass();
        newClass.properties = new Map(this.properties);
        newClass.properties.set(name, offset);
        this.nextClass.set(name, newClass);
        return newClass;
    }
}
```

2. **对象结构共享**
```javascript
class SharedStructure {
    constructor(blueprint) {
        this.layout = new Map();
        this.initFromBlueprint(blueprint);
    }

    createInstance() {
        return Object.create(null, {
            __structure__: { value: this }
        });
    }
}
```

### 7.4.2 垃圾回收优化

先说清楚一件事：**本节配套实现没有自己实现垃圾回收器**。`site/src/vm/` 里的虚拟机直接使用
宿主的 JavaScript 值（对象、数组、字符串都是宿主对象），它们的分配与回收完全交给浏览器/Node 的 GC。
这是教学版的取舍：自己维护堆只会把"指令执行"这件事搅浑。

但"把 GC 完全交给宿主"意味着三件事需要注意，它们比"手写一个分代回收器"更贴近真实的工程问题：

1. **句柄与堆对象的边界**
   虚拟机寄存器里存的是宿主对象引用，所以 GC 看不见"哪些对象还被 VM 的寄存器引用着"是宿主的责任——
   只要引用还在，宿主就不会回收。危险出现在**悬空的间接引用**：如果 VM 自己维护了一张
   "对象 id → 对象"的映射表，而指令流被篡改后拿着一个无效 id 去查表，反射访问就会在垃圾回收
   之后读到错位的对象。本书的完整性校验（第 6 章）先于执行，正是为了堵住这条路径。

2. **棱镜视角：为什么真实的 JSVMP 产品会自己管堆**
   一旦产品需要跨执行域（iframe、Worker、不同 realm）传递对象，或者需要"按指令改写对象布局"，
   宿主 JSON 化的边界就成了性能墙：对象在传递时必须序列化、反序列化，往返开销远大于指令本身。
   到了这一步才值得自己维护一个对象表，代价是必须处理标记-清除、分代与写屏障。

3. **一个可验证的观察**
   本书的"性能实验室"（第 7 章嵌入）实测了同一段逻辑在原生与 VM 里的耗时：
   VM 慢，原因之一是每条指令都要经过解码与分支，GC 并不是主因。
   这才是优化时应该先量、再改的地方——**先找热点，再谈方案**。

下面这张表只是"真实产品可能采用"的方案清单，本书没有实现，列出来便于建立概念对照：

| 方案 | 解决的问题 | 代价 |
| --- | --- | --- |
| 分代回收（young / old） | 短命对象多、全量扫描贵 | 晋升策略、写屏障 |
| 增量 / 分片回收 | 单次停顿过长 | 遍历状态要跨帧保存 |
| 引用计数 + 环检测 | 停顿可预测 | 循环引用漏回收 |
| 对象池 + 复用 | 高频分配 | 生命周期管理复杂 |

## 7.5 特殊场景优化

### 7.5.1 循环优化

1. **循环展开**
```javascript
// 优化前
for (let i = 0; i < 100; i++) {
    process(i);
}

// 优化后
for (let i = 0; i < 100; i += 4) {
    process(i);
    process(i + 1);
    process(i + 2);
    process(i + 3);
}
```

2. **循环不变量外提**
```javascript
class LoopOptimizer {
    hoistInvariants(loop) {
        const invariants = this.findInvariants(loop);
        return this.moveBeforeLoop(loop, invariants);
    }
}
```

### 7.5.2 函数调用优化

1. **尾调用优化**
```javascript
// 优化前
function factorial(n, acc = 1) {
    if (n <= 1) return acc;
    return factorial(n - 1, n * acc);
}

// 优化后（VM层面）
function optimizedFactorial(n, acc = 1) {
    while (true) {
        if (n <= 1) return acc;
        acc = n * acc;
        n = n - 1;
    }
}
```

2. **内联展开**
```javascript
class FunctionInliner {
    shouldInline(fn) {
        return fn.size < this.threshold && !fn.hasComplexControl;
    }

    inline(callsite, fn) {
        return this.replaceWithBody(callsite, fn);
    }
}
```

## 7.6 优化实践

### 7.6.1 性能优化策略

1. **分层优化**
- 热点代码识别
- 渐进式优化
- 优化回退机制

2. **监控与调优**
- 性能指标收集
- 自适应优化
- 动态调整策略

### 7.6.2 优化效果评估

1. **基准测试套件**
```javascript
class BenchmarkSuite {
    constructor() {
        this.tests = new Map();
    }

    addTest(name, fn, options = {}) {
        this.tests.set(name, { fn, options });
    }

    async runAll() {
        const results = new Map();
        for (const [name, test] of this.tests) {
            results.set(name, await this.runTest(test));
        }
        return results;
    }
}
```

2. **性能数据分析**
```javascript
class PerformanceAnalyzer {
    constructor() {
        this.metrics = new Map();
    }

    collectMetrics() {
        this.metrics.set('executionTime', this.measureExecutionTime());
        this.metrics.set('memoryUsage', this.measureMemoryUsage());
        this.metrics.set('gcPauses', this.measureGCPauses());
    }

    generateReport() {
        return {
            summary: this.summarizeMetrics(),
            details: this.detailedAnalysis(),
            recommendations: this.generateRecommendations()
        };
    }
}
```

## 7.7 小结

本章详细介绍了JSVMP系统的性能优化技术，包括：

1. 指令级别的优化
2. 运行时优化和JIT编译
3. 内存管理优化
4. 特殊场景的优化处理
5. 性能监控和评估方法

这些优化技术的合理应用，可以显著提升JSVMP系统的执行效率，使其在保护代码安全的同时，保持较好的运行性能。在实际应用中，应根据具体场景和需求，选择合适的优化策略组合。 