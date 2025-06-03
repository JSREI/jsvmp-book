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

// JSVMP保护后
const protectedCalculate = protect(`
    function calculate(expr) {
        const tokens = tokenize(expr);
        const ast = parse(tokens);
        return evaluate(ast);
    }
`, {
    level: 'high',
    features: ['controlFlow', 'stringEncryption']
});
```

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
// 模块划分
const modules = {
    exam: {
        questionLoader: protect(loadQuestions),
        answerValidator: protect(validateAnswer),
        scoreCalculator: protect(calculateScore)
    },
    security: {
        screenLocker: protect(lockScreen),
        clipboardGuard: protect(preventCopy),
        windowGuard: protect(preventMultiWindow)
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

1. **试题加载器**
```javascript
const questionLoader = protect(`
    class QuestionLoader {
        constructor(key) {
            this.key = key;
        }

        async load(examId) {
            const encrypted = await fetchQuestions(examId);
            return this.decrypt(encrypted);
        }

        decrypt(data) {
            // 复杂的解密逻辑
        }
    }
`, {
    features: ['stringEncryption', 'controlFlow'],
    level: 'maximum'
});
```

2. **答案验证器**
```javascript
const answerValidator = protect(`
    class AnswerValidator {
        validate(userAnswer, correctAnswer) {
            const normalized = this.normalize(userAnswer);
            const hash = this.hash(normalized);
            return this.compareHash(hash, correctAnswer);
        }
    }
`, {
    features: ['all'],
    level: 'maximum'
});
```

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
const clipboardGuard = protect(`
    function preventCopy(e) {
        e.preventDefault();
        reportViolation('clipboard_operation');
    }

    document.addEventListener('copy', preventCopy);
    document.addEventListener('paste', preventCopy);
    document.addEventListener('cut', preventCopy);
`);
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
const secureChannel = protect(`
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
    features: ['all'],
    level: 'maximum',
    customTransformers: [
        new WhiteBoxAESTransformer()
    ]
});
```

### 8.3.2 支付流程保护

1. **交易签名**
```javascript
const transactionSigner = protect(`
    class TransactionSigner {
        constructor(privateKey) {
            this.key = privateKey;
        }

        sign(transaction) {
            const digest = this.calculateDigest(transaction);
            return this.signDigest(digest);
        }

        calculateDigest(transaction) {
            // 复杂的摘要计算逻辑
        }
    }
`, {
    features: ['controlFlow', 'stringEncryption'],
    level: 'maximum'
});
```

2. **状态机保护**
```javascript
const paymentStateMachine = protect(`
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
const deviceFingerprint = protect(`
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
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            // 复杂的绘制逻辑
            return canvas.toDataURL();
        }
    }
`);
```

2. **行为分析**
```javascript
const behaviorAnalyzer = protect(`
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
const serviceProxy = protect(`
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
const dataFlowGuard = protect(`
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
const tenantContext = protect(`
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
const resourceGuard = protect(`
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
const auditLogger = protect(`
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
const complianceChecker = protect(`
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

### 8.5.1 保护策略选择

1. **场景分析**
- 业务重要性评估
- 威胁模型分析
- 性能需求评估
- 成本效益分析

2. **保护方案设计**
- 分层保护策略
- 差异化保护强度
- 性能优化考虑
- 维护成本控制

### 8.5.2 实施建议

1. **开发流程**
- 制定保护规范
- 自动化工具链
- 持续集成测试
- 版本管理策略

2. **运维支持**
- 监控告警机制
- 应急响应方案
- 更新升级流程
- 技术支持体系

## 8.6 小结

本章通过四个不同复杂度的实战案例，展示了JSVMP技术在实际项目中的应用方法：

1. 基础案例展示了最基本的代码保护实现
2. 中级案例介绍了更复杂的业务场景保护
3. 高级案例展示了金融级别的安全防护
4. 企业级案例展示了大规模系统的保护方案

这些案例涵盖了不同场景下的技术选择、实现方法和最佳实践，可以作为实际项目实施的参考。在实际应用中，应根据具体需求选择合适的保护方案，并注意平衡安全性、性能和可维护性。 