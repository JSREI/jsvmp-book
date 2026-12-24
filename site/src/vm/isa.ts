/**
 * JSVMP 教学版指令集定义——与书中第 3 章 3.4 的操作码表逐条对应（含 0x35..0x37 的 try/catch 保留位说明）。
 * 命名以书稿为准：书里叫 SHIFT_LEFT / JUMP_IF_FALSE，这里就叫这个，避免读者在两边来回翻译。
 *
 * 每条指令都带元数据，供 UI 展示：所属分类、操作数含义、说明。
 */

export type Category = 'data' | 'arith' | 'compare' | 'control' | 'object' | 'func' | 'special';

/** 操作数类型：reg=寄存器, const=常量池索引, addr=指令地址, name=名字, imm=立即数 */
export type OperandKind = 'reg' | 'const' | 'addr' | 'name' | 'imm';

export interface OpDef {
  /** 助记符 */
  name: string;
  /** 操作码（书中给出的编码） */
  code: number;
  category: Category;
  /** 操作数列表（按顺序） */
  operands: Array<{ kind: OperandKind; label: string }>;
  /** 一句话说明 */
  desc: string;
}

export const CATEGORY_META: Record<Category, { label: string; color: string; hint: string }> = {
  data: { label: '数据操作', color: '#4fd1c5', hint: '常量与变量的搬运' },
  arith: { label: '算术 / 位运算', color: '#f6ad55', hint: '数值与逻辑计算' },
  compare: { label: '比较', color: '#c084fc', hint: '产出布尔值的比较' },
  control: { label: '控制流', color: '#60a5fa', hint: '跳转、调用、异常' },
  object: { label: '对象 / 数组', color: '#f472b6', hint: '堆上的结构操作' },
  func: { label: '函数 / 作用域', color: '#a3e635', hint: '闭包与作用域边界' },
  special: { label: '特殊', color: '#94a3b8', hint: '占位、调试与保护' },
};

const op = (
  name: string,
  code: number,
  category: Category,
  operands: Array<[OperandKind, string]>,
  desc: string,
): OpDef => ({ name, code, category, operands: operands.map(([kind, label]) => ({ kind, label })), desc });

export const ISA: OpDef[] = [
  op('NOP', 0x00, 'special', [], '空指令，常被插入以干扰反汇编'),
  op('LOAD_CONST', 0x01, 'data', [['reg', 'dst'], ['const', 'k']], '把常量池第 k 项装入寄存器'),
  op('LOAD_VAR', 0x02, 'data', [['reg', 'dst'], ['name', 'name']], '沿环境链查找变量并装入寄存器'),
  op('STORE_VAR', 0x03, 'data', [['name', 'name'], ['reg', 'src']], '写变量（就近作用域，找不到则定义）'),
  op('MOVE', 0x04, 'data', [['reg', 'dst'], ['reg', 'src']], '寄存器之间复制'),

  op('ADD', 0x10, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '加法 / 字符串拼接'),
  op('SUB', 0x11, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '减法'),
  op('MUL', 0x12, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '乘法'),
  op('DIV', 0x13, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '除法'),
  op('MOD', 0x14, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '取余'),
  op('NEG', 0x15, 'arith', [['reg', 'dst'], ['reg', 'a']], '取负'),
  op('AND', 0x16, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '逻辑与（两个操作数都已求值）'),
  op('OR', 0x17, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '逻辑或'),
  op('NOT', 0x18, 'arith', [['reg', 'dst'], ['reg', 'a']], '逻辑非'),
  op('BIT_AND', 0x19, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '按位与'),
  op('BIT_OR', 0x1a, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '按位或'),
  op('BIT_XOR', 0x1b, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '按位异或'),
  op('BIT_NOT', 0x1c, 'arith', [['reg', 'dst'], ['reg', 'a']], '按位取反'),
  op('SHIFT_LEFT', 0x1d, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '左移'),
  op('SHIFT_RIGHT', 0x1e, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '算术右移'),
  op('SHIFT_URIGHT', 0x1f, 'arith', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '无符号右移'),

  op('EQ', 0x20, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '宽松相等 =='),
  op('NE', 0x21, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '宽松不等 !='),
  op('LT', 0x22, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '小于'),
  op('LE', 0x23, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '小于等于'),
  op('GT', 0x24, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '大于'),
  op('GE', 0x25, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '大于等于'),
  op('STRICT_EQ', 0x26, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '严格相等 ==='),
  op('STRICT_NE', 0x27, 'compare', [['reg', 'dst'], ['reg', 'a'], ['reg', 'b']], '严格不等 !=='),
  op('TYPEOF', 0x28, 'compare', [['reg', 'dst'], ['reg', 'a']], 'typeof 结果字符串'),

  op('JUMP', 0x30, 'control', [['addr', 'target']], '无条件跳转'),
  op('JUMP_IF_TRUE', 0x31, 'control', [['reg', 'cond'], ['addr', 'target']], '条件为真则跳转'),
  op('JUMP_IF_FALSE', 0x32, 'control', [['reg', 'cond'], ['addr', 'target']], '条件为假则跳转'),
  op('ARG', 0x39, 'control', [['reg', 'src']], '把参数压入实参栈'),
  op('CALL', 0x33, 'control', [['reg', 'dst'], ['reg', 'fn'], ['imm', 'argc']], '调用函数，弹出 argc 个实参'),
  op('CALL_METHOD', 0x3a, 'control', [['reg', 'dst'], ['reg', 'obj'], ['reg', 'key'], ['imm', 'argc']], '以 obj 为 this 调用方法'),
  op('RETURN', 0x34, 'control', [['reg', 'src']], '从函数返回'),
  op('THROW', 0x38, 'control', [['reg', 'src']], '抛出异常'),
  // 书中 3.4.4 预留了 TRY_START/TRY_END/CATCH（0x35..0x37）与 GET_ELEMENT/HAS_PROP 等；
  // 本教学实现只执行 CATCH 之外的部分，三者在表里保留为"未实现"状态，避免读者在书与站点之间对不上号。
  op('TRY_START', 0x35, 'control', [['addr', 'catchTarget']], '开始 try 块：把 catch 地址压入异常处理器栈（未执行）'),
  op('TRY_END', 0x36, 'control', [], '结束 try 块：弹出异常处理器栈（未执行）'),
  op('CATCH', 0x37, 'control', [['reg', 'dst']], 'catch 入口：接收异常对象（未执行）'),

  op('NEW_OBJECT', 0x40, 'object', [['reg', 'dst']], '创建空对象'),
  op('NEW_ARRAY', 0x41, 'object', [['reg', 'dst'], ['imm', 'count']], '弹出 count 个值创建数组'),
  op('GET_PROP', 0x42, 'object', [['reg', 'dst'], ['reg', 'obj'], ['reg', 'key']], '读取 obj[key]'),
  op('SET_PROP', 0x43, 'object', [['reg', 'obj'], ['reg', 'key'], ['reg', 'val']], '写入 obj[key] = val（表达式值为 val）'),
  op('GET_ELEMENT', 0x44, 'object', [['reg', 'dst'], ['reg', 'obj'], ['reg', 'key']], '按整数下标取元素（数组 / 类数组）'),
  op('SET_ELEMENT', 0x45, 'object', [['reg', 'obj'], ['reg', 'key'], ['reg', 'val']], '按整数下标写元素'),
  op('DELETE_PROP', 0x46, 'object', [['reg', 'obj'], ['reg', 'key']], '删除属性'),
  op('HAS_PROP', 0x47, 'object', [['reg', 'dst'], ['reg', 'obj'], ['reg', 'key']], '检查属性是否存在（in 运算）'),

  op('DEF_FUNC', 0x50, 'func', [['reg', 'dst'], ['imm', 'funcId']], '创建函数对象（捕获当前环境）'),
  op('CREATE_CLOSURE', 0x51, 'func', [['reg', 'dst'], ['reg', 'fn']], '从一个函数对象派生闭包，绑定当前环境'),
  op('BIND_THIS', 0x54, 'func', [['reg', 'dst'], ['reg', 'src']], '复制 this 到寄存器'),
  op('ENTER_SCOPE', 0x52, 'func', [], '进入块级作用域'),
  op('EXIT_SCOPE', 0x53, 'func', [], '退出块级作用域'),

  op('DEBUG', 0xf0, 'special', [['reg', 'src']], '调试点：输出寄存器值'),
  op('CHECK_ENV', 0xf1, 'special', [], '环境完整性检查（反调试钩子）'),
  op('OBFUSCATE', 0xf2, 'special', [], '混淆占位指令'),
  op('END', 0xff, 'special', [], '程序结束'),
];

export const OP_BY_NAME: Record<string, OpDef> = Object.fromEntries(ISA.map((d) => [d.name, d]));
export const OP_BY_CODE: Record<number, OpDef> = Object.fromEntries(ISA.map((d) => [d.code, d]));

/** 一条分量很"重"的指令（操作数最多）用于格式演示 */
export const RICH_OPS = ISA.filter((d) => d.operands.length >= 3);

export type CmpOp = 'EQ' | 'NE' | 'LT' | 'LE' | 'GT' | 'GE' | 'STRICT_EQ' | 'STRICT_NE';
export const BINARY_TO_OP: Record<string, string> = {
  '+': 'ADD',
  '-': 'SUB',
  '*': 'MUL',
  '/': 'DIV',
  '%': 'MOD',
  '&': 'BIT_AND',
  '|': 'BIT_OR',
  '^': 'BIT_XOR',
  '<<': 'SHIFT_LEFT',
  '>>': 'SHIFT_RIGHT',
  '>>>': 'SHIFT_URIGHT',
  '==': 'EQ',
  '!=': 'NE',
  '<': 'LT',
  '<=': 'LE',
  '>': 'GT',
  '>=': 'GE',
  '===': 'STRICT_EQ',
  '!==': 'STRICT_NE',
};

export const UNARY_TO_OP: Record<string, string> = {
  '-': 'NEG',
  '!': 'NOT',
  '~': 'BIT_NOT',
  typeof: 'TYPEOF',
};
