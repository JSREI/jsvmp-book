# 第8章：实战案例

本章将通过几个具体的实战案例，展示如何在实际项目中应用JSVMP技术。我们将从简单到复杂，逐步展示不同场景下的代码保护方案，并分析每个案例中的技术要点和注意事项。

## 8.1 基础案例：计算器应用

### 8.1.1 需求分析

1. **功能需求**
- 基本四则运算
- 科学计算功能
- 历史记录
- 公式解析

2. **保护需求**
- 运算逻辑保护
- 防止代码逆向
- 防止非法调用
- 授权验证

### 8.1.2 实现方案

1. **核心算法保护**
```javascript
// 原始代码
function calculate(expr) {
    return eval(expr);
}

// JSVMP保护后：不是调一个 `protect()` 黑盒，而是走本书实现的四步流水线
import { compile } from './vm/compiler';
import { buildKey, encodeWithKey } from './vm/obfuscate';
import { runSource } from './vm/vm';

const SOURCE = `
  function evaluate(tokens) { /* 递归下降求值，略 */ }
`;

const program = compile(SOURCE);                      // ① acorn 解析 → 自定义指令
const key = buildKey(1337, {
  remapOpcode: true,
  encryptOperands: true,
  encryptPool: true,
});                                                   // ② 生成混淆密钥（内置到运行时的那份里）
const wire = encodeWithKey(program, key);             // ③ 写出"看不清"的字节形态
const result = runSource(program);                    // ④ 解释执行（真实数据流见第 8 章的计算器实验）
```

真实的"`protect()`"就是把①②③④封装成一个函数；教材不给你封装好的黑盒，
是因为被封装掉的那几步恰好是本章要讲的东西。你可以在第 8 章嵌入的"受保护计算器"里
看到这条流水线跑在浏览器里：改表达式、开关各层保护、对比原生与 VM 的结果。

2. **授权验证实现**
```javascript
class LicenseManager {
    constructor(publicKey) {
        this.publicKey = publicKey;
    }

    verify(license) {
        return new Promise(async (resolve) => {
            try {
                const result = await this.verifySignature(license);
                resolve(result);
            } catch {
                resolve(false);
            }
        });
    }
}
```

### 8.1.3 部署与测试

1. **性能测试**
```javascript
const benchmark = new Benchmark();
benchmark.add('基本运算', () => {
    calculator.evaluate('1 + 2 * 3');
});
benchmark.add('复杂公式', () => {
    calculator.evaluate('sin(30) + cos(60) * sqrt(100)');
});
benchmark.run();
```

2. **安全性验证**
```javascript
class SecurityTester {
    testDebugging() {
        // 测试反调试保护
    }

    testCodeExtraction() {
        // 测试代码提取防护
    }

    testTampering() {
        // 测试篡改检测
    }
}
```

## 8.2 中级案例：在线考试系统

### 8.2.1 系统架构

1. **前端架构**
```javascript
// 模块划分：真正需要保护的是"判分逻辑"与"答案比对"，而不是整页交互
const modules = {
    exam: {
        // 判分与答案比对 → 编译进 VM，并叠加混淆（见 8.2.2）
        answerValidator: buildProtected(validateAnswer),
        scoreCalculator: buildProtected(calculateScore)
    },
    security: {
        // 界面级防护（锁屏、禁止复制）保护价值低：它的逻辑必须和 DOM 打交道，藏了也一眼能看出
        screenLocker: lockScreen,
        clipboardGuard: preventCopy,
        windowGuard: preventMultiWindow
    }
};
```

2. **安全措施**
```javascript
class ExamSecurity {
    constructor() {
        this.monitors = new Set();
    }

    addMonitor(monitor) {
        this.monitors.add(monitor);
    }

    startMonitoring() {
        for (const monitor of this.monitors) {
            monitor.start();
        }
    }
}
```

### 8.2.2 核心功能保护

1. **判分规则保护**
```javascript
const answerValidatorSource = `
  // 判分逻辑：把"用户答案"与"参考答案"规范化后比较，规则本身才是要保护的对象
  function validateAnswer(userAnswer, correctAnswer) {
    const u = normalize(userAnswer);
    const c = normalize(correctAnswer);
    return u === c;
  }

  function normalize(s) {
    return String(s).trim().toLowerCase().replace(/\\s+/g, " ");
  }
`;

// 构建期：编译 + 混淆（与 8.1 的四步流水线相同）
const answerValidator = buildProtected(answerValidatorSource);

// 运行期：只有"用户答案"从网络来，参考答案永远不经过前端
async function submitExam(examId, answers) {
  const rules = await answerValidator.invoke({ answers });   // 规则在 VM 里跑
  return fetch(`/api/exam/${examId}/submit`, {
    method: "POST",
    body: JSON.stringify({ answers, rules }),               // 服务端才是最终判分方
  });
}
```

设计要点：**答案永不下发到前端**。既然前端拿不到正确答案，保护"判分规则"的价值就变成
"防止作弊者伪造一次合法提交"——这才是 VM 保护的用武之地。把整段业务都塞进 VM 并不划算：
交互逻辑必须碰 DOM，藏得再好也能被观察出来。

2. **判分的三个层次**

| 层次 | 谁在做 | 前端能防住什么 | 防不住什么 |
| --- | --- | --- | --- |
| 规则层 | VM 内的判分函数 | 作弊者改前端判分函数"自己给自己满分" | 直接改网络请求 |
| 会话层 | 服务端校验签名 / 时间戳 / 一次性 token | 重放旧提交、改请求体 | 拿到合法 token 后代理转发 |
| 数据层 | 服务端持有标准答案 | 任何前端手段都无法拿走答案 | 内部人泄露 |

这三层里，只有第一层是前端能做的，也是 JSVMP 唯一有用的地方。**先想清楚防线在哪一层，
再决定要不要上 VM**——把三层混为一谈，是很多"上了保护还是被刷"的项目真正的病根。

### 8.2.3 防作弊系统

1. **屏幕锁定**
```javascript
class ScreenLocker {
    constructor() {
        this.locked = false;
    }

    lock() {
        document.addEventListener('visibilitychange', this.handleVisibility);
        document.addEventListener('blur', this.handleBlur);
    }

    handleVisibility = () => {
        if (document.hidden) {
            this.reportViolation('screen_switch');
        }
    };
}
```

2. **复制粘贴防护**
```javascript
// 界面级防护：直接写，不必进 VM——它的逻辑只有"拦截事件 + 上报"两步，藏起来徒增成本
function preventCopy(e) {
  e.preventDefault();
  reportViolation("clipboard_operation");
}
for (const type of ["copy", "paste", "cut"]) {
  document.addEventListener(type, preventCopy);
}
```

## 8.3 高级案例：支付SDK

### 8.3.1 安全架构

1. **多层保护**
```javascript
class PaymentSDK {
    constructor(config) {
        this.initSecurityLayers();
    }

    initSecurityLayers() {
        this.layers = [
            new IntegrityChecker(),
            new EnvironmentValidator(),
            new CommunicationGuard(),
            new StateProtector()
        ];
    }
}
```

2. **通信加密**
```javascript
const secureChannel = buildProtected(`
    class SecureChannel {
        constructor(keyPair) {
            this.keyPair = keyPair;
            this.sessionKey = null;
        }

        async establish() {
            this.sessionKey = await this.performKeyExchange();
        }

        encrypt(data) {
            return this.aesEncrypt(data, this.sessionKey);
        }
    }
`, {
  remapOpcode: true, encryptOperands: true, encryptPool: true,
  // 注意：白盒 AES 属于工业级实现，本书没有做，也不在示例里假装调用它
});
```

### 8.3.2 支付流程保护

1. **交易签名**
```javascript
// 关键更正：私钥绝不能进前端。前端只负责"组装待签名报文"，
// 签名发生在服务端或独立的安全环境里（HMSM / TEE / 云端签名机）。
async function signTransaction(transaction) {
  const payload = normalizeTransaction(transaction);      // 前端可做的事：规范化
  const res = await fetch("/api/pay/sign", {
    method: "POST", credentials: "include",
    body: JSON.stringify(payload),
  });
  return res.json();                                       // → { signature, nonce }
}

// 那么前端还保护什么？保护"规范化规则"本身：防止攻击者构造出
// 与服务端理解不一致的报文（参数顺序、金额精度、字段别名）。
// 这正是把规则编译进 VM 的收益——不是藏私钥，而是让篡改规则变贵。
const normalizedRules = buildProtected(`
  function normalizeTransaction(t) {
    const amount = Number(t.amount).toFixed(2);
    return { merchant: t.merchantId, amount, currency: t.currency, nonce: t.nonce };
  }
`);
```

2. **状态机保护**
```javascript
const paymentStateMachine = buildProtected(`
    class PaymentStateMachine {
        constructor() {
            this.state = 'INITIAL';
            this.transitions = new Map();
        }

        transition(action) {
            const nextState = this.transitions.get(this.state)?.get(action);
            if (!nextState) {
                throw new Error('Invalid transition');
            }
            this.state = nextState;
        }
    }
`);
```

### 8.3.3 风控系统

1. **设备指纹**
```javascript
const deviceFingerprint = buildProtected(`
    class DeviceFingerprint {
        collect() {
            return {
                hardware: this.getHardwareInfo(),
                browser: this.getBrowserInfo(),
                network: this.getNetworkInfo(),
                canvas: this.getCanvasFingerprint()
            };
        }

        getCanvasFingerprint() {
            // 用一组固定不变的绘制指令，让不同机器的 GPU / 抗锯齿 / 字体渲染差异
            // 体现在像素结果里；再取哈希作为这台机器的一个稳定标识。
            const canvas = document.createElement('canvas');
            canvas.width = 220;
            canvas.height = 60;
            const ctx = canvas.getContext('2d');
            if (!ctx) return 'no-2d-context';

            ctx.textBaseline = 'top';
            ctx.font = '14px "Arial"';
            ctx.fillStyle = '#f60';
            ctx.fillRect(10, 10, 60, 30);
            ctx.fillStyle = '#069';
            ctx.fillText('JSVMP 指纹', 15, 15);
            ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
            ctx.fillText('JSVMP 指纹', 18, 18);

            const data = canvas.toDataURL();
            let h = 0x811c9dc5;
            for (let i = 0; i < data.length; i++) {
                h = Math.imul(h ^ data.charCodeAt(i), 0x01000193) >>> 0;
            }
            return h.toString(16);
        }
    }
`);
```

2. **行为分析**
```javascript
const behaviorAnalyzer = buildProtected(`
    class BehaviorAnalyzer {
        constructor() {
            this.patterns = new Map();
            this.collector = new EventCollector();
        }

        analyze(events) {
            const features = this.extractFeatures(events);
            return this.detectAnomalies(features);
        }
    }
`);
```

## 8.4 企业级案例：SaaS平台

### 8.4.1 微服务架构

1. **服务通信保护**
```javascript
const serviceProxy = buildProtected(`
    class ServiceProxy {
        constructor(serviceMap) {
            this.services = new Map(serviceMap);
            this.interceptors = [];
        }

        async invoke(serviceName, method, params) {
            const service = this.services.get(serviceName);
            if (!service) {
                throw new Error('Service not found');
            }
            return this.executeWithInterceptors(service, method, params);
        }
    }
`);
```

2. **数据流保护**
```javascript
const dataFlowGuard = buildProtected(`
    class DataFlowGuard {
        constructor(schema) {
            this.schema = schema;
            this.validators = new Map();
        }

        validate(data, path) {
            const validator = this.validators.get(path);
            return validator ? validator(data) : true;
        }
    }
`);
```

### 8.4.2 多租户隔离

1. **租户上下文**
```javascript
const tenantContext = buildProtected(`
    class TenantContext {
        constructor(tenantId) {
            this.tenantId = tenantId;
            this.resources = new Map();
        }

        async initialize() {
            await this.loadTenantConfig();
            await this.setupIsolation();
        }
    }
`);
```

2. **资源访问控制**
```javascript
const resourceGuard = buildProtected(`
    class ResourceGuard {
        constructor(acl) {
            this.acl = acl;
            this.cache = new Map();
        }

        checkAccess(resource, operation) {
            const permissions = this.resolvePermissions(resource);
            return this.evaluatePermissions(permissions, operation);
        }
    }
`);
```

### 8.4.3 审计系统

1. **操作日志**
```javascript
const auditLogger = buildProtected(`
    class AuditLogger {
        constructor(config) {
            this.store = new AuditStore(config);
            this.formatter = new LogFormatter();
        }

        async log(event) {
            const formatted = this.formatter.format(event);
            await this.store.save(formatted);
        }
    }
`);
```

2. **合规检查**
```javascript
const complianceChecker = buildProtected(`
    class ComplianceChecker {
        constructor(rules) {
            this.rules = rules;
            this.violations = new Set();
        }

        async check(operation) {
            for (const rule of this.rules) {
                const result = await rule.evaluate(operation);
                if (!result.compliant) {
                    this.violations.add(result);
                }
            }
        }
    }
`);
```

## 8.5 最佳实践总结

### 8.5.1 先分清威胁模型，再决定要不要上 VM

前面所有案例的共同结论可以压成一张表。**看错一列，后面的投入都是白费**：

| 威胁 | 前端 VM 能做什么 | 真正有效的防线 | 本书记载的案例 |
| --- | --- | --- | --- |
| 直接读业务算法 | 让"读懂"变贵：指令化 + 混淆 | 无（这是前端能做的全部） | 8.1 计算器 |
| 篡改前端判分 / 授权 | 让"改一处"变成"全盘重算" | 服务端复算 | 8.2 考试 |
| 伪造支付报文 | 保护"规范化规则"不被改 | 服务端签名 + TEE / 签名机 | 8.3 支付 |
| 系统化采集 / 批量调用 | 抬高一元成本（不是拦死） | 服务端风控 + 账号体系 | 8.4 SaaS |

一句话：**前端保护只能抬高成本，不能提供信任**。凡是"必须相信"的东西，都得挪到服务端。

### 8.5.2 实施建议

1. **开发流程**
   - 只保护"需要保护且能独立成函数"的部分：纯逻辑、无 DOM、无副作用。
   - 保护规则与业务规则同源：书里 `buildProtected(source)` 的输入就是业务里那份源字符串，
     不要维护"一份给构建用、一份给运行用"的两套逻辑。
   - 构建期做混淆、运行期只解码：钥匙随运行时打进包里，混淆强度受打包策略约束。

2. **验证方式**（比"看起来安全"更重要）
   - 每条保护变换都要有"还原后输出不变"的自动化测试（站点的 `src/vm/*.test.ts` 就是这么做的）。
   - 用第 6 章的"完整性校验"实验，亲手改一格字节，确认校验会报警而不是悄悄算错。
   - 上线前用性能实验室量一遍：如果 VM 化让热点路径慢了 10 倍，先优化，再谈保护。

3. **不做什么**
   - 不把私钥 / 标准答案 / 授权判定的唯一副本放在前端。
   - 不把整个页面塞进 VM：DOM 交互藏不住，反而拖慢首屏。
   - 不迷信"多层混淆"：每一层都要付解码成本，收益递减后应当停止。

## 8.6 小结

本章通过四个不同复杂度的实战案例，展示了JSVMP技术在实际项目中的应用方法：

1. 基础案例展示了最基本的代码保护实现
2. 中级案例介绍了更复杂的业务场景保护
3. 高级案例展示了金融级别的安全防护
4. 企业级案例展示了大规模系统的保护方案

这些案例涵盖了不同场景下的技术选择、实现方法和最佳实践，可以作为实际项目实施的参考。在实际应用中，应根据具体需求选择合适的保护方案，并注意平衡安全性、性能和可维护性。

最后重复一遍本章最重要的一句话：**前端保护抬高的是成本，服务端守住的才是承诺**。
分清哪些逻辑属于前者、哪些属于后者，比选择哪一种混淆算法重要得多。 